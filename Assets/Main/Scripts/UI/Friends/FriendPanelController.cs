using System;
using System.Threading;
using System.Threading.Tasks;
using Ripp.ApiClient.Core;
using Ripp.ApiClient.Social;
using Ripp.Social;
using TMPro;
using UnityEngine;
using UnityEngine.UI;

namespace Ripp.UiFriends
{
    public sealed class FriendPanelController : MonoBehaviour
    {
        [Header("Panel and tabs")]
        [SerializeField] private GameObject panelRoot;
        [SerializeField] private GameObject friendsTabRoot;
        [SerializeField] private GameObject requestsTabRoot;
        [SerializeField] private GameObject searchTabRoot;
        [SerializeField] private TMP_Text requestBadgeText;
        [SerializeField] private TMP_Text connectionStateText;
        [SerializeField] private TMP_Text feedbackText;

        [Header("Friends")]
        [SerializeField] private Transform friendsContent;
        [SerializeField] private FriendListItemView friendItemPrefab;
        [SerializeField] private GameObject friendsEmptyState;

        [Header("Requests")]
        [SerializeField] private Transform incomingContent;
        [SerializeField] private Transform outgoingContent;
        [SerializeField] private FriendRequestItemView requestItemPrefab;
        [SerializeField] private GameObject incomingEmptyState;
        [SerializeField] private GameObject outgoingEmptyState;

        [Header("Search")]
        [SerializeField] private TMP_InputField searchInput;
        [SerializeField] private Transform searchContent;
        [SerializeField] private FriendSearchResultItemView searchItemPrefab;
        [SerializeField] private GameObject searchEmptyState;
        [SerializeField, Range(0.3f, 0.5f)] private float searchDebounceSeconds = 0.4f;

        [Header("Remove confirmation")]
        [SerializeField] private GameObject removeConfirmationRoot;
        [SerializeField] private TMP_Text removeConfirmationText;
        [SerializeField] private Button confirmRemoveButton;
        [SerializeField] private Button cancelRemoveButton;

        private FriendsRuntime runtime;
        private SocialPlayer[] searchResults = Array.Empty<SocialPlayer>();
        private CancellationTokenSource lifetimeCancellation;
        private CancellationTokenSource searchCancellation;
        private string pendingRemovePlayerId;

        private void Awake()
        {
            if (removeConfirmationRoot != null)
            {
                removeConfirmationRoot.SetActive(false);
                confirmRemoveButton.onClick.AddListener(ConfirmRemove);
                cancelRemoveButton.onClick.AddListener(CancelRemove);
            }
        }

        private void OnEnable()
        {
            lifetimeCancellation = new CancellationTokenSource();
            if (searchInput != null)
            {
                searchInput.onValueChanged.AddListener(HandleSearchChanged);
            }
            AttachRuntime();
            RebuildAll();
            SynchronizeIfReady();
        }

        private void Start()
        {
            // OnEnable normally performs the initial attach and sync. Keep this fallback
            // for scene load ordering where FriendsRuntime is created one frame later.
            if (runtime == null)
            {
                AttachRuntime();
                RebuildAll();
                SynchronizeIfReady();
            }
        }

        private void OnDisable()
        {
            DetachRuntime();
            if (searchInput != null)
            {
                searchInput.onValueChanged.RemoveListener(HandleSearchChanged);
            }
            searchCancellation?.Cancel();
            searchCancellation?.Dispose();
            searchCancellation = null;
            lifetimeCancellation?.Cancel();
            lifetimeCancellation?.Dispose();
            lifetimeCancellation = null;
        }

        public void Open()
        {
            panelRoot.SetActive(true);
            ShowFriendsTab();
        }

        public void Close()
        {
            panelRoot.SetActive(false);
        }

        public void Refresh()
        {
            SynchronizeIfReady();
        }

        private void SynchronizeIfReady()
        {
            if (runtime != null && lifetimeCancellation != null)
            {
                _ = runtime.SynchronizeNowAsync(lifetimeCancellation.Token);
            }
        }

        public void ShowFriendsTab()
        {
            SetTabs(friends: true, requests: false, search: false);
            AttachRuntime();
            if (runtime != null)
            {
                RebuildFriends();
            }
            SynchronizeIfReady();
        }

        public void ShowRequestsTab()
        {
            SetTabs(friends: false, requests: true, search: false);
        }

        public void ShowSearchTab()
        {
            SetTabs(friends: false, requests: false, search: true);
            searchInput?.ActivateInputField();
        }

        private void AttachRuntime()
        {
            if (runtime == FriendsRuntime.Instance)
            {
                return;
            }

            DetachRuntime();
            runtime = FriendsRuntime.Instance;
            if (runtime == null)
            {
                SetFeedback("Friends service is not ready.");
                return;
            }

            runtime.Store.Changed += RebuildAll;
            runtime.ConnectionStateChanged += HandleConnectionStateChanged;
            runtime.ErrorRaised += SetFeedback;
            HandleConnectionStateChanged(runtime.ConnectionState);
        }

        private void DetachRuntime()
        {
            if (runtime == null)
            {
                return;
            }

            runtime.Store.Changed -= RebuildAll;
            runtime.ConnectionStateChanged -= HandleConnectionStateChanged;
            runtime.ErrorRaised -= SetFeedback;
            runtime = null;
        }

        private void RebuildAll()
        {
            if (runtime == null)
            {
                return;
            }

            RebuildFriends();
            RebuildRequests();
            RebuildSearchResults();
            if (requestBadgeText != null)
            {
                int count = runtime.Store.IncomingCount;
                requestBadgeText.gameObject.SetActive(count > 0);
                requestBadgeText.text = count > 99 ? "99+" : count.ToString();
            }
        }

        private void RebuildFriends()
        {
            ClearChildren(friendsContent);
            var friends = runtime.Store.Friends;
            foreach (FriendData friend in friends)
            {
                FriendListItemView item = Instantiate(friendItemPrefab, friendsContent);
                item.Bind(friend, runtime.Store.GetPresence(friend.id), RequestRemove);
            }
            friendsEmptyState?.SetActive(friends.Count == 0);
        }

        private void RebuildRequests()
        {
            ClearChildren(incomingContent);
            ClearChildren(outgoingContent);

            var incoming = runtime.Store.Incoming;
            foreach (FriendRequestData request in incoming)
            {
                FriendRequestItemView item = Instantiate(requestItemPrefab, incomingContent);
                item.BindIncoming(request, AcceptRequest, DeclineRequest);
            }

            var outgoing = runtime.Store.Outgoing;
            foreach (FriendRequestData request in outgoing)
            {
                FriendRequestItemView item = Instantiate(requestItemPrefab, outgoingContent);
                item.BindOutgoing(request, CancelRequest);
            }

            incomingEmptyState?.SetActive(incoming.Count == 0);
            outgoingEmptyState?.SetActive(outgoing.Count == 0);
        }

        private void RebuildSearchResults()
        {
            ClearChildren(searchContent);
            foreach (SocialPlayer player in searchResults)
            {
                FriendSearchResultItemView item = Instantiate(searchItemPrefab, searchContent);
                item.Bind(player, runtime.Store.RelationshipWith(player.id), HandleSearchAction);
            }
            searchEmptyState?.SetActive(searchResults.Length == 0);
        }

        private async void HandleSearchChanged(string query)
        {
            searchCancellation?.Cancel();
            searchCancellation?.Dispose();
            searchCancellation = CancellationTokenSource.CreateLinkedTokenSource(
                lifetimeCancellation?.Token ?? default);
            CancellationToken cancellationToken = searchCancellation.Token;

            string normalized = query == null ? string.Empty : query.Trim();
            if (normalized.Length == 0)
            {
                searchResults = Array.Empty<SocialPlayer>();
                SetFeedback(string.Empty);
                RebuildSearchResults();
                return;
            }

            if (!IsValidSearch(normalized))
            {
                searchResults = Array.Empty<SocialPlayer>();
                SetFeedback("Use 1-16 letters, numbers, or underscores.");
                RebuildSearchResults();
                return;
            }

            try
            {
                await Task.Delay(TimeSpan.FromSeconds(searchDebounceSeconds), cancellationToken);
                ApiResult<SearchPlayersResponse> result =
                    await runtime.SearchPlayersAsync(normalized, cancellationToken);
                if (cancellationToken.IsCancellationRequested)
                {
                    return;
                }

                if (result.IsSuccess)
                {
                    searchResults = result.Data?.players ?? Array.Empty<SocialPlayer>();
                    SetFeedback(searchResults.Length == 0 ? "No players found." : string.Empty);
                    RebuildSearchResults();
                }
                else
                {
                    ShowApiError(result);
                }
            }
            catch (OperationCanceledException)
            {
            }
            catch (Exception exception)
            {
                SetFeedback(exception.Message);
            }
        }

        private void HandleSearchAction(string playerId, FriendRelationship relationship)
        {
            if (relationship == FriendRelationship.Incoming)
            {
                AcceptRequest(playerId);
            }
            else if (relationship == FriendRelationship.None)
            {
                SendRequest(playerId);
            }
        }

        private async void SendRequest(string playerId)
        {
            await RunAction(async token =>
            {
                ApiResult<SendFriendRequestResponse> result = await runtime.SendRequestAsync(playerId, token);
                if (!result.IsSuccess) ShowApiError(result);
            });
        }

        private async void AcceptRequest(string playerId)
        {
            await RunAction(async token =>
            {
                SetFeedback("Accepting friend request...");
                ApiResult<AcceptFriendRequestResponse> result = await runtime.AcceptRequestAsync(playerId, token);
                if (result.IsSuccess)
                {
                    SetFeedback("Friend request accepted.");
                }
                else
                {
                    ShowApiError(result);
                }
            });
        }

        private async void DeclineRequest(string playerId)
        {
            await RunAction(async token =>
            {
                SetFeedback("Declining friend request...");
                ApiResult<NoContent> result = await runtime.DeclineRequestAsync(playerId, token);
                if (result.IsSuccess)
                {
                    SetFeedback("Friend request declined.");
                }
                else
                {
                    ShowApiError(result);
                }
            });
        }

        private async void CancelRequest(string playerId)
        {
            await RunAction(async token =>
            {
                ApiResult<NoContent> result = await runtime.CancelRequestAsync(playerId, token);
                if (!result.IsSuccess) ShowApiError(result);
            });
        }

        private void RequestRemove(string playerId)
        {
            pendingRemovePlayerId = playerId;
            if (removeConfirmationRoot == null)
            {
                ConfirmRemove();
                return;
            }

            if (removeConfirmationText != null)
            {
                removeConfirmationText.text = "Remove this player from your friends list?";
            }
            removeConfirmationRoot.SetActive(true);
        }

        private async void ConfirmRemove()
        {
            string playerId = pendingRemovePlayerId;
            CancelRemove();
            if (string.IsNullOrWhiteSpace(playerId))
            {
                return;
            }

            await RunAction(async token =>
            {
                ApiResult<NoContent> result = await runtime.RemoveFriendAsync(playerId, token);
                if (!result.IsSuccess) ShowApiError(result);
            });
        }

        private void CancelRemove()
        {
            pendingRemovePlayerId = null;
            removeConfirmationRoot?.SetActive(false);
        }

        private async Task RunAction(Func<CancellationToken, Task> action)
        {
            if (runtime == null || lifetimeCancellation == null)
            {
                return;
            }

            SetFeedback(string.Empty);
            try
            {
                await action(lifetimeCancellation.Token);
            }
            catch (OperationCanceledException)
            {
            }
            catch (Exception exception)
            {
                SetFeedback(exception.Message);
            }
        }

        private void ShowApiError<T>(ApiResult<T> result)
        {
            string message;
            switch (result.Error?.code)
            {
                case ApiErrorCodes.RateLimited:
                    message = result.RetryAfterSeconds.HasValue
                        ? $"Too many requests. Try again in {result.RetryAfterSeconds.Value} seconds."
                        : "Too many requests. Please wait and try again.";
                    break;
                case ApiErrorCodes.AlreadyFriends:
                    message = "You are already friends with this player.";
                    break;
                case ApiErrorCodes.FriendRequestAlreadySent:
                    message = "Friend request already sent.";
                    break;
                case ApiErrorCodes.FriendLimitReached:
                    message = "The friend limit has been reached.";
                    break;
                case ApiErrorCodes.CannotFriendYourself:
                    message = "You cannot add yourself.";
                    break;
                case ApiErrorCodes.NetworkError:
                    message = "Cannot reach the server.";
                    break;
                default:
                    message = result.Error?.message ?? "Friend action failed.";
                    break;
            }
            SetFeedback(message);
        }

        private void HandleConnectionStateChanged(FriendsConnectionState state)
        {
            if (connectionStateText != null)
            {
                connectionStateText.text = ConnectionLabel(state);
            }
        }

        private void SetFeedback(string message)
        {
            if (feedbackText != null)
            {
                feedbackText.text = message ?? string.Empty;
            }
        }

        private void SetTabs(bool friends, bool requests, bool search)
        {
            friendsTabRoot.SetActive(friends);
            requestsTabRoot.SetActive(requests);
            searchTabRoot.SetActive(search);
        }

        private static void ClearChildren(Transform root)
        {
            if (root == null)
            {
                return;
            }

            for (int i = root.childCount - 1; i >= 0; i--)
            {
                GameObject child = root.GetChild(i).gameObject;
                // Destroy is deferred until the end of the frame. Exclude old rows
                // from layout immediately when a server update rebuilds the list.
                child.SetActive(false);
                Destroy(child);
            }
        }

        private static bool IsValidSearch(string query)
        {
            if (query.Length < 1 || query.Length > 16)
            {
                return false;
            }

            foreach (char character in query)
            {
                bool isAsciiLetter = (character >= 'a' && character <= 'z') ||
                                     (character >= 'A' && character <= 'Z');
                bool isDigit = character >= '0' && character <= '9';
                if (character != '_' && !isAsciiLetter && !isDigit)
                {
                    return false;
                }
            }
            return true;
        }

        private static string ConnectionLabel(FriendsConnectionState state)
        {
            switch (state)
            {
                case FriendsConnectionState.Connected: return "Live";
                case FriendsConnectionState.Synchronizing: return "Syncing...";
                case FriendsConnectionState.Connecting:
                case FriendsConnectionState.Authenticating: return "Connecting...";
                case FriendsConnectionState.Reconnecting: return "Reconnecting...";
                case FriendsConnectionState.Banned: return "Account banned";
                case FriendsConnectionState.TooManyConnections: return "Too many connections";
                case FriendsConnectionState.Error: return "Connection error";
                default: return "Offline";
            }
        }
    }
}
