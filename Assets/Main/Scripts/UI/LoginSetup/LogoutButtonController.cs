using System;
using System.Threading;
using System.Threading.Tasks;
using Ripp.ApiClient;
using Ripp.ApiClient.Core;
using Ripp.Social;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

namespace Ripp.UiLogin
{
    [DisallowMultipleComponent]
    [RequireComponent(typeof(Button))]
    public sealed class LogoutButtonController : MonoBehaviour
    {
        [SerializeField] private Button logoutButton;
        [SerializeField] private string loginSceneName = "LoginPage";

        private CancellationTokenSource lifetimeCancellation;
        private bool isLoggingOut;

        private void Awake()
        {
            if (logoutButton == null)
            {
                logoutButton = GetComponent<Button>();
            }
        }

        private void OnEnable()
        {
            lifetimeCancellation = new CancellationTokenSource();
            logoutButton.onClick.AddListener(Logout);
        }

        private void OnDisable()
        {
            logoutButton.onClick.RemoveListener(Logout);
            lifetimeCancellation?.Cancel();
            lifetimeCancellation?.Dispose();
            lifetimeCancellation = null;
        }

        /// <summary>Logs out the current account and returns to the login scene.</summary>
        public void Logout()
        {
            if (isLoggingOut || lifetimeCancellation == null)
            {
                return;
            }

            _ = LogoutAsync(lifetimeCancellation.Token);
        }

        private async Task LogoutAsync(CancellationToken cancellationToken)
        {
            isLoggingOut = true;
            logoutButton.interactable = false;
            FriendsRuntime.Instance?.StopForLogout();

            ApiClientContext api = ApiBootstrap.Api;
            try
            {
                if (api != null)
                {
                    ApiResult<NoContent> result = await api.Auth.LogoutAsync(cancellationToken);
                    if (!result.IsSuccess)
                    {
                        Debug.LogWarning(
                            $"Server logout failed. The local session will still be cleared. " +
                            $"Code={result.Error?.code}, RequestId={result.RequestId}",
                            this);
                    }
                }
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception exception)
            {
                // A network/server error must not trap the player in the signed-in UI.
                Debug.LogWarning($"Server logout failed; clearing the local session. {exception.Message}", this);
            }

            if (this == null || cancellationToken.IsCancellationRequested)
            {
                return;
            }

            // LogoutAsync clears tokens after a successful response. Clear them again so
            // the player is also logged out locally when the server cannot be reached.
            api?.TokenStorage.Clear();
            PlayerSession.Clear();

            if (string.IsNullOrWhiteSpace(loginSceneName) ||
                !Application.CanStreamedLevelBeLoaded(loginSceneName))
            {
                Debug.LogError($"Login scene '{loginSceneName}' is missing from Build Settings.", this);
                isLoggingOut = false;
                logoutButton.interactable = true;
                return;
            }

            SceneManager.LoadScene(loginSceneName);
        }
    }
}
