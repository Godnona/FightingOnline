using System;
using Ripp.ApiClient.Social;
using Ripp.Social;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace Ripp.UiFriends
{
    public sealed class FriendSearchResultItemView : MonoBehaviour
    {
        [SerializeField] private TMP_Text displayNameText;
        [SerializeField] private TMP_Text relationshipText;
        [SerializeField] private Button actionButton;
        [SerializeField] private TMP_Text actionButtonText;

        public void Bind(
            SocialPlayer player,
            FriendRelationship relationship,
            Action<string, FriendRelationship> onAction)
        {
            displayNameText.text = player?.displayName ?? "Unknown player";
            relationshipText.text = RelationshipLabel(relationship);
            actionButton.onClick.RemoveAllListeners();

            switch (relationship)
            {
                case FriendRelationship.Friend:
                    actionButtonText.text = "Friends";
                    actionButton.interactable = false;
                    break;
                case FriendRelationship.Outgoing:
                    actionButtonText.text = "Pending";
                    actionButton.interactable = false;
                    break;
                case FriendRelationship.Incoming:
                    actionButtonText.text = "Accept";
                    actionButton.interactable = true;
                    actionButton.onClick.AddListener(() => onAction?.Invoke(player.id, relationship));
                    break;
                default:
                    actionButtonText.text = "Add Friend";
                    actionButton.interactable = true;
                    actionButton.onClick.AddListener(() => onAction?.Invoke(player.id, relationship));
                    break;
            }
        }

        private static string RelationshipLabel(FriendRelationship relationship)
        {
            switch (relationship)
            {
                case FriendRelationship.Friend: return "Friend";
                case FriendRelationship.Incoming: return "Sent you a request";
                case FriendRelationship.Outgoing: return "Request sent";
                default: return string.Empty;
            }
        }
    }
}
