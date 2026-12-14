using System;
using Ripp.ApiClient.Social;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace Ripp.UiFriends
{
    public sealed class FriendListItemView : MonoBehaviour
    {
        [SerializeField] private TMP_Text displayNameText;
        [SerializeField] private TMP_Text statusText;
        [SerializeField] private Image statusIndicator;
        [SerializeField] private Button removeButton;
        [SerializeField] private Color onlineColor = new Color(0.2f, 0.85f, 0.35f);
        [SerializeField] private Color inMatchColor = new Color(1f, 0.72f, 0.12f);
        [SerializeField] private Color offlineColor = new Color(0.5f, 0.5f, 0.5f);

        public void Bind(FriendData friend, string presence, Action<string> onRemove)
        {
            displayNameText.text = friend?.displayName ?? "Unknown player";
            string normalized = string.IsNullOrWhiteSpace(presence) ? "offline" : presence;
            statusText.text = StatusLabel(normalized);
            if (statusIndicator != null)
            {
                statusIndicator.color = StatusColor(normalized);
            }

            removeButton.onClick.RemoveAllListeners();
            removeButton.onClick.AddListener(() => onRemove?.Invoke(friend?.id));
        }

        private string StatusLabel(string status)
        {
            switch (status)
            {
                case "online": return "Online";
                case "in_match": return "In Match";
                default: return "Offline";
            }
        }

        private Color StatusColor(string status)
        {
            switch (status)
            {
                case "online": return onlineColor;
                case "in_match": return inMatchColor;
                default: return offlineColor;
            }
        }
    }
}
