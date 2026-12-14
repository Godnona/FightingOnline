using System;
using System.Collections.Generic;
using System.Linq;
using Ripp.ApiClient.Social;

namespace Ripp.Social
{
    public enum FriendRelationship
    {
        None,
        Friend,
        Incoming,
        Outgoing
    }

    public sealed class FriendsStore
    {
        private readonly Dictionary<string, FriendData> friends =
            new Dictionary<string, FriendData>(StringComparer.Ordinal);
        private readonly Dictionary<string, FriendRequestData> incoming =
            new Dictionary<string, FriendRequestData>(StringComparer.Ordinal);
        private readonly Dictionary<string, FriendRequestData> outgoing =
            new Dictionary<string, FriendRequestData>(StringComparer.Ordinal);
        private readonly Dictionary<string, string> presence =
            new Dictionary<string, string>(StringComparer.Ordinal);

        public event Action Changed;

        public IReadOnlyList<FriendData> Friends => friends.Values
            .OrderBy(friend => PresenceOrder(GetPresence(friend.id)))
            .ThenBy(friend => friend.displayName, StringComparer.OrdinalIgnoreCase)
            .ToArray();

        public IReadOnlyList<FriendRequestData> Incoming => incoming.Values
            .OrderByDescending(request => request.sentAt, StringComparer.Ordinal)
            .ToArray();

        public IReadOnlyList<FriendRequestData> Outgoing => outgoing.Values
            .OrderByDescending(request => request.sentAt, StringComparer.Ordinal)
            .ToArray();

        public int IncomingCount => incoming.Count;

        public void ReplaceServerState(
            FriendData[] friendItems,
            FriendRequestData[] incomingItems,
            FriendRequestData[] outgoingItems)
        {
            friends.Clear();
            incoming.Clear();
            outgoing.Clear();

            foreach (FriendData friend in friendItems ?? Array.Empty<FriendData>())
            {
                if (friend == null || string.IsNullOrWhiteSpace(friend.id))
                {
                    continue;
                }

                friends[friend.id] = friend;
                if (!string.IsNullOrWhiteSpace(friend.status))
                {
                    presence[friend.id] = friend.status;
                }
            }

            AddRequests(incoming, incomingItems);
            AddRequests(outgoing, outgoingItems);
            RemovePresenceForNonFriends();
            Changed?.Invoke();
        }

        public void ReplacePresence(PresenceData[] statuses)
        {
            presence.Clear();
            foreach (PresenceData item in statuses ?? Array.Empty<PresenceData>())
            {
                if (item != null && !string.IsNullOrWhiteSpace(item.playerId))
                {
                    presence[item.playerId] = NormalizeStatus(item.status);
                }
            }

            Changed?.Invoke();
        }

        public void ApplyPresence(string playerId, string status)
        {
            if (string.IsNullOrWhiteSpace(playerId))
            {
                return;
            }

            presence[playerId] = NormalizeStatus(status);
            Changed?.Invoke();
        }

        public void ApplyRequestReceived(FriendRequestData request)
        {
            if (!TryGetPlayerId(request, out string playerId))
            {
                return;
            }

            incoming[playerId] = request;
            outgoing.Remove(playerId);
            Changed?.Invoke();
        }

        public void ApplyRequestSent(SocialPlayer player)
        {
            if (player == null || string.IsNullOrWhiteSpace(player.id))
            {
                return;
            }

            outgoing[player.id] = new FriendRequestData
            {
                player = player,
                sentAt = DateTime.UtcNow.ToString("O")
            };
            incoming.Remove(player.id);
            Changed?.Invoke();
        }

        public void ApplyRequestAccepted(FriendData friend)
        {
            if (friend == null || string.IsNullOrWhiteSpace(friend.id))
            {
                return;
            }

            friends[friend.id] = friend;
            incoming.Remove(friend.id);
            outgoing.Remove(friend.id);
            presence[friend.id] = NormalizeStatus(friend.status);
            Changed?.Invoke();
        }

        public void RemoveIncoming(string playerId)
        {
            if (incoming.Remove(playerId))
            {
                Changed?.Invoke();
            }
        }

        public void RemoveOutgoing(string playerId)
        {
            if (outgoing.Remove(playerId))
            {
                Changed?.Invoke();
            }
        }

        public void RemoveFriend(string playerId)
        {
            bool changed = friends.Remove(playerId);
            changed |= presence.Remove(playerId);
            if (changed)
            {
                Changed?.Invoke();
            }
        }

        public string GetPresence(string playerId)
        {
            return !string.IsNullOrWhiteSpace(playerId) && presence.TryGetValue(playerId, out string status)
                ? status
                : "offline";
        }

        public FriendRelationship RelationshipWith(string playerId)
        {
            if (string.IsNullOrWhiteSpace(playerId)) return FriendRelationship.None;
            if (friends.ContainsKey(playerId)) return FriendRelationship.Friend;
            if (incoming.ContainsKey(playerId)) return FriendRelationship.Incoming;
            if (outgoing.ContainsKey(playerId)) return FriendRelationship.Outgoing;
            return FriendRelationship.None;
        }

        public void Reset()
        {
            friends.Clear();
            incoming.Clear();
            outgoing.Clear();
            presence.Clear();
            Changed?.Invoke();
        }

        private static void AddRequests(
            IDictionary<string, FriendRequestData> destination,
            FriendRequestData[] requests)
        {
            foreach (FriendRequestData request in requests ?? Array.Empty<FriendRequestData>())
            {
                if (TryGetPlayerId(request, out string playerId))
                {
                    destination[playerId] = request;
                }
            }
        }

        private static bool TryGetPlayerId(FriendRequestData request, out string playerId)
        {
            playerId = request?.player?.id;
            return !string.IsNullOrWhiteSpace(playerId);
        }

        private void RemovePresenceForNonFriends()
        {
            foreach (string playerId in presence.Keys.Where(id => !friends.ContainsKey(id)).ToArray())
            {
                presence.Remove(playerId);
            }
        }

        private static string NormalizeStatus(string status)
        {
            switch (status)
            {
                case "online":
                case "in_match":
                case "offline":
                    return status;
                default:
                    return "offline";
            }
        }

        private static int PresenceOrder(string status)
        {
            switch (status)
            {
                case "online": return 0;
                case "in_match": return 1;
                default: return 2;
            }
        }
    }
}
