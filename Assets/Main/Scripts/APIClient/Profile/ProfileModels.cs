using System;

namespace Ripp.ApiClient.Profile
{
    public static class PlaceholderAvatarIds
    {
        public const string Avatar01 = "avatar_01";
        public const string Avatar02 = "avatar_02";
        public const string Avatar03 = "avatar_03";
        public const string Avatar04 = "avatar_04";
        public const string Avatar05 = "avatar_05";
        public const string Avatar06 = "avatar_06";
        public const string Avatar07 = "avatar_07";
        public const string Avatar08 = "avatar_08";

        public static readonly string[] All =
        {
            Avatar01,
            Avatar02,
            Avatar03,
            Avatar04,
            Avatar05,
            Avatar06,
            Avatar07,
            Avatar08
        };
    }

    [Serializable]
    public sealed class PlayerProfile
    {
        public string id;
        public string displayName;
        public string avatar;
        public string role;
        public string createdAt;
        public string nextDisplayNameChangeAt;
    }

    [Serializable]
    public sealed class PublicPlayerProfile
    {
        public string id;
        public string displayName;
        public string avatar;
    }

    [Serializable]
    internal sealed class DisplayNameUpdateRequest
    {
        public string displayName;
    }

    [Serializable]
    internal sealed class AvatarUpdateRequest
    {
        public string avatar;
    }

    [Serializable]
    internal sealed class ProfileUpdateRequest
    {
        public string displayName;
        public string avatar;
    }
}
