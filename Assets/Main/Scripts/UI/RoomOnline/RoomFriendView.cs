using System;
using Ripp.ApiClient.Social;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace Ripp.UiRoomOnline
{
    public sealed class RoomFriendView : MonoBehaviour
    {
        [SerializeField] private TMP_Text playerName;
        [SerializeField] private TMP_Text statusText;
        [SerializeField] private Button inviteButton;

        public void Bind(FriendData friend, string status, Action<string> onInvite)
        {
            if (playerName != null) playerName.text = friend.displayName;
            if (statusText != null) statusText.text = status == "online" ? "Online" : status == "in_match" ? "In Match" : "Offline";
            if (inviteButton == null) return;
            inviteButton.interactable = status == "online";
            inviteButton.onClick.RemoveAllListeners();
            string playerId = friend.id;
            inviteButton.onClick.AddListener(() => onInvite?.Invoke(playerId));
        }
    }
}
