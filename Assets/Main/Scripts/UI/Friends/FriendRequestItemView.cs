using System;
using System.Globalization;
using Ripp.ApiClient.Social;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace Ripp.UiFriends
{
    public sealed class FriendRequestItemView : MonoBehaviour
    {
        [SerializeField] private TMP_Text displayNameText;
        [SerializeField] private TMP_Text sentAtText;
        [SerializeField] private Button primaryButton;
        [SerializeField] private TMP_Text primaryButtonText;
        [SerializeField] private Button secondaryButton;
        [SerializeField] private TMP_Text secondaryButtonText;

        public void BindIncoming(
            FriendRequestData request,
            Action<string> onAccept,
            Action<string> onDecline)
        {
            BindCommon(request);
            ConfigureButton(primaryButton, primaryButtonText, "Accept", () => onAccept?.Invoke(request.player.id));
            secondaryButton.gameObject.SetActive(true);
            ConfigureButton(secondaryButton, secondaryButtonText, "Decline", () => onDecline?.Invoke(request.player.id));
        }

        public void BindOutgoing(FriendRequestData request, Action<string> onCancel)
        {
            BindCommon(request);
            ConfigureButton(primaryButton, primaryButtonText, "Cancel", () => onCancel?.Invoke(request.player.id));
            secondaryButton.gameObject.SetActive(false);
            secondaryButton.onClick.RemoveAllListeners();
        }

        private void BindCommon(FriendRequestData request)
        {
            displayNameText.text = request?.player?.displayName ?? "Unknown player";
            sentAtText.text = FormatSentAt(request?.sentAt);
        }

        private static void ConfigureButton(Button button, TMP_Text label, string text, UnityEngine.Events.UnityAction action)
        {
            button.gameObject.SetActive(true);
            button.interactable = true;
            label.text = text;
            button.onClick.RemoveAllListeners();
            button.onClick.AddListener(action);
        }

        private static string FormatSentAt(string value)
        {
            return DateTimeOffset.TryParse(
                value,
                CultureInfo.InvariantCulture,
                DateTimeStyles.AssumeUniversal,
                out DateTimeOffset timestamp)
                ? timestamp.ToLocalTime().ToString("g", CultureInfo.CurrentCulture)
                : string.Empty;
        }
    }
}
