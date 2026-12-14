using System;
using Ripp.ApiClient.Core;
using Ripp.ApiClient.Social;
using UnityEngine;

namespace Ripp.Social
{
    [Serializable]
    public sealed class PresenceData
    {
        public string playerId;
        public string status;
    }

    [Serializable]
    internal sealed class RealtimeEnvelope
    {
        public string type;
        public string id;
    }

    [Serializable]
    internal sealed class AuthPayload
    {
        public string accessToken;
    }

    [Serializable]
    internal sealed class AuthMessage
    {
        public string type = "auth";
        public string id;
        public AuthPayload payload;
    }

    [Serializable]
    internal sealed class PingMessage
    {
        public string type = "ping";
        public string id;
    }

    [Serializable]
    internal sealed class AuthOkPayload
    {
        public string userId;
        public int heartbeatIntervalSeconds;
    }

    [Serializable]
    internal sealed class AuthOkMessage
    {
        public string type;
        public string id;
        public AuthOkPayload payload;
    }

    [Serializable]
    internal sealed class PresenceSnapshotPayload
    {
        public PresenceData[] friends;
    }

    [Serializable]
    internal sealed class PresenceSnapshotMessage
    {
        public string type;
        public PresenceSnapshotPayload payload;
    }

    [Serializable]
    internal sealed class PresenceUpdateMessage
    {
        public string type;
        public PresenceData payload;
    }

    [Serializable]
    internal sealed class FriendRequestReceivedPayload
    {
        public SocialPlayer player;
        public string sentAt;
    }

    [Serializable]
    internal sealed class FriendRequestReceivedMessage
    {
        public string type;
        public FriendRequestReceivedPayload payload;
    }

    [Serializable]
    internal sealed class FriendAcceptedPayload
    {
        public FriendData friend;
    }

    [Serializable]
    internal sealed class FriendAcceptedMessage
    {
        public string type;
        public FriendAcceptedPayload payload;
    }

    [Serializable]
    internal sealed class PlayerIdPayload
    {
        public string playerId;
    }

    [Serializable]
    internal sealed class PlayerIdMessage
    {
        public string type;
        public PlayerIdPayload payload;
    }

    [Serializable]
    internal sealed class RealtimeErrorPayload
    {
        public string code;
        public string message;
        public ApiErrorDetails details;
    }

    [Serializable]
    internal sealed class RealtimeErrorMessage
    {
        public string type;
        public string id;
        public RealtimeErrorPayload payload;
    }

    internal static class RealtimeJson
    {
        public static string Auth(string accessToken, string id)
        {
            return JsonUtility.ToJson(new AuthMessage
            {
                id = id,
                payload = new AuthPayload { accessToken = accessToken }
            });
        }

        public static string Ping(string id)
        {
            return JsonUtility.ToJson(new PingMessage { id = id });
        }

        public static RealtimeEnvelope ReadEnvelope(string json)
        {
            return string.IsNullOrWhiteSpace(json) ? null : JsonUtility.FromJson<RealtimeEnvelope>(json);
        }
    }
}
