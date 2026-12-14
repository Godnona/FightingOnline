using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Net.WebSockets;
using System.Threading;
using System.Threading.Tasks;
using Ripp.ApiClient;
using Ripp.ApiClient.Authentication;
using Ripp.ApiClient.Core;
using Ripp.ApiClient.Social;
using Ripp.UiLogin;
using UnityEngine;

namespace Ripp.Social
{
    public enum FriendsConnectionState
    {
        Disconnected,
        Connecting,
        Authenticating,
        Synchronizing,
        Connected,
        Reconnecting,
        Banned,
        TooManyConnections,
        Error
    }

    public sealed class FriendNotification
    {
        public string Type { get; }
        public SocialPlayer Player { get; }

        public FriendNotification(string type, SocialPlayer player)
        {
            Type = type;
            Player = player;
        }
    }

    [DefaultExecutionOrder(-900)]
    [DisallowMultipleComponent]
    public sealed class FriendsRuntime : MonoBehaviour
    {
        private static readonly TimeSpan ReconciliationInterval = TimeSpan.FromSeconds(10);

        private readonly ConcurrentQueue<Action> mainThreadActions = new ConcurrentQueue<Action>();
        private readonly List<string> bufferedMessages = new List<string>();
        private readonly SemaphoreSlim syncLock = new SemaphoreSlim(1, 1);
        private readonly System.Random random = new System.Random();

        private CancellationTokenSource sessionCancellation;
        private Task connectionTask;
        private Task reconciliationTask;
        private IRealtimeTransport activeTransport;
        private bool isSynchronizing;
        private bool realtimeAuthenticated;
        private int connectionGeneration;

        public static FriendsRuntime Instance { get; private set; }

        public FriendsStore Store { get; } = new FriendsStore();
        public FriendsConnectionState ConnectionState { get; private set; } = FriendsConnectionState.Disconnected;
        public string LastError { get; private set; }

        public event Action<FriendsConnectionState> ConnectionStateChanged;
        public event Action<string> ErrorRaised;
        public event Action<FriendNotification> NotificationRaised;
        public event Action<string, string> LobbyMessageReceived;

        public Task SendLobbyMessageAsync(string type, object payload, CancellationToken cancellationToken = default)
        {
            IRealtimeTransport transport = activeTransport;
            if (!realtimeAuthenticated || transport == null || !transport.IsOpen)
                throw new InvalidOperationException("Realtime connection is not authenticated.");
            string json = JsonUtility.ToJson(new LobbyCommand { type = type, id = Guid.NewGuid().ToString("N"), payload = JsonUtility.ToJson(payload) });
            // JsonUtility cannot serialize polymorphic payloads; insert the already serialized object.
            int marker = json.IndexOf("\"payload\":", StringComparison.Ordinal);
            json = json.Substring(0, marker) + "\"payload\":" + JsonUtility.ToJson(payload) + "}";
            return transport.SendTextAsync(json, cancellationToken);
        }

        [Serializable] private sealed class LobbyCommand { public string type; public string id; public string payload; }

        private void Awake()
        {
            if (Instance != null && Instance != this)
            {
                Destroy(this);
                return;
            }

            Instance = this;
            PlayerSession.Changed += HandlePlayerSessionChanged;
            ApiBootstrap.SessionInvalidated += HandleSessionInvalidated;
        }

        private void Start()
        {
            EvaluateSession();
        }

        private void Update()
        {
            while (mainThreadActions.TryDequeue(out Action action))
            {
                action();
            }
        }

        private void OnApplicationPause(bool paused)
        {
            if (!paused && PlayerSession.HasPlayer)
            {
                RestartConnection();
            }
        }

        private void OnApplicationQuit()
        {
            StopSession(false);
        }

        private void OnDestroy()
        {
            if (Instance != this)
            {
                return;
            }

            PlayerSession.Changed -= HandlePlayerSessionChanged;
            ApiBootstrap.SessionInvalidated -= HandleSessionInvalidated;
            StopSession(false);
            Instance = null;
        }

        public void StopForLogout()
        {
            StopSession(true);
        }

        public Task SynchronizeNowAsync(CancellationToken cancellationToken = default)
        {
            return SynchronizeAsync(connectionGeneration, cancellationToken);
        }

        public Task<ApiResult<SearchPlayersResponse>> SearchPlayersAsync(
            string query,
            CancellationToken cancellationToken = default)
        {
            return RequireApi().Friends.SearchPlayersAsync(query, cancellationToken);
        }

        public async Task<ApiResult<SendFriendRequestResponse>> SendRequestAsync(
            string playerId,
            CancellationToken cancellationToken = default)
        {
            ApiResult<SendFriendRequestResponse> result =
                await RequireApi().Friends.SendRequestAsync(playerId, cancellationToken);

            if (result.IsSuccess && result.Data != null)
            {
                if (result.Data.WasAccepted)
                {
                    await SynchronizeNowAsync(cancellationToken);
                }
                else
                {
                    Store.ApplyRequestSent(result.Data.player);
                }
            }

            return result;
        }

        public async Task<ApiResult<AcceptFriendRequestResponse>> AcceptRequestAsync(
            string playerId,
            CancellationToken cancellationToken = default)
        {
            ApiResult<AcceptFriendRequestResponse> result =
                await RequireApi().Friends.AcceptRequestAsync(playerId, cancellationToken);

            if (result.IsSuccess && result.Data?.friend != null)
            {
                Store.ApplyRequestAccepted(result.Data.friend);
                // The response updates the accepting player's UI immediately. Re-read the
                // authoritative state as well so stale requests/presence from an older
                // connection cannot leave either Friends tab out of sync.
                await SynchronizeNowAsync(cancellationToken);
            }
            else if (result.IsSuccess)
            {
                // The REST contract returns the accepted friend. If an older deployment omits
                // that payload, reconcile from REST so the acting player's UI still updates.
                await SynchronizeNowAsync(cancellationToken);
            }
            else if (result.Error?.code == ApiErrorCodes.FriendRequestNotFound)
            {
                await SynchronizeNowAsync(cancellationToken);
            }

            return result;
        }

        public async Task<ApiResult<NoContent>> DeclineRequestAsync(
            string playerId,
            CancellationToken cancellationToken = default)
        {
            ApiResult<NoContent> result =
                await RequireApi().Friends.DeclineRequestAsync(playerId, cancellationToken);
            if (result.IsSuccess)
            {
                Store.RemoveIncoming(playerId);
            }
            else if (result.Error?.code == ApiErrorCodes.FriendRequestNotFound)
            {
                await SynchronizeNowAsync(cancellationToken);
            }

            return result;
        }

        public async Task<ApiResult<NoContent>> CancelRequestAsync(
            string playerId,
            CancellationToken cancellationToken = default)
        {
            ApiResult<NoContent> result =
                await RequireApi().Friends.CancelRequestAsync(playerId, cancellationToken);
            if (result.IsSuccess)
            {
                Store.RemoveOutgoing(playerId);
            }
            else if (result.Error?.code == ApiErrorCodes.FriendRequestNotFound)
            {
                await SynchronizeNowAsync(cancellationToken);
            }

            return result;
        }

        public async Task<ApiResult<NoContent>> RemoveFriendAsync(
            string playerId,
            CancellationToken cancellationToken = default)
        {
            ApiResult<NoContent> result =
                await RequireApi().Friends.RemoveFriendAsync(playerId, cancellationToken);
            if (result.IsSuccess)
            {
                Store.RemoveFriend(playerId);
            }
            else if (result.Error?.code == ApiErrorCodes.NotFriends)
            {
                await SynchronizeNowAsync(cancellationToken);
            }

            return result;
        }

        private void HandlePlayerSessionChanged()
        {
            EvaluateSession();
        }

        private void HandleSessionInvalidated()
        {
            StopSession(true);
        }

        private void EvaluateSession()
        {
            AuthSession session = ApiBootstrap.Api?.TokenStorage.Current;
            bool canConnect = PlayerSession.HasPlayer &&
                              session != null &&
                              !string.IsNullOrWhiteSpace(session.accessToken);

            if (canConnect)
            {
                StartSession();
            }
            else
            {
                StopSession(true);
            }
        }

        private void StartSession()
        {
            if ((connectionTask != null && !connectionTask.IsCompleted) ||
                (reconciliationTask != null && !reconciliationTask.IsCompleted))
            {
                return;
            }

            sessionCancellation?.Dispose();
            sessionCancellation = new CancellationTokenSource();
            connectionGeneration++;
            int generation = connectionGeneration;
            connectionTask = ConnectionLoopAsync(generation, sessionCancellation.Token);
            reconciliationTask = ReconcileLoopAsync(generation, sessionCancellation.Token);
        }

        private async Task ReconcileLoopAsync(int generation, CancellationToken cancellationToken)
        {
            try
            {
                // REST must also work when a socket stays open but misses a friend event.
                while (!cancellationToken.IsCancellationRequested && generation == connectionGeneration)
                {
                    await SynchronizeAsync(generation, cancellationToken, skipIfBusy: true);
                    await Task.Delay(ReconciliationInterval, cancellationToken);
                }
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
            }
        }

        private void RestartConnection()
        {
            StopSession(false);
            if (PlayerSession.HasPlayer)
            {
                StartSession();
            }
        }

        private void StopSession(bool clearData)
        {
            connectionGeneration++;
            realtimeAuthenticated = false;
            activeTransport = null;
            isSynchronizing = false;
            bufferedMessages.Clear();
            sessionCancellation?.Cancel();
            sessionCancellation?.Dispose();
            sessionCancellation = null;
            connectionTask = null;
            reconciliationTask = null;
            SetConnectionState(FriendsConnectionState.Disconnected);
            if (clearData)
            {
                Store.Reset();
            }
        }

        private async Task ConnectionLoopAsync(int generation, CancellationToken cancellationToken)
        {
            int reconnectAttempt = 0;
            while (!cancellationToken.IsCancellationRequested && generation == connectionGeneration)
            {
                ApiClientContext api = ApiBootstrap.Api;
                AuthSession session = api?.TokenStorage.Current;
                if (api == null || session == null || string.IsNullOrWhiteSpace(session.accessToken))
                {
                    return;
                }

                string accessToken = session.accessToken;
                int? closeCode = null;
                bool authenticated = false;

                Enqueue(() => SetConnectionState(
                    reconnectAttempt == 0 ? FriendsConnectionState.Connecting : FriendsConnectionState.Reconnecting));

                try
                {
                    using (IRealtimeTransport transport = new ClientWebSocketTransport())
                    {
                        await transport.ConnectAsync(new Uri(api.Settings.GetWebSocketUrl()), cancellationToken);
                        Enqueue(() => SetConnectionState(FriendsConnectionState.Authenticating));
                        await transport.SendTextAsync(
                            RealtimeJson.Auth(accessToken, Guid.NewGuid().ToString("N")),
                            cancellationToken);

                        using (var authTimeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken))
                        {
                            authTimeout.CancelAfter(TimeSpan.FromSeconds(6));
                            while (!authenticated && !authTimeout.IsCancellationRequested)
                            {
                                SocketMessage message = await transport.ReceiveAsync(authTimeout.Token);
                                if (message.IsClose)
                                {
                                    closeCode = message.CloseCode;
                                    break;
                                }

                                RealtimeEnvelope envelope = RealtimeJson.ReadEnvelope(message.Text);
                                if (envelope?.type == "auth.ok")
                                {
                                    AuthOkMessage authOk = JsonUtility.FromJson<AuthOkMessage>(message.Text);
                                    if (authOk?.payload == null ||
                                        !string.Equals(authOk.payload.userId, PlayerSession.PlayerId, StringComparison.Ordinal))
                                    {
                                        throw new InvalidOperationException("Realtime auth returned a different player.");
                                    }

                                    authenticated = true;
                                    activeTransport = transport;
                                    reconnectAttempt = 0;
                                    Enqueue(() => OnRealtimeAuthenticated(generation));
                                }
                                else
                                {
                                    EnqueueMessage(message.Text);
                                }
                            }
                        }

                        if (authenticated && !closeCode.HasValue)
                        {
                            closeCode = await ReceiveAuthenticatedAsync(transport, cancellationToken);
                        }

                        if (transport.IsOpen)
                        {
                            using (var closeTimeout = new CancellationTokenSource(TimeSpan.FromSeconds(2)))
                            {
                                await transport.CloseAsync("reconnect", closeTimeout.Token);
                            }
                        }
                    }
                }
                catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
                {
                    return;
                }
                catch (OperationCanceledException)
                {
                    closeCode = 4008;
                }
                catch (Exception exception)
                {
                    Enqueue(() => RaiseError($"Realtime connection failed: {exception.Message}"));
                }

                if (generation == connectionGeneration)
                {
                    activeTransport = null;
                    Enqueue(() => { if (generation == connectionGeneration) realtimeAuthenticated = false; });
                }
                if (cancellationToken.IsCancellationRequested || generation != connectionGeneration)
                {
                    return;
                }

                if (closeCode == 4003)
                {
                    Enqueue(() => SetConnectionState(FriendsConnectionState.Banned));
                    return;
                }

                if (closeCode == 4030)
                {
                    Enqueue(() => SetConnectionState(FriendsConnectionState.TooManyConnections));
                    return;
                }

                if (closeCode == 4001)
                {
                    RefreshOutcome refresh = await api.RefreshSessionAsync(accessToken, cancellationToken);
                    if (!refresh.IsSuccess && refresh.Error?.code == ApiErrorCodes.InvalidRefreshToken)
                    {
                        return;
                    }
                }

                reconnectAttempt++;
                int exponent = Math.Min(reconnectAttempt - 1, 5);
                double seconds = Math.Min(30, Math.Pow(2, exponent)) + random.NextDouble();
                Enqueue(() => SetConnectionState(FriendsConnectionState.Reconnecting));
                await Task.Delay(TimeSpan.FromSeconds(seconds), cancellationToken);
            }
        }

        private async Task<int?> ReceiveAuthenticatedAsync(
            IRealtimeTransport transport,
            CancellationToken cancellationToken)
        {
            DateTime nextPingAt = DateTime.UtcNow.AddSeconds(25);
            Task<SocketMessage> receiveTask = transport.ReceiveAsync(cancellationToken);

            while (!cancellationToken.IsCancellationRequested)
            {
                TimeSpan untilPing = nextPingAt - DateTime.UtcNow;
                if (untilPing < TimeSpan.Zero)
                {
                    untilPing = TimeSpan.Zero;
                }

                using (var pingDelayCancellation =
                       CancellationTokenSource.CreateLinkedTokenSource(cancellationToken))
                {
                    Task pingDelay = Task.Delay(untilPing, pingDelayCancellation.Token);
                    Task completed = await Task.WhenAny(receiveTask, pingDelay);
                    if (completed == pingDelay)
                    {
                        await transport.SendTextAsync(
                            RealtimeJson.Ping(Guid.NewGuid().ToString("N")),
                            cancellationToken);
                        nextPingAt = DateTime.UtcNow.AddSeconds(25);
                        continue;
                    }

                    pingDelayCancellation.Cancel();
                }

                SocketMessage message = await receiveTask;
                if (message.IsClose)
                {
                    return message.CloseCode;
                }

                EnqueueMessage(message.Text);
                receiveTask = transport.ReceiveAsync(cancellationToken);
            }

            return null;
        }

        private void OnRealtimeAuthenticated(int generation)
        {
            if (generation != connectionGeneration)
            {
                return;
            }

            realtimeAuthenticated = true;
            _ = SynchronizeAsync(generation, sessionCancellation?.Token ?? default);
        }

        private async Task SynchronizeAsync(
            int generation,
            CancellationToken cancellationToken,
            bool skipIfBusy = false)
        {
            try
            {
                if (skipIfBusy)
                {
                    if (!await syncLock.WaitAsync(0, cancellationToken))
                    {
                        return;
                    }
                }
                else
                {
                    await syncLock.WaitAsync(cancellationToken);
                }
            }
            catch (OperationCanceledException)
            {
                return;
            }

            try
            {
                if (generation != connectionGeneration || !PlayerSession.HasPlayer || ApiBootstrap.Api == null)
                {
                    return;
                }

                isSynchronizing = true;
                if (realtimeAuthenticated && !skipIfBusy)
                {
                    SetConnectionState(FriendsConnectionState.Synchronizing);
                }

                Task<ApiResult<FriendsResponse>> friendsTask =
                    ApiBootstrap.Api.Friends.GetFriendsAsync(cancellationToken);
                Task<ApiResult<FriendRequestsResponse>> requestsTask =
                    ApiBootstrap.Api.Friends.GetRequestsAsync(cancellationToken);
                await Task.WhenAll(friendsTask, requestsTask);

                // A logout or account switch may finish while the HTTP requests are in flight.
                if (generation != connectionGeneration || cancellationToken.IsCancellationRequested)
                {
                    return;
                }

                ApiResult<FriendsResponse> friendsResult = await friendsTask;
                ApiResult<FriendRequestsResponse> requestsResult = await requestsTask;
                if (friendsResult.IsSuccess && requestsResult.IsSuccess &&
                    friendsResult.Data != null && requestsResult.Data != null)
                {
                    Store.ReplaceServerState(
                        friendsResult.Data.friends,
                        requestsResult.Data.incoming,
                        requestsResult.Data.outgoing);
                }
                else
                {
                    ApiError error = !friendsResult.IsSuccess ? friendsResult.Error : requestsResult.Error;
                    RaiseError(error?.message ?? "Could not synchronize friends.");
                }
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception exception)
            {
                RaiseError($"Could not synchronize friends: {exception.Message}");
            }
            finally
            {
                if (generation == connectionGeneration)
                {
                    isSynchronizing = false;
                    ReplayBufferedMessages();
                    if (realtimeAuthenticated)
                    {
                        SetConnectionState(FriendsConnectionState.Connected);
                    }
                }
                syncLock.Release();
            }
        }

        private void EnqueueMessage(string json)
        {
            Enqueue(() => HandleRealtimeMessage(json));
        }

        private void HandleRealtimeMessage(string json)
        {
            RealtimeEnvelope envelope;
            try
            {
                envelope = RealtimeJson.ReadEnvelope(json);
            }
            catch (Exception exception)
            {
                RaiseError($"Invalid realtime message: {exception.Message}");
                return;
            }

            if (envelope == null || string.IsNullOrWhiteSpace(envelope.type))
            {
                return;
            }

            if (isSynchronizing && IsDomainEvent(envelope.type))
            {
                bufferedMessages.Add(json);
                return;
            }

            if (envelope.type.StartsWith("invite.", StringComparison.Ordinal) ||
                envelope.type.StartsWith("selection.", StringComparison.Ordinal) ||
                envelope.type.StartsWith("room.", StringComparison.Ordinal))
                LobbyMessageReceived?.Invoke(envelope.type, json);

            ApplyRealtimeMessage(envelope.type, json);
        }

        private void ApplyRealtimeMessage(string type, string json)
        {
            switch (type)
            {
                case "presence.snapshot":
                    PresenceSnapshotMessage snapshot = JsonUtility.FromJson<PresenceSnapshotMessage>(json);
                    Store.ReplacePresence(snapshot?.payload?.friends);
                    break;

                case "presence.update":
                    PresenceUpdateMessage update = JsonUtility.FromJson<PresenceUpdateMessage>(json);
                    if (update?.payload != null)
                    {
                        Store.ApplyPresence(update.payload.playerId, update.payload.status);
                    }
                    break;

                case "friend.request.received":
                    FriendRequestReceivedMessage received =
                        JsonUtility.FromJson<FriendRequestReceivedMessage>(json);
                    if (received?.payload?.player != null)
                    {
                        Store.ApplyRequestReceived(new FriendRequestData
                        {
                            player = received.payload.player,
                            sentAt = received.payload.sentAt
                        });
                        NotificationRaised?.Invoke(new FriendNotification(type, received.payload.player));
                    }
                    break;

                case "friend.request.accepted":
                    FriendAcceptedMessage accepted = JsonUtility.FromJson<FriendAcceptedMessage>(json);
                    if (accepted?.payload?.friend != null)
                    {
                        Store.ApplyRequestAccepted(accepted.payload.friend);
                        NotificationRaised?.Invoke(new FriendNotification(type, new SocialPlayer
                        {
                            id = accepted.payload.friend.id,
                            displayName = accepted.payload.friend.displayName,
                            avatar = accepted.payload.friend.avatar
                        }));
                    }
                    break;

                case "friend.request.cancelled":
                    PlayerIdMessage cancelled = JsonUtility.FromJson<PlayerIdMessage>(json);
                    Store.RemoveIncoming(cancelled?.payload?.playerId);
                    break;

                case "friend.removed":
                    PlayerIdMessage removed = JsonUtility.FromJson<PlayerIdMessage>(json);
                    Store.RemoveFriend(removed?.payload?.playerId);
                    break;

                case "error":
                    RealtimeErrorMessage error = JsonUtility.FromJson<RealtimeErrorMessage>(json);
                    RaiseError(error?.payload?.code ?? "Realtime server error.");
                    break;

                case "pong":
                case "auth.ok":
                    break;

                default:
                    // Forward compatibility: unknown event types are intentionally ignored.
                    break;
            }
        }

        private void ReplayBufferedMessages()
        {
            if (bufferedMessages.Count == 0)
            {
                return;
            }

            string[] pending = bufferedMessages.ToArray();
            bufferedMessages.Clear();
            foreach (string json in pending)
            {
                RealtimeEnvelope envelope = RealtimeJson.ReadEnvelope(json);
                if (envelope != null)
                {
                    ApplyRealtimeMessage(envelope.type, json);
                }
            }
        }

        private static bool IsDomainEvent(string type)
        {
            return type == "presence.snapshot" ||
                   type == "presence.update" ||
                   type == "friend.request.received" ||
                   type == "friend.request.accepted" ||
                   type == "friend.request.cancelled" ||
                   type == "friend.removed";
        }

        private void SetConnectionState(FriendsConnectionState state)
        {
            if (ConnectionState == state)
            {
                return;
            }

            ConnectionState = state;
            ConnectionStateChanged?.Invoke(state);
        }

        private void RaiseError(string message)
        {
            LastError = message;
            ErrorRaised?.Invoke(message);
            Debug.LogWarning(message, this);
        }

        private void Enqueue(Action action)
        {
            if (action != null)
            {
                mainThreadActions.Enqueue(action);
            }
        }

        private static ApiClientContext RequireApi()
        {
            return ApiBootstrap.Api ?? throw new InvalidOperationException("API client is not initialized.");
        }
    }
}
