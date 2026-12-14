using System;

namespace Ripp.ApiClient.Social
{
    [Serializable]
    public sealed class SocialPlayer
    {
        public string id;
        public string displayName;
        public string avatar;
    }

    [Serializable]
    public sealed class FriendData
    {
        public string id;
        public string displayName;
        public string avatar;
        public string since;
        public string status;
    }

    [Serializable]
    public sealed class FriendRequestData
    {
        public SocialPlayer player;
        public string sentAt;
    }

    [Serializable]
    public sealed class SearchPlayersResponse
    {
        public SocialPlayer[] players;
    }

    [Serializable]
    public sealed class FriendsResponse
    {
        public FriendData[] friends;
    }

    [Serializable]
    public sealed class FriendRequestsResponse
    {
        public FriendRequestData[] incoming;
        public FriendRequestData[] outgoing;
    }

    [Serializable]
    public sealed class SendFriendRequestResponse
    {
        public string status;
        public SocialPlayer player;

        public bool WasAccepted => string.Equals(status, "accepted", StringComparison.Ordinal);
    }

    [Serializable]
    public sealed class AcceptFriendRequestResponse
    {
        public FriendData friend;
    }

    [Serializable]
    internal sealed class SendFriendRequestBody
    {
        public string playerId;
    }

    [Serializable]
    internal sealed class EmptyJsonBody
    {
    }
}
