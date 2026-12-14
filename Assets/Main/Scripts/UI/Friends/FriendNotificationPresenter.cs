using System;
using System.Threading;
using System.Threading.Tasks;
using Ripp.Social;
using TMPro;
using UnityEngine;

namespace Ripp.UiFriends
{
    public sealed class FriendNotificationPresenter : MonoBehaviour
    {
        [SerializeField] private GameObject root;
        [SerializeField] private TMP_Text messageText;
        [SerializeField, Min(1f)] private float visibleSeconds = 4f;

        private CancellationTokenSource displayCancellation;

        private void OnEnable()
        {
            if (FriendsRuntime.Instance != null)
            {
                FriendsRuntime.Instance.NotificationRaised += Show;
            }
            root.SetActive(false);
        }

        private void OnDisable()
        {
            if (FriendsRuntime.Instance != null)
            {
                FriendsRuntime.Instance.NotificationRaised -= Show;
            }
            displayCancellation?.Cancel();
            displayCancellation?.Dispose();
            displayCancellation = null;
        }

        private async void Show(FriendNotification notification)
        {
            displayCancellation?.Cancel();
            displayCancellation?.Dispose();
            displayCancellation = new CancellationTokenSource();

            string playerName = notification.Player?.displayName ?? "A player";
            messageText.text = notification.Type == "friend.request.accepted"
                ? $"{playerName} accepted your friend request."
                : $"{playerName} sent you a friend request.";
            root.SetActive(true);

            try
            {
                await Task.Delay(TimeSpan.FromSeconds(visibleSeconds), displayCancellation.Token);
                if (this != null)
                {
                    root.SetActive(false);
                }
            }
            catch (TaskCanceledException)
            {
            }
        }
    }
}
