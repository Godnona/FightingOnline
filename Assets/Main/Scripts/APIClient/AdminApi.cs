using System;
using System.Threading;
using System.Threading.Tasks;
using Ripp.ApiClient.Authentication;
using Ripp.ApiClient.Core;
using ApiHttpClient = Ripp.ApiClient.Core.ApiClient;

namespace Ripp.ApiClient.Admin
{
    public enum PlayerRole
    {
        Player,
        Admin
    }

    [Serializable]
    internal sealed class SetUserRoleRequest
    {
        public string role;
    }

    public sealed class AdminApi
    {
        private readonly ApiHttpClient client;

        public AdminApi(ApiHttpClient client)
        {
            this.client = client ?? throw new ArgumentNullException(nameof(client));
        }

        public Task<ApiResult<PlayerSummary>> SetUserRoleAsync(
            string userId,
            PlayerRole role,
            CancellationToken cancellationToken = default)
        {
            if (string.IsNullOrWhiteSpace(userId))
            {
                throw new ArgumentException("User id is required.", nameof(userId));
            }

            string route = "/admin/users/" + Uri.EscapeDataString(userId.Trim()) + "/role";
            return client.SendAsync<PlayerSummary>(
                "PATCH",
                route,
                new SetUserRoleRequest { role = RoleValue(role) },
                requiresAuthentication: true,
                cancellationToken: cancellationToken);
        }

        private static string RoleValue(PlayerRole role)
        {
            switch (role)
            {
                case PlayerRole.Player:
                    return "PLAYER";
                case PlayerRole.Admin:
                    return "ADMIN";
                default:
                    throw new ArgumentOutOfRangeException(nameof(role), role, "Unknown player role.");
            }
        }
    }
}
