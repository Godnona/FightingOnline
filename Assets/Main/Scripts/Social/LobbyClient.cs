using System;
using System.Threading;
using System.Threading.Tasks;
using Ripp.ApiClient;
using Ripp.ApiClient.Core;
using Ripp.ApiClient.Social;
using UnityEngine;

namespace Ripp.Social
{
    [Serializable] public sealed class LobbyRoomSummary
    {
        public string id, code, mode, mapId;
        public int players, maxPlayers;
        public SocialPlayer host;
    }
    [Serializable] public sealed class LobbyResponse
    {
        public int onlinePlayers;
        public LobbyRoomSummary[] rooms;
    }
    [Serializable] public sealed class GameInvite
    {
        public string id, status, expiresAt, selectionDeadline;
        public SocialPlayer from, to;
    }
    [Serializable] public sealed class SelectionPlayer
    {
        public string playerId, characterId;
        public string[] serumIds;
        public bool confirmed;
    }
    [Serializable] public sealed class SelectionState
    {
        public string sessionId, selectionDeadline;
        public SelectionPlayer[] players;
    }
    [Serializable] public sealed class RoomMember
    {
        public string id, displayName, avatar, characterId;
        public string[] serumIds;
        public bool ready, isHost;
    }
    [Serializable] public sealed class GameRoom
    {
        public string id, code, hostId, mode, mapId, visibility;
        public int maxPlayers;
        public bool allReady;
        public RoomMember[] members;
    }
    [Serializable] public sealed class InviteEventPayload { public GameInvite invite; public string inviteId, status, reason; }
    [Serializable] public sealed class InviteEvent { public string type, id; public InviteEventPayload payload; }
    [Serializable] public sealed class SelectionEvent { public string type, id; public SelectionState payload; }
    [Serializable] public sealed class SelectionStartedPayload { public string sessionId, selectionDeadline; public SocialPlayer[] players; }
    [Serializable] public sealed class SelectionStartedEvent { public SelectionStartedPayload payload; }
    [Serializable] public sealed class RoomEventPayload { public GameRoom room; }
    [Serializable] public sealed class RoomEvent { public string type, id; public RoomEventPayload payload; }

    /// <summary>Game-facing protocol adapter. Events are delivered on the Unity main thread.</summary>
    public sealed class LobbyClient : MonoBehaviour
    {
        [Serializable] private sealed class PlayerPayload { public string playerId; }
        [Serializable] private sealed class InvitePayload { public string inviteId; }
        [Serializable] private sealed class SelectionPayload { public string sessionId, characterId; public string[] serumIds; }
        [Serializable] private sealed class SessionPayload { public string sessionId; }
        [Serializable] private sealed class CodePayload { public string code; }
        [Serializable] private sealed class RoomCreatePayload { public string visibility; }
        [Serializable] private sealed class RoomSelectPayload { public string characterId; public string[] serumIds; }
        [Serializable] private sealed class ReadyPayload { public bool ready; }
        [Serializable] private sealed class EmptyPayload { }
        public static LobbyClient Instance { get; private set; }
        public event Action<string> MessageReceived;
        private void Awake()
        {
            if (Instance != null && Instance != this) { Destroy(gameObject); return; }
            Instance = this;
            DontDestroyOnLoad(gameObject);
        }
        private void Update()
        {
            if (runtime == null && FriendsRuntime.Instance != null)
            {
                runtime = FriendsRuntime.Instance;
                runtime.LobbyMessageReceived += OnMessage;
            }
        }
        private void OnDestroy() { if (Instance == this) Instance = null; }

        public string SessionId { get; private set; }
        public GameRoom Room { get; private set; }
        public SocialPlayer[] SelectionPlayers { get; private set; } = Array.Empty<SocialPlayer>();
        public SelectionState CurrentSelection { get; private set; }
        public event Action<InviteEvent> InviteChanged;
        public event Action<SelectionEvent> SelectionChanged;
        public event Action<RoomEvent> RoomChanged;
        private FriendsRuntime runtime;

        private void OnEnable()
        {
            runtime = FriendsRuntime.Instance;
            if (runtime != null) runtime.LobbyMessageReceived += OnMessage;
            else Debug.LogWarning("LobbyClient needs an active FriendsRuntime.", this);
        }
        private void OnDisable()
        {
            if (runtime != null) runtime.LobbyMessageReceived -= OnMessage;
            runtime = null;
        }
        public Task<ApiResult<LobbyResponse>> GetLobbyAsync(CancellationToken token = default)
        {
            return ApiBootstrap.Api.Client.SendAsync<LobbyResponse>("GET", "/lobby", requiresAuthentication: true, cancellationToken: token);
        }
        public Task InviteAsync(string playerId) => Send("invite.send", new PlayerPayload { playerId = playerId });
        public Task AcceptAsync(string inviteId) => Send("invite.accept", new InvitePayload { inviteId = inviteId });
        public Task DeclineAsync(string inviteId) => Send("invite.decline", new InvitePayload { inviteId = inviteId });
        public Task CancelAsync(string inviteId) => Send("invite.cancel", new InvitePayload { inviteId = inviteId });
        public Task SelectAsync(string characterId, string[] serumIds) => Send("selection.update", new SelectionPayload { sessionId = SessionId, characterId = characterId, serumIds = serumIds });
        public Task ConfirmAsync() => Send("selection.confirm", new SessionPayload { sessionId = SessionId });
        public Task CreateRoomAsync(string visibility) => Send("room.create", new RoomCreatePayload { visibility = visibility });
        public Task LeaveRoomAsync() => Send("room.leave", new EmptyPayload());
        public Task SelectRoomAsync(string characterId, string[] serumIds) => Send("room.select", new RoomSelectPayload { characterId = characterId, serumIds = serumIds });
        public Task ReadyRoomAsync() => Send("room.ready", new ReadyPayload { ready = true });
        public Task JoinRoomAsync(string code) => Send("room.join", new CodePayload { code = code });
        private Task Send(string type, object payload)
        {
            if (runtime == null) throw new InvalidOperationException("Realtime connection is unavailable.");
            return runtime.SendLobbyMessageAsync(type, payload);
        }
        private void OnMessage(string type, string json)
        {
            MessageReceived?.Invoke(type);
            if (type == "room.leave.ok" || type == "room.kicked") Room = null;
            if (type.StartsWith("invite.", StringComparison.Ordinal))
            {
                InviteChanged?.Invoke(JsonUtility.FromJson<InviteEvent>(json));
                if (type == "invite.updated")
                {
                    var e = JsonUtility.FromJson<InviteEvent>(json);
                    if (e?.payload?.inviteId == SessionId && e.payload.status != "accepted")
                    { SessionId = null; CurrentSelection = null; SelectionPlayers = Array.Empty<SocialPlayer>(); }
                }
            }
            else if (type == "selection.started" || type == "selection.state" || type == "selection.completed")
            {
                if (type == "selection.started")
                {
                    var started = JsonUtility.FromJson<SelectionStartedEvent>(json)?.payload;
                    if (started == null) return;
                    SelectionPlayers = started.players ?? Array.Empty<SocialPlayer>();
                    CurrentSelection = null;
                }
                var e = JsonUtility.FromJson<SelectionEvent>(json);
                if (e?.payload != null) SessionId = e.payload.sessionId;
                if (type != "selection.started") CurrentSelection = e?.payload;
                SelectionChanged?.Invoke(e);
            }
            else if (type == "room.state")
            {
                var e = JsonUtility.FromJson<RoomEvent>(json);
                Room = e?.payload?.room;
                SessionId = null;
                RoomChanged?.Invoke(e);
            }
        }
    }
}
