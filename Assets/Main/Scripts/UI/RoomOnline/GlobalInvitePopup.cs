using System;
using System.Collections.Generic;
using System.Globalization;
using Ripp.Social;
using Ripp.UiLogin;
using TMPro;
using UnityEngine;
using UnityEngine.UI;
using UnityEngine.SceneManagement;

namespace Ripp.UiRoomOnline
{
    /// <summary>Attach to the root Canvas_popup, keep the Canvas active and hide only the panel.</summary>
    public sealed class GlobalInvitePopup : MonoBehaviour
    {
        [SerializeField] private GameObject panel;
        [SerializeField] private TMP_Text invitationText;
        [SerializeField] private Button acceptButton, declineButton, closeButton;

        private static GlobalInvitePopup instance;
        public static GlobalInvitePopup Instance => instance;
        private readonly List<GameInvite> invitations = new List<GameInvite>();
        private LobbyClient client;
        private FriendsRuntime runtime;
        private string ownerId;
        private string pendingId;

        private void Reset() { ResolveReferences(); }

        private void Awake()
        {
            // Keep the Canvas and its UI together across scenes, not a separate controller object.
            if (GetComponent<Canvas>() == null)
            {
                Debug.LogWarning("GlobalInvitePopup must be attached to Canvas_popup itself.", this);
                enabled = false;
                return;
            }
            if (instance != null && instance != this) { Destroy(gameObject); return; }
            instance = this;
            transform.SetParent(null);
            DontDestroyOnLoad(gameObject);
            ResolveReferences();
            if (panel == null || invitationText == null || acceptButton == null || declineButton == null || closeButton == null)
            {
                Debug.LogError("GlobalInvitePopup needs its panel, invitation text and three buttons assigned.", this);
                enabled = false;
                return;
            }
            acceptButton.onClick.AddListener(Accept);
            declineButton.onClick.AddListener(Decline);
            closeButton.onClick.AddListener(Decline);
            panel.SetActive(false);
            ownerId = PlayerSession.PlayerId;
            PlayerSession.Changed += OnPlayerChanged;
        }

        private void Update()
        {
            // The popup may be initialized before the API bootstrap.
            if (client != LobbyClient.Instance)
            {
                if (client != null) { client.InviteChanged -= OnInvite; client.SelectionChanged -= OnSelection; }
                client = LobbyClient.Instance;
                if (client != null) { client.InviteChanged += OnInvite; client.SelectionChanged += OnSelection; }
            }
            if (runtime != FriendsRuntime.Instance)
            {
                if (runtime != null) { runtime.ConnectionStateChanged -= OnConnection; runtime.ErrorRaised -= OnError; }
                runtime = FriendsRuntime.Instance;
                if (runtime != null) { runtime.ConnectionStateChanged += OnConnection; runtime.ErrorRaised += OnError; }
            }
            if (invitations.RemoveAll(Expired) > 0) Refresh();
        }

        private static bool Expired(GameInvite invite)
        {
            return DateTimeOffset.TryParse(invite.expiresAt, CultureInfo.InvariantCulture,
                DateTimeStyles.AssumeUniversal, out var expiresAt) && expiresAt <= DateTimeOffset.UtcNow;
        }

        private void OnInvite(InviteEvent message)
        {
            var payload = message?.payload;
            if (payload == null || !PlayerSession.HasPlayer) return;
            if (message.type == "invite.received" && payload.invite?.to?.id == PlayerSession.PlayerId)
            {
                var invite = payload.invite;
                if (!Expired(invite) && !invitations.Exists(item => item.id == invite.id)) invitations.Add(invite);
            }
            else if (message.type == "invite.updated")
            {
                invitations.RemoveAll(item => item.id == payload.inviteId);
                if (pendingId == payload.inviteId) pendingId = null;
            }
            else if (message.type == "invite.accept.ok" || message.type == "invite.decline.ok")
            {
                // Only this popup's pending invitation is removed; other invitations stay queued.
                if (pendingId != null) invitations.RemoveAll(item => item.id == pendingId);
                pendingId = null;
            }
            Refresh();
        }

        private void Refresh()
        {
            if (panel == null) return;
            panel.SetActive(invitations.Count > 0);
            if (invitations.Count == 0) { pendingId = null; return; }
            invitationText.text = (invitations[0].from?.displayName ?? "Player") + " wants to play with you";
            invitationText.richText = false;
            acceptButton.interactable = declineButton.interactable = closeButton.interactable = pendingId == null;
        }

        private void OnSelection(SelectionEvent message)
        {
            if (message?.type != "selection.started") return;
            Clear();
            GameSession.EnsureExists().SelectGameMode(GameMode.GridWarsOnline);
            if (SceneManager.GetActiveScene().name != "RoomOnline") SceneManager.LoadScene("RoomOnline");
        }

        public void Accept() { Respond(true); }
        public void Decline() { Respond(false); }

        private async void Respond(bool accept)
        {
            if (client == null || pendingId != null || invitations.Count == 0) return;
            var invite = invitations[0];
            if (Expired(invite)) { invitations.RemoveAt(0); Refresh(); return; }
            pendingId = invite.id;
            Refresh();
            try
            {
                // Awaiting here sends the command. The .ok/server event confirms the response.
                if (accept) await client.AcceptAsync(invite.id);
                else await client.DeclineAsync(invite.id);
            }
            catch (Exception error) { OnError(error.Message); }
        }

        private void OnError(string message)
        {
            if (pendingId == null) return;
            pendingId = null;
            Refresh();
            invitationText.text += "\n" + message;
        }

        private void OnPlayerChanged()
        {
            if (ownerId == PlayerSession.PlayerId) return;
            ownerId = PlayerSession.PlayerId;
            Clear();
        }

        private void OnConnection(FriendsConnectionState state)
        {
            if (state == FriendsConnectionState.Disconnected || state == FriendsConnectionState.Reconnecting ||
                state == FriendsConnectionState.Banned || state == FriendsConnectionState.TooManyConnections)
                Clear();
        }

        private void Clear() { invitations.Clear(); pendingId = null; Refresh(); }

        private void ResolveReferences()
        {
            var root = transform.Find("PanelInviteFriend");
            if (panel == null && root != null) panel = root.gameObject;
            if (panel == null) return;
            if (invitationText == null) invitationText = panel.transform.Find("Text (TMP)")?.GetComponent<TMP_Text>();
            if (acceptButton == null) acceptButton = panel.transform.Find("Accept")?.GetComponent<Button>();
            if (declineButton == null) declineButton = panel.transform.Find("Decline")?.GetComponent<Button>();
            if (closeButton == null) closeButton = panel.transform.Find("Close")?.GetComponent<Button>();
        }

        private void OnDestroy()
        {
            if (instance != this) return;
            instance = null;
            PlayerSession.Changed -= OnPlayerChanged;
            if (client != null) { client.InviteChanged -= OnInvite; client.SelectionChanged -= OnSelection; }
            if (runtime != null) { runtime.ConnectionStateChanged -= OnConnection; runtime.ErrorRaised -= OnError; }
            if (acceptButton != null) acceptButton.onClick.RemoveListener(Accept);
            if (declineButton != null) declineButton.onClick.RemoveListener(Decline);
            if (closeButton != null) closeButton.onClick.RemoveListener(Decline);
        }
    }
}
