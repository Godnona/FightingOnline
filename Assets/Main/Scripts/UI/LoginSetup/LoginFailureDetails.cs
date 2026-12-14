using System;
using System.Globalization;
using Ripp.ApiClient.Core;

namespace Ripp.UiLogin
{
    internal static class LoginFailureDetails
    {
        public static string Format<T>(
            string message,
            string login,
            string route,
            ApiResult<T> result)
        {
            return Format(
                message,
                login,
                route,
                result?.Error?.code,
                result?.RequestId);
        }

        public static string Format(
            string message,
            string login,
            string route,
            string errorCode,
            string requestId)
        {
            string timestamp = DateTimeOffset.UtcNow.ToString(
                "yyyy-MM-dd'T'HH:mm:ss.fff'Z'",
                CultureInfo.InvariantCulture);

            return string.Join("\n", new[]
            {
                string.IsNullOrWhiteSpace(message) ? "Login failed." : message.Trim(),
                $"Login: {ValueOrFallback(login, "unknown")}",
                $"Time (UTC): {timestamp}",
                $"Route: {ValueOrFallback(route, "unknown")}",
                $"Error code: {ValueOrFallback(errorCode, "UNKNOWN_ERROR")}",
                $"x-request-id: {ValueOrFallback(requestId, "N/A (header not returned)")}"
            });
        }

        public static string FormatClientFailure(
            string message,
            string login,
            string errorCode)
        {
            return Format(
                message,
                login,
                "N/A (request not sent)",
                errorCode,
                "N/A (request not sent)");
        }

        private static string ValueOrFallback(string value, string fallback)
        {
            return string.IsNullOrWhiteSpace(value) ? fallback : value.Trim();
        }
    }
}
