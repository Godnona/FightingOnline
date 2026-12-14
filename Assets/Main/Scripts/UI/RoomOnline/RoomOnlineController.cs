using System;
using System.Collections;
using Ripp.Social;
using Ripp.UiLogin;
using TMPro;
using UnityEngine;
using UnityEngine.SceneManagement;
using UnityEngine.UI;

namespace Ripp.UiRoomOnline
{
    public sealed class RoomOnlineController : MonoBehaviour
    {
        [SerializeField] private GameObject optionPanel, createPanel, findPanel, friendPanel, roomPanel;
        [SerializeField] private TMP_InputField roomCodeInput;
        [SerializeField] private TMP_Text roomCodeText, onlineCountText;
        [SerializeField] private GameObject alertPrefab;
        [SerializeField] private Transform alertParent;
        [SerializeField, Min(0.1f)] private float alertDuration = 3f;
        [SerializeField] private Transform roomListContent;
        [SerializeField] private GameObject roomListItemPrefab;
        [SerializeField] private Transform player1, player2;
        [SerializeField] private RoomPlayerView playerPrefab;
        [SerializeField] private Button startButton;
        [SerializeField] private TMP_Text privateLabel, publicLabel;
        private string visibility = "private";
        private LobbyClient client;
        private FriendsRuntime runtime;
        private RoomPlayerView first, second;
        private GameObject alertInstance;
        private Coroutine alertTimer;

        private void Start()
        {
            UpdateVisibilityStyle();
            client = LobbyClient.Instance;
            runtime = FriendsRuntime.Instance;
            if (client == null || runtime == null) { ShowError("Sign in before entering Room Online."); return; }
            client.RoomChanged += OnRoom;
            client.SelectionChanged += OnSelection;
            client.InviteChanged += OnInvite;
            client.MessageReceived += OnMessage;
            runtime.ErrorRaised += ShowError;
            if (client.Room != null) DisplayRoom(client.Room);
            else if (!string.IsNullOrEmpty(client.SessionId)) DisplayPreparation();
            else ShowOptions();
        }
        private void OnDestroy()
        {
            if (client != null) { client.RoomChanged -= OnRoom; client.MessageReceived -= OnMessage; client.SelectionChanged -= OnSelection; client.InviteChanged -= OnInvite; }
            if (runtime != null) runtime.ErrorRaised -= ShowError;
            if (alertInstance != null) Destroy(alertInstance);
        }
        private void Show(GameObject panel)
        {
            foreach (var item in new[] { optionPanel, createPanel, findPanel, friendPanel, roomPanel })
                if (item != null) item.SetActive(item == panel);
        }
        public void ShowOptions() => Show(optionPanel);
        public void ShowCreate() => Show(createPanel);
        public void ShowFind() { Show(findPanel); RefreshLobby(); }
        public async void RefreshLobby()
        {
            if (client == null) return;
            try
            {
                var result = await client.GetLobbyAsync();
                if (!result.IsSuccess || result.Data == null) { ShowError(result.Error?.message ?? "Cannot load lobby."); return; }
                if (onlineCountText != null) onlineCountText.text = "Online: " + result.Data.onlinePlayers;
                if (roomListContent == null || roomListItemPrefab == null) return;
                for (int i = roomListContent.childCount - 1; i >= 0; i--) Destroy(roomListContent.GetChild(i).gameObject);
                foreach (var room in result.Data.rooms ?? Array.Empty<LobbyRoomSummary>())
                {
                    var item = Instantiate(roomListItemPrefab, roomListContent);
                    var nameTransform = item.transform.Find("Name/Text (TMP)");
                    var slotTransform = item.transform.Find("Slot/Text (TMP)");
                    var joinTransform = item.transform.Find("Join");
                    var nameText = nameTransform != null ? nameTransform.GetComponent<TMP_Text>() : null;
                    var slotText = slotTransform != null ? slotTransform.GetComponent<TMP_Text>() : null;
                    var joinButton = joinTransform != null ? joinTransform.GetComponent<Button>() : null;
                    if (nameText == null || slotText == null || joinButton == null)
                    {
                        Destroy(item);
                        ShowError("Room prefab needs Name/Text (TMP), Slot/Text (TMP), and a Join button.");
                        continue;
                    }
                    nameText.text = room.host?.displayName ?? "Player";
                    slotText.text = room.players + "/" + room.maxPlayers;
                    string code = room.code;
                    joinButton.onClick.AddListener(() => JoinByCode(code));
                }
            }
            catch (Exception e) { ShowError(e.Message); }
        }
        private async void JoinByCode(string code)
        {
            try { await client.JoinRoomAsync(code); } catch (Exception e) { ShowError(e.Message); }
        }
        public void ShowFriends() => Show(friendPanel);
        public async void InvitePlayer(string playerId)
        {
            try
            {
                if (client == null) { ShowError("Realtime connection is unavailable."); return; }
                if (!string.IsNullOrEmpty(client.SessionId)) { ShowError("Room is full"); return; }
                if (client.Room != null)
                {
                    ShowError(client.Room.members?.Length >= client.Room.maxPlayers ? "Room is full" : "Leave the room before sending a friend invite.");
                    return;
                }
                await client.InviteAsync(playerId);
            }
            catch (Exception e) { ShowError(e.Message); }
        }
        public void SetPrivate() { visibility = "private"; UpdateVisibilityStyle(); }
        public void SetPublic() { visibility = "public"; UpdateVisibilityStyle(); }
        private void UpdateVisibilityStyle()
        {
            if (privateLabel != null)
                privateLabel.fontStyle = visibility == "private" ? privateLabel.fontStyle | FontStyles.Bold : privateLabel.fontStyle & ~FontStyles.Bold;
            if (publicLabel != null)
                publicLabel.fontStyle = visibility == "public" ? publicLabel.fontStyle | FontStyles.Bold : publicLabel.fontStyle & ~FontStyles.Bold;
        }
        public async void CreateRoom()
        {
            try { if (client != null) await client.CreateRoomAsync(visibility); }
            catch (Exception e) { ShowError(e.Message); }
        }
        public async void JoinRoom()
        {
            try
            {
                if (client == null || roomCodeInput == null || string.IsNullOrWhiteSpace(roomCodeInput.text)) { ShowError("Enter a room code."); return; }
                await client.JoinRoomAsync(roomCodeInput.text.Trim());
            }
            catch (Exception e) { ShowError(e.Message); }
        }
        public async void LeaveRoom()
        {
            try
            {
                if (client != null && client.Room != null) await client.LeaveRoomAsync();
                else if (!string.IsNullOrEmpty(client?.SessionId)) await client.CancelAsync(client.SessionId);
                else ShowOptions();
            }
            catch (Exception e) { ShowError(e.Message); }
        }
        public void BackToMainMenu() { if (client != null && (client.Room != null || !string.IsNullOrEmpty(client.SessionId))) { ShowError("Leave the room first."); return; } SceneManager.LoadScene("MainMenuScene"); }
        public void StartLocalSelection()
        {
            bool hasRoom = client?.Room?.members?.Length == 2;
            bool hasSelection = client != null && !string.IsNullOrEmpty(client.SessionId) && client.SelectionPlayers.Length == 2;
            if (!hasRoom && !hasSelection) { ShowError("Two players are required."); return; }
            GameSession.EnsureExists().SelectGameMode(GameMode.GridWarsOnline);
            SceneManager.LoadScene("CharacterUpgradeScene");
        }
        private void OnRoom(RoomEvent e) { if (e?.payload?.room != null) DisplayRoom(e.payload.room); }
        private void OnSelection(SelectionEvent e) { if (e?.type == "selection.started") DisplayPreparation(); }
        private void OnInvite(InviteEvent e)
        {
            if (e?.type == "invite.updated" && client.Room == null && e.payload?.inviteId == client.SessionId)
            {
                ShowOptions();
                ShowError(e.payload?.reason ?? "Invitation ended.");
            }
        }
        private void DisplayPreparation()
        {
            Show(roomPanel);
            if (roomCodeText != null) roomCodeText.text = "Preparing - no room code yet";
            if (first != null) Destroy(first.gameObject);
            if (second != null) Destroy(second.gameObject);
            first = second = null;
            var players = client.SelectionPlayers;
            if (playerPrefab != null && player1 != null && players.Length > 0) { first = Instantiate(playerPrefab, player1); first.Bind(players[0].displayName); }
            if (playerPrefab != null && player2 != null && players.Length > 1) { second = Instantiate(playerPrefab, player2); second.Bind(players[1].displayName); }
            if (startButton != null) startButton.interactable = players.Length == 2;
        }
        private void OnMessage(string type) { if (type == "room.leave.ok" || type == "room.kicked") ShowOptions(); }
        private void DisplayRoom(GameRoom room)
        {
            Show(roomPanel);
            if (roomCodeText != null) roomCodeText.text = "ID: " + room.code;
            if (first != null) Destroy(first.gameObject);
            if (second != null) Destroy(second.gameObject);
            first = second = null;
            var members = room.members ?? Array.Empty<RoomMember>();
            if (playerPrefab != null && members.Length > 0 && player1 != null) { first = Instantiate(playerPrefab, player1); first.Bind(members[0].displayName); }
            if (playerPrefab != null && members.Length > 1 && player2 != null) { second = Instantiate(playerPrefab, player2); second.Bind(members[1].displayName); }
            if (startButton != null) startButton.interactable = members.Length == 2;
        }
        private void ShowError(string message)
        {
            if (alertPrefab == null || alertParent == null)
            {
                Debug.LogWarning(message, this);
                return;
            }

            if (alertInstance == null)
                alertInstance = Instantiate(alertPrefab, alertParent, false);

            TMP_Text label = alertInstance.GetComponentInChildren<TMP_Text>(true);
            if (label == null)
            {
                Debug.LogWarning("Alert prefab needs a TextMeshPro text component. " + message, this);
                return;
            }

            label.text = message == "ROOM_FULL" ? "Room is full" : message;
            alertInstance.transform.SetAsLastSibling();
            alertInstance.SetActive(true);
            if (alertTimer != null) StopCoroutine(alertTimer);
            alertTimer = StartCoroutine(HideAlert());
        }

        private IEnumerator HideAlert()
        {
            yield return new WaitForSecondsRealtime(alertDuration);
            if (alertInstance != null) alertInstance.SetActive(false);
            alertTimer = null;
        }
    }
}
