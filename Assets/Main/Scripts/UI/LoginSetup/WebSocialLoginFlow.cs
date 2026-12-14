using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Ripp.ApiClient;
using Ripp.ApiClient.Authentication;
using Ripp.ApiClient.Core;
using UnityEngine;

namespace Ripp.UiLogin
{
    internal sealed class WebSocialLoginException : Exception
    {
        public string Code { get; }
        public string Route { get; }

        public WebSocialLoginException(string code, string message, string route)
            : base(message)
        {
            Code = string.IsNullOrWhiteSpace(code) ? "WEB_LOGIN_ERROR" : code;
            Route = route;
        }
    }

    internal static class WebSocialLoginFlow
    {
        private const int BrowserTimeoutSeconds = 180;

        public static async Task<ApiResult<ProviderAuthResponse>> SignInAsync(
            AuthProvider provider,
            ApiClientContext api,
            string deviceInfo,
            CancellationToken cancellationToken)
        {
            if (api == null)
            {
                throw new ArgumentNullException(nameof(api));
            }

            string providerPath = GetProviderPath(provider);
            string startRoute = $"/auth/{providerPath}/web";
            string tokenRoute = $"/auth/{providerPath}/web/token";
            string codeVerifier = CreateRandomBase64Url(64);
            string codeChallenge = CreateCodeChallenge(codeVerifier);
            string expectedState = CreateRandomBase64Url(32);

            try
            {
                using (var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken))
                {
                    timeout.CancelAfter(TimeSpan.FromSeconds(BrowserTimeoutSeconds));
                    BrowserCallback callback = await WaitForBrowserCallbackAsync(
                        api,
                        startRoute,
                        codeChallenge,
                        expectedState,
                        timeout.Token);

                    if (!string.Equals(callback.State, expectedState, StringComparison.Ordinal))
                    {
                        throw new WebSocialLoginException(
                            "INVALID_OAUTH_STATE",
                            "The browser returned an invalid OAuth state. Please try again.",
                            startRoute);
                    }

                    if (!string.IsNullOrWhiteSpace(callback.Error))
                    {
                        throw new WebSocialLoginException(
                            NormalizeErrorCode(callback.Error),
                            GetBrowserErrorMessage(provider, callback.Error),
                            startRoute);
                    }

                    if (string.IsNullOrWhiteSpace(callback.Code))
                    {
                        throw new WebSocialLoginException(
                            ApiErrorCodes.InvalidSignInCode,
                            "The browser did not return a sign-in code.",
                            startRoute);
                    }

                    switch (provider)
                    {
                        case AuthProvider.Google:
                            return await api.Auth.LoginWithGoogleWebCodeAsync(
                                callback.Code,
                                codeVerifier,
                                deviceInfo,
                                cancellationToken);
                        case AuthProvider.Facebook:
                            return await api.Auth.LoginWithFacebookWebCodeAsync(
                                callback.Code,
                                codeVerifier,
                                deviceInfo,
                                cancellationToken);
                        default:
                            throw new WebSocialLoginException(
                                "UNSUPPORTED_WEB_PROVIDER",
                                $"Web login is not implemented for {provider}.",
                                tokenRoute);
                    }
                }
            }
            catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
            {
                throw new WebSocialLoginException(
                    "WEB_LOGIN_TIMEOUT",
                    $"Browser login timed out after {BrowserTimeoutSeconds} seconds.",
                    startRoute);
            }
        }

        private static async Task<BrowserCallback> WaitForBrowserCallbackAsync(
            ApiClientContext api,
            string startRoute,
            string codeChallenge,
            string state,
            CancellationToken cancellationToken)
        {
            var listener = new TcpListener(IPAddress.Loopback, 0);
            listener.Start(1);
            try
            {
                int port = ((IPEndPoint)listener.LocalEndpoint).Port;
                string returnUrl = $"http://127.0.0.1:{port}/callback";
                string loginUrl = api.Client.GetAbsoluteUrl(startRoute) +
                                  "?returnUrl=" + Uri.EscapeDataString(returnUrl) +
                                  "&codeChallenge=" + Uri.EscapeDataString(codeChallenge) +
                                  "&state=" + Uri.EscapeDataString(state);

                Application.OpenURL(loginUrl);

                using (TcpClient browser = await AcceptBrowserAsync(listener, cancellationToken))
                using (NetworkStream stream = browser.GetStream())
                using (var reader = new StreamReader(stream, Encoding.ASCII, false, 1024, true))
                {
                    string requestLine = await ReadLineAsync(reader, browser, cancellationToken);
                    string target = GetRequestTarget(requestLine, startRoute);

                    string headerLine;
                    do
                    {
                        headerLine = await ReadLineAsync(reader, browser, cancellationToken);
                    }
                    while (!string.IsNullOrEmpty(headerLine));

                    var callbackUri = new Uri("http://127.0.0.1" + target, UriKind.Absolute);
                    Dictionary<string, string> query = ParseQuery(callbackUri.Query);
                    var callback = new BrowserCallback
                    {
                        Code = GetQueryValue(query, "code"),
                        Error = GetQueryValue(query, "error"),
                        State = GetQueryValue(query, "state")
                    };

                    await SendBrowserResponseAsync(stream, callback, cancellationToken);
                    return callback;
                }
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (WebSocialLoginException)
            {
                throw;
            }
            catch (Exception exception)
            {
                throw new WebSocialLoginException(
                    "WEB_CALLBACK_FAILED",
                    "Could not receive the browser login result: " + exception.Message,
                    startRoute);
            }
            finally
            {
                listener.Stop();
            }
        }

        private static async Task<TcpClient> AcceptBrowserAsync(
            TcpListener listener,
            CancellationToken cancellationToken)
        {
            using (cancellationToken.Register(listener.Stop))
            {
                try
                {
                    return await listener.AcceptTcpClientAsync();
                }
                catch (ObjectDisposedException) when (cancellationToken.IsCancellationRequested)
                {
                    throw new OperationCanceledException(cancellationToken);
                }
                catch (SocketException) when (cancellationToken.IsCancellationRequested)
                {
                    throw new OperationCanceledException(cancellationToken);
                }
            }
        }

        private static async Task<string> ReadLineAsync(
            StreamReader reader,
            TcpClient browser,
            CancellationToken cancellationToken)
        {
            using (cancellationToken.Register(browser.Close))
            {
                try
                {
                    return await reader.ReadLineAsync();
                }
                catch (ObjectDisposedException) when (cancellationToken.IsCancellationRequested)
                {
                    throw new OperationCanceledException(cancellationToken);
                }
                catch (IOException) when (cancellationToken.IsCancellationRequested)
                {
                    throw new OperationCanceledException(cancellationToken);
                }
            }
        }

        private static string GetRequestTarget(string requestLine, string route)
        {
            if (string.IsNullOrWhiteSpace(requestLine))
            {
                throw new WebSocialLoginException(
                    "INVALID_BROWSER_CALLBACK",
                    "The browser callback was empty.",
                    route);
            }

            string[] parts = requestLine.Split(' ');
            if (parts.Length < 2 || !string.Equals(parts[0], "GET", StringComparison.OrdinalIgnoreCase))
            {
                throw new WebSocialLoginException(
                    "INVALID_BROWSER_CALLBACK",
                    "The browser callback was not a valid HTTP GET request.",
                    route);
            }

            return parts[1];
        }

        private static async Task SendBrowserResponseAsync(
            NetworkStream stream,
            BrowserCallback callback,
            CancellationToken cancellationToken)
        {
            bool success = string.IsNullOrWhiteSpace(callback.Error) &&
                           !string.IsNullOrWhiteSpace(callback.Code);
            string title = success ? "Login completed" : "Login failed";
            string message = success
                ? "You can close this browser tab and return to Ripptopia."
                : "Return to Ripptopia to see the error details.";
            string html = "<!doctype html><html><head><meta charset=\"utf-8\"><title>" + title +
                          "</title></head><body style=\"font-family:sans-serif;text-align:center;padding:48px\">" +
                          "<h1>" + title + "</h1><p>" + message + "</p></body></html>";
            byte[] body = Encoding.UTF8.GetBytes(html);
            string headers = "HTTP/1.1 200 OK\r\n" +
                             "Content-Type: text/html; charset=utf-8\r\n" +
                             "Content-Length: " + body.Length + "\r\n" +
                             "Connection: close\r\n\r\n";
            byte[] head = Encoding.ASCII.GetBytes(headers);
            await stream.WriteAsync(head, 0, head.Length, cancellationToken);
            await stream.WriteAsync(body, 0, body.Length, cancellationToken);
            await stream.FlushAsync(cancellationToken);
        }

        private static Dictionary<string, string> ParseQuery(string query)
        {
            var values = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            if (string.IsNullOrWhiteSpace(query))
            {
                return values;
            }

            foreach (string pair in query.TrimStart('?').Split('&'))
            {
                if (string.IsNullOrWhiteSpace(pair))
                {
                    continue;
                }

                int separator = pair.IndexOf('=');
                string rawKey = separator < 0 ? pair : pair.Substring(0, separator);
                string rawValue = separator < 0 ? string.Empty : pair.Substring(separator + 1);
                string key = DecodeQueryValue(rawKey);
                if (!values.ContainsKey(key))
                {
                    values[key] = DecodeQueryValue(rawValue);
                }
            }

            return values;
        }

        private static string DecodeQueryValue(string value)
        {
            return Uri.UnescapeDataString((value ?? string.Empty).Replace('+', ' '));
        }

        private static string GetQueryValue(Dictionary<string, string> query, string key)
        {
            return query.TryGetValue(key, out string value) ? value : null;
        }

        private static string CreateCodeChallenge(string codeVerifier)
        {
            using (SHA256 sha256 = SHA256.Create())
            {
                return Base64Url(sha256.ComputeHash(Encoding.ASCII.GetBytes(codeVerifier)));
            }
        }

        private static string CreateRandomBase64Url(int byteCount)
        {
            var bytes = new byte[byteCount];
            using (RandomNumberGenerator random = RandomNumberGenerator.Create())
            {
                random.GetBytes(bytes);
            }

            return Base64Url(bytes);
        }

        private static string Base64Url(byte[] bytes)
        {
            return Convert.ToBase64String(bytes)
                .TrimEnd('=')
                .Replace('+', '-')
                .Replace('/', '_');
        }

        private static string GetProviderPath(AuthProvider provider)
        {
            switch (provider)
            {
                case AuthProvider.Google:
                    return "google";
                case AuthProvider.Facebook:
                    return "facebook";
                default:
                    throw new ArgumentOutOfRangeException(
                        nameof(provider),
                        provider,
                        "Only Google and Facebook web login are supported here.");
            }
        }

        private static string GetBrowserErrorMessage(AuthProvider provider, string error)
        {
            string providerName = provider == AuthProvider.Google ? "Google" : "Facebook";
            return string.Equals(error, "cancelled", StringComparison.OrdinalIgnoreCase)
                ? providerName + " login was cancelled."
                : providerName + " browser login failed: " + error;
        }

        private static string NormalizeErrorCode(string error)
        {
            if (string.IsNullOrWhiteSpace(error))
            {
                return "WEB_LOGIN_ERROR";
            }

            var normalized = new StringBuilder(error.Length);
            foreach (char character in error.Trim())
            {
                normalized.Append(char.IsLetterOrDigit(character)
                    ? char.ToUpperInvariant(character)
                    : '_');
            }

            return normalized.ToString();
        }

        private sealed class BrowserCallback
        {
            public string Code;
            public string Error;
            public string State;
        }
    }
}
