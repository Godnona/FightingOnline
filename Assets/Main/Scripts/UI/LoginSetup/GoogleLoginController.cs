using System;
using System.Threading;
using Ripp.ApiClient;
using Ripp.ApiClient.Authentication;
using Ripp.ApiClient.Core;
using TMPro;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

#if GOOGLE_SIGN_IN
using Google;
#endif

namespace Ripp.UiLogin
{
    [DisallowMultipleComponent]
    public sealed class GoogleLoginController : MonoBehaviour
    {
        [Header("UI")]
        [SerializeField] private Button loginButton;
        [SerializeField] private TMP_Text alertText;

        [Header("Google")]
        [Tooltip("OAuth client with type Web application. Required to request a Google ID token.")]
        [SerializeField] private string webClientId;

        [Header("Navigation")]
        [SerializeField] private string mainMenuSceneName = "MainMenuScene";

        [Header("Editor Testing")]
        [Tooltip("Debug-only fallback for non-Windows Unity Editors. Keep disabled for real sign-in.")]
        [SerializeField] private bool useMockTokenInEditor;
        [SerializeField] private string mockUserId = "google-editor-user";
        [SerializeField] private string mockEmail = "google.editor@example.com";

        private CancellationTokenSource lifetimeCancellation;
        private bool isBusy;

#if GOOGLE_SIGN_IN
        private GoogleSignInConfiguration googleConfiguration;
#endif

        private void OnEnable()
        {
            lifetimeCancellation = new CancellationTokenSource();
            SetButtonInteractable(true);
        }

        private void OnDisable()
        {
            lifetimeCancellation?.Cancel();
            lifetimeCancellation?.Dispose();
            lifetimeCancellation = null;
        }

        /// <summary>Assign this method to the Login Google button.</summary>
        public void LoginWithGoogle()
        {
            if (isBusy)
            {
                return;
            }

            SetAlert(string.Empty);

#if UNITY_EDITOR_WIN || UNITY_STANDALONE_WIN
            SignInWithWebBrowser();
#elif UNITY_EDITOR
            if (useMockTokenInEditor)
            {
                SubmitGoogleIdToken(BuildMockToken(mockUserId, mockEmail));
                return;
            }

            SetAlert(LoginFailureDetails.FormatClientFailure(
                "Google Sign-In cannot run in Unity Editor or Unity Remote. Enable the mock token or install an Android build.",
                "Google",
                "GOOGLE_EDITOR_UNSUPPORTED"));
#else
#if GOOGLE_SIGN_IN
            SignInWithGoogleSdk();
#else
            SetAlert(LoginFailureDetails.FormatClientFailure(
                "Google Sign-In SDK is not installed. See SETUP_SOCIAL_LOGIN_VI.md.",
                "Google",
                "GOOGLE_SDK_NOT_INSTALLED"));
#endif
#endif
        }

        private async void SignInWithWebBrowser()
        {
            if (ApiBootstrap.Api == null)
            {
                SetAlert(LoginFailureDetails.FormatClientFailure(
                    "API is not ready. Check the ApiBootstrap object.",
                    "Google",
                    "API_NOT_READY"));
                return;
            }

            SetBusy(true);
            SetAlert("Complete Google login in your browser...");
            try
            {
                ApiResult<ProviderAuthResponse> result = await WebSocialLoginFlow.SignInAsync(
                    AuthProvider.Google,
                    ApiBootstrap.Api,
                    BuildDeviceInfo(),
                    lifetimeCancellation.Token);

                if (this == null || lifetimeCancellation == null)
                {
                    return;
                }

                const string route = "POST /auth/google/web/token";
                if (!result.IsSuccess)
                {
                    SetApiError(result, route);
                    return;
                }

                if (result.Data == null || result.Data.user == null)
                {
                    SetAlert(LoginFailureDetails.Format(
                        "The server returned an invalid Google web-login response.",
                        "Google",
                        route,
                        ApiErrorCodes.InvalidResponse,
                        result.RequestId));
                    return;
                }

                PlayerSession.Set(result.Data.user);
                LoadMainMenu();
            }
            catch (OperationCanceledException) when (
                lifetimeCancellation == null || lifetimeCancellation.IsCancellationRequested)
            {
                // Expected when this object/scene is destroyed.
            }
            catch (WebSocialLoginException exception)
            {
                Debug.LogWarning(exception, this);
                SetAlert(LoginFailureDetails.Format(
                    exception.Message,
                    "Google",
                    exception.Route,
                    exception.Code,
                    null));
            }
            catch (Exception exception)
            {
                Debug.LogException(exception, this);
                SetAlert(LoginFailureDetails.Format(
                    BuildUnexpectedErrorMessage("Google web login", exception),
                    "Google",
                    "GET /auth/google/web",
                    exception.GetType().Name,
                    null));
            }
            finally
            {
                if (this != null)
                {
                    SetBusy(false);
                }
            }
        }

        /// <summary>
        /// Call this from any Google SDK callback after it returns an ID token.
        /// Do not pass a Google access token or server auth code here.
        /// </summary>
        public async void SubmitGoogleIdToken(string idToken)
        {
            if (isBusy)
            {
                return;
            }

            if (string.IsNullOrWhiteSpace(idToken))
            {
                SetAlert(LoginFailureDetails.FormatClientFailure(
                    "Google did not return an ID token.",
                    "Google",
                    "GOOGLE_ID_TOKEN_MISSING"));
                return;
            }

            if (ApiBootstrap.Api == null)
            {
                SetAlert(LoginFailureDetails.FormatClientFailure(
                    "API is not ready. Check the ApiBootstrap object.",
                    "Google",
                    "API_NOT_READY"));
                return;
            }

            SetBusy(true);
            SetAlert("Signing in with Google...");
            try
            {
                ApiResult<ProviderAuthResponse> result = await ApiBootstrap.Api.Auth.LoginWithGoogleAsync(
                    idToken.Trim(),
                    BuildDeviceInfo(),
                    lifetimeCancellation.Token);

                if (this == null || lifetimeCancellation == null)
                {
                    return;
                }

                if (!result.IsSuccess)
                {
                    SetApiError(result);
                    return;
                }

                if (result.Data == null || result.Data.user == null)
                {
                    SetAlert(LoginFailureDetails.Format(
                        "The server returned an invalid Google login response.",
                        "Google",
                        "POST /auth/google",
                        ApiErrorCodes.InvalidResponse,
                        result.RequestId));
                    return;
                }

                PlayerSession.Set(result.Data.user);
                LoadMainMenu();
            }
            catch (OperationCanceledException)
            {
                // Expected when this object/scene is destroyed.
            }
            catch (Exception exception)
            {
                Debug.LogException(exception, this);
                SetAlert(LoginFailureDetails.Format(
                    BuildUnexpectedErrorMessage("Google backend login", exception),
                    "Google",
                    "POST /auth/google",
                    exception.GetType().Name,
                    null));
            }
            finally
            {
                if (this != null)
                {
                    SetBusy(false);
                }
            }
        }

#if GOOGLE_SIGN_IN
        private async void SignInWithGoogleSdk()
        {
            if (string.IsNullOrWhiteSpace(webClientId))
            {
                SetAlert(LoginFailureDetails.FormatClientFailure(
                    "Enter the Google Web Client ID in the Inspector.",
                    "Google",
                    "GOOGLE_CLIENT_ID_MISSING"));
                return;
            }

            SetBusy(true);
            SetAlert("Waiting for Google...");
            try
            {
                if (googleConfiguration == null)
                {
                    googleConfiguration = new GoogleSignInConfiguration
                    {
                        WebClientId = webClientId.Trim(),
                        RequestEmail = true,
                        RequestIdToken = true,
                        UseGameSignIn = false
                    };
                }

                GoogleSignIn.Configuration = googleConfiguration;
                GoogleSignInUser user = await GoogleSignIn.DefaultInstance.SignIn();

                SetBusy(false);
                if (user == null || string.IsNullOrWhiteSpace(user.IdToken))
                {
                    SetAlert(LoginFailureDetails.FormatClientFailure(
                        "Google did not return an ID token.",
                        "Google",
                        "GOOGLE_ID_TOKEN_MISSING"));
                    return;
                }

                SubmitGoogleIdToken(user.IdToken);
            }
            catch (Exception exception)
            {
                Debug.LogException(exception, this);
                SetBusy(false);
                SetAlert(LoginFailureDetails.FormatClientFailure(
                    BuildUnexpectedErrorMessage("Google SDK sign-in", exception),
                    "Google",
                    exception.GetType().Name));
            }
        }
#endif

        private void SetApiError(
            ApiResult<ProviderAuthResponse> result,
            string route = "POST /auth/google")
        {
            string message;
            switch (result.Error?.code)
            {
                case ApiErrorCodes.EmailAlreadyInUse:
                    message = "This email already has an account. Log in and link Google in settings.";
                    break;
                case ApiErrorCodes.InvalidProviderToken:
                    message = "Google ID token is invalid or expired.";
                    break;
                case ApiErrorCodes.InvalidSignInCode:
                    message = "The Google browser sign-in code is invalid or expired.";
                    break;
                case ApiErrorCodes.ProviderNotConfigured:
                    message = "Google login is not configured on the server.";
                    break;
                case ApiErrorCodes.ProviderUnavailable:
                    message = "Google is temporarily unavailable. Please try again.";
                    break;
                case ApiErrorCodes.AccountBanned:
                    message = "This account has been banned.";
                    break;
                case ApiErrorCodes.NetworkError:
                    message = "Cannot reach the server. Check your network and API URL.";
                    break;
                default:
                    message = string.IsNullOrWhiteSpace(result.Error?.message)
                        ? "Google login failed. Please try again."
                        : result.Error.message;
                    break;
            }

            SetAlert(LoginFailureDetails.Format(
                message,
                "Google",
                route,
                result));

            if (!string.IsNullOrWhiteSpace(result.RequestId))
            {
                Debug.LogWarning(
                    $"Google backend login failed. Code={result.Error?.code}, RequestId={result.RequestId}",
                    this);
            }
        }

        private void LoadMainMenu()
        {
            if (!Application.CanStreamedLevelBeLoaded(mainMenuSceneName))
            {
                SetAlert($"Scene '{mainMenuSceneName}' is missing from Build Settings.");
                return;
            }

            SceneManager.LoadScene(mainMenuSceneName);
        }

        private void SetBusy(bool value)
        {
            isBusy = value;
            SetButtonInteractable(!value);
        }

        private void SetButtonInteractable(bool value)
        {
            if (loginButton != null)
            {
                loginButton.interactable = value;
            }
        }

        private void SetAlert(string message)
        {
            if (alertText != null)
            {
                alertText.text = message;
            }
        }

        private static string BuildMockToken(string userId, string email)
        {
            string safeUserId = string.IsNullOrWhiteSpace(userId) ? "google-editor-user" : userId.Trim();
            return string.IsNullOrWhiteSpace(email)
                ? "mock:" + safeUserId
                : "mock:" + safeUserId + ":" + email.Trim();
        }

        private static string BuildDeviceInfo()
        {
            return $"{Application.platform} / {SystemInfo.deviceModel}";
        }

        private static string BuildUnexpectedErrorMessage(string operation, Exception exception)
        {
            if (!Debug.isDebugBuild || exception == null)
            {
                return operation == "Google SDK sign-in"
                    ? "Google sign-in was cancelled or failed."
                    : "Google login failed. Please try again.";
            }

            string message = string.IsNullOrWhiteSpace(exception.Message)
                ? "No exception message was provided."
                : exception.Message;
            return $"{operation} failed: {exception.GetType().Name}: {message}";
        }
    }
}
