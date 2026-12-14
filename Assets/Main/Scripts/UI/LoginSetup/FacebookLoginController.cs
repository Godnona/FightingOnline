using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using Facebook.Unity;
using Ripp.ApiClient;
using Ripp.ApiClient.Authentication;
using Ripp.ApiClient.Core;
using TMPro;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

namespace Ripp.UiLogin
{
    [DisallowMultipleComponent]
    public sealed class FacebookLoginController : MonoBehaviour
    {
        [Header("UI")]
        [SerializeField] private Button loginButton;
        [SerializeField] private TMP_Text alertText;

        [Header("Navigation")]
        [SerializeField] private string mainMenuSceneName = "MainMenuScene";

        [Header("Editor Testing")]
        [Tooltip("Debug-only fallback for non-Windows Unity Editors. Keep disabled for real sign-in.")]
        [SerializeField] private bool useMockTokenInEditor;
        [SerializeField] private string mockUserId = "facebook-editor-user";
        [SerializeField] private string mockEmail = "facebook.editor@example.com";

        private CancellationTokenSource lifetimeCancellation;
        private bool isBusy;

        private void OnEnable()
        {
            lifetimeCancellation = new CancellationTokenSource();
            SetButtonInteractable(true);

#if !UNITY_EDITOR && !UNITY_STANDALONE_WIN
            InitializeFacebook();
#endif
        }

        private void OnDisable()
        {
            lifetimeCancellation?.Cancel();
            lifetimeCancellation?.Dispose();
            lifetimeCancellation = null;
        }

        /// <summary>Assign this method to the Login Facebook button.</summary>
        public void LoginWithFacebook()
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
                SubmitFacebookToken(BuildMockToken(mockUserId, mockEmail));
                return;
            }

            SetAlert(LoginFailureDetails.FormatClientFailure(
                "Facebook Login cannot run in Unity Editor or Unity Remote. Enable the mock token or install an Android build.",
                "Facebook",
                "FACEBOOK_EDITOR_UNSUPPORTED"));
#else
            if (!FB.IsInitialized)
            {
                SetAlert("Initializing Facebook...");
                InitializeFacebook(true);
                return;
            }

            StartFacebookLogin();
#endif
        }

        private async void SignInWithWebBrowser()
        {
            if (ApiBootstrap.Api == null)
            {
                SetAlert(LoginFailureDetails.FormatClientFailure(
                    "API is not ready. Check the ApiBootstrap object.",
                    "Facebook",
                    "API_NOT_READY"));
                return;
            }

            SetBusy(true);
            SetAlert("Complete Facebook login in your browser...");
            try
            {
                ApiResult<ProviderAuthResponse> result = await WebSocialLoginFlow.SignInAsync(
                    AuthProvider.Facebook,
                    ApiBootstrap.Api,
                    BuildDeviceInfo(),
                    lifetimeCancellation.Token);

                if (this == null || lifetimeCancellation == null)
                {
                    return;
                }

                const string route = "POST /auth/facebook/web/token";
                if (!result.IsSuccess)
                {
                    SetApiError(result, route);
                    return;
                }

                if (result.Data == null || result.Data.user == null)
                {
                    SetAlert(LoginFailureDetails.Format(
                        "The server returned an invalid Facebook web-login response.",
                        "Facebook",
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
                    "Facebook",
                    exception.Route,
                    exception.Code,
                    null));
            }
            catch (Exception exception)
            {
                Debug.LogException(exception, this);
                SetAlert(LoginFailureDetails.Format(
                    BuildUnexpectedErrorMessage("Facebook web login", exception),
                    "Facebook",
                    "GET /auth/facebook/web",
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
        /// Can also be called by a custom Facebook/Limited Login bridge with its token.
        /// </summary>
        public async void SubmitFacebookToken(string accessToken)
        {
            if (isBusy)
            {
                return;
            }

            if (string.IsNullOrWhiteSpace(accessToken))
            {
                SetAlert(LoginFailureDetails.FormatClientFailure(
                    "Facebook did not return an access token.",
                    "Facebook",
                    "FACEBOOK_ACCESS_TOKEN_MISSING"));
                return;
            }

            if (ApiBootstrap.Api == null)
            {
                SetAlert(LoginFailureDetails.FormatClientFailure(
                    "API is not ready. Check the ApiBootstrap object.",
                    "Facebook",
                    "API_NOT_READY"));
                return;
            }

            SetBusy(true);
            SetAlert("Signing in with Facebook...");
            try
            {
                ApiResult<ProviderAuthResponse> result = await ApiBootstrap.Api.Auth.LoginWithFacebookAsync(
                    accessToken.Trim(),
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
                        "The server returned an invalid Facebook login response.",
                        "Facebook",
                        "POST /auth/facebook",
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
                    BuildUnexpectedErrorMessage("Facebook backend login", exception),
                    "Facebook",
                    "POST /auth/facebook",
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

        private void InitializeFacebook(bool loginWhenReady = false)
        {
            if (FB.IsInitialized)
            {
                FB.ActivateApp();
                if (loginWhenReady)
                {
                    StartFacebookLogin();
                }

                return;
            }

            FB.Init(
                () =>
                {
                    if (this == null)
                    {
                        return;
                    }

                    if (!FB.IsInitialized)
                    {
                        SetAlert(LoginFailureDetails.FormatClientFailure(
                            "Facebook SDK initialization failed. Check Facebook Settings.",
                            "Facebook",
                            "FACEBOOK_SDK_INITIALIZATION_FAILED"));
                        return;
                    }

                    FB.ActivateApp();
                    SetAlert(string.Empty);
                    if (loginWhenReady)
                    {
                        StartFacebookLogin();
                    }
                },
                _ => { });
        }

        private void StartFacebookLogin()
        {
            SetBusy(true);
            SetAlert("Waiting for Facebook...");
            FB.LogInWithReadPermissions(
                new List<string> { "public_profile", "email" },
                HandleFacebookLoginResult);
        }

        private void HandleFacebookLoginResult(ILoginResult result)
        {
            SetBusy(false);

            if (result == null)
            {
                SetAlert(LoginFailureDetails.FormatClientFailure(
                    "Facebook returned no login result.",
                    "Facebook",
                    "FACEBOOK_SDK_NO_RESULT"));
                return;
            }

            if (!string.IsNullOrWhiteSpace(result.Error))
            {
                Debug.LogWarning("Facebook SDK login error: " + result.Error, this);
                string message = Debug.isDebugBuild
                    ? "Facebook SDK login failed: " + result.Error
                    : "Facebook login failed. Please try again.";
                SetAlert(LoginFailureDetails.FormatClientFailure(
                    message,
                    "Facebook",
                    "FACEBOOK_SDK_ERROR"));
                return;
            }

            if (result.Cancelled)
            {
                SetAlert("Facebook login was cancelled.");
                return;
            }

            AccessToken token = AccessToken.CurrentAccessToken;
            if (token == null || string.IsNullOrWhiteSpace(token.TokenString))
            {
                SetAlert(LoginFailureDetails.FormatClientFailure(
                    "Facebook did not return an access token.",
                    "Facebook",
                    "FACEBOOK_ACCESS_TOKEN_MISSING"));
                return;
            }

            SubmitFacebookToken(token.TokenString);
        }

        private void SetApiError(
            ApiResult<ProviderAuthResponse> result,
            string route = "POST /auth/facebook")
        {
            string message;
            switch (result.Error?.code)
            {
                case ApiErrorCodes.EmailAlreadyInUse:
                    message = "This email already has an account. Log in and link Facebook in settings.";
                    break;
                case ApiErrorCodes.InvalidProviderToken:
                    message = "Facebook token is invalid or expired.";
                    break;
                case ApiErrorCodes.InvalidSignInCode:
                    message = "The Facebook browser sign-in code is invalid or expired.";
                    break;
                case ApiErrorCodes.ProviderNotConfigured:
                    message = "Facebook login is not configured on the server.";
                    break;
                case ApiErrorCodes.ProviderUnavailable:
                    message = "Facebook is temporarily unavailable. Please try again.";
                    break;
                case ApiErrorCodes.AccountBanned:
                    message = "This account has been banned.";
                    break;
                case ApiErrorCodes.NetworkError:
                    message = "Cannot reach the server. Check your network and API URL.";
                    break;
                default:
                    message = string.IsNullOrWhiteSpace(result.Error?.message)
                        ? "Facebook login failed. Please try again."
                        : result.Error.message;
                    break;
            }

            SetAlert(LoginFailureDetails.Format(
                message,
                "Facebook",
                route,
                result));

            if (!string.IsNullOrWhiteSpace(result.RequestId))
            {
                Debug.LogWarning(
                    $"Facebook backend login failed. Code={result.Error?.code}, RequestId={result.RequestId}",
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
            string safeUserId = string.IsNullOrWhiteSpace(userId) ? "facebook-editor-user" : userId.Trim();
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
                return "Facebook login failed. Please try again.";
            }

            string message = string.IsNullOrWhiteSpace(exception.Message)
                ? "No exception message was provided."
                : exception.Message;
            return $"{operation} failed: {exception.GetType().Name}: {message}";
        }
    }
}
