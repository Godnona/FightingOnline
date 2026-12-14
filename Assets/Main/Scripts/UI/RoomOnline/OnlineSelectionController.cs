using System;
using System.Linq;
using Ripp.Social;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;
using TMPro;

namespace Ripp.UiRoomOnline
{
    public sealed class OnlineSelectionController : MonoBehaviour
    {
        [SerializeField] private Button readyButton;
        [SerializeField] private TMP_Text feedbackText;
        private LobbyClient client;
        private FriendsRuntime runtime;
        private bool pendingSelect, pendingReady;
        private bool inviteSelection;
        private void Start()
        {
            client = LobbyClient.Instance;
            runtime = FriendsRuntime.Instance;
            if (client != null) client.MessageReceived += OnMessage;
            if (runtime != null) runtime.ErrorRaised += OnError;
        }
        private void OnDestroy()
        {
            if (client != null) client.MessageReceived -= OnMessage;
            if (runtime != null) runtime.ErrorRaised -= OnError;
        }
        public async void Ready()
        {
            if (pendingSelect || pendingReady) return;
            var session = GameSession.EnsureExists();
            var serums = session.SelectedSerumIds.ToArray();
            if (client == null || (client.Room == null && string.IsNullOrEmpty(client.SessionId))) { OnError("Join a room or accept an invitation first."); return; }
            if (!BackendGameIds.IsCharacterId(session.SelectedCharacterId) || serums.Length != 3 || serums.Distinct().Count() != 3)
            { OnError("Choose a character and three different serums."); return; }
            try
            {
                pendingSelect = true;
                inviteSelection = !string.IsNullOrEmpty(client.SessionId);
                if (readyButton != null) readyButton.interactable = false;
                if (inviteSelection) await client.SelectAsync(session.SelectedCharacterId, serums);
                else await client.SelectRoomAsync(session.SelectedCharacterId, serums);
            }
            catch (Exception e) { OnError(e.Message); }
        }
        private async void OnMessage(string type)
        {
            try
            {
                if (type == (inviteSelection ? "selection.update.ok" : "room.select.ok") && pendingSelect)
                {
                    pendingSelect = false;
                    pendingReady = true;
                    if (inviteSelection) await client.ConfirmAsync();
                    else await client.ReadyRoomAsync();
                }
                else if (type == (inviteSelection ? "selection.confirm.ok" : "room.ready.ok") && pendingReady)
                {
                    pendingReady = false;
                    SceneManager.LoadScene("LoadingOnline");
                }
            }
            catch (Exception e) { OnError(e.Message); }
        }
        private void OnError(string message)
        {
            pendingSelect = pendingReady = false;
            if (readyButton != null) readyButton.interactable = true;
            if (feedbackText != null) feedbackText.text = message; else Debug.LogWarning(message, this);
        }
    }
}
