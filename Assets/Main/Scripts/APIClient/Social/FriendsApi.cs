using System;
using System.Threading;
using System.Threading.Tasks;
using Ripp.ApiClient.Core;
using UnityEngine.Networking;
using ApiHttpClient = Ripp.ApiClient.Core.ApiClient;

namespace Ripp.ApiClient.Social
{
    public sealed class FriendsApi
    {
        private readonly ApiHttpClient client;

        public FriendsApi(ApiHttpClient client)
        {
            this.client = client ?? throw new ArgumentNullException(nameof(client));
        }

        public Task<ApiResult<SearchPlayersResponse>> SearchPlayersAsync(
            string query,
            CancellationToken cancellationToken = default)
        {
            string normalized = string.IsNullOrWhiteSpace(query) ? string.Empty : query.Trim();
            return client.SendAsync<SearchPlayersResponse>(
                UnityWebRequest.kHttpVerbGET,
                "/players/search?q=" + Uri.EscapeDataString(normalized),
                requiresAuthentication: true,
                cancellationToken: cancellationToken);
        }

        public Task<ApiResult<FriendsResponse>> GetFriendsAsync(
            CancellationToken cancellationToken = default)
        {
            return client.SendAsync<FriendsResponse>(
                UnityWebRequest.kHttpVerbGET,
                "/friends",
                requiresAuthentication: true,
                cancellationToken: cancellationToken);
        }

        public Task<ApiResult<FriendRequestsResponse>> GetRequestsAsync(
            CancellationToken cancellationToken = default)
        {
            return client.SendAsync<FriendRequestsResponse>(
                UnityWebRequest.kHttpVerbGET,
                "/friends/requests",
                requiresAuthentication: true,
                cancellationToken: cancellationToken);
        }

        public Task<ApiResult<SendFriendRequestResponse>> SendRequestAsync(
            string playerId,
            CancellationToken cancellationToken = default)
        {
            return client.SendAsync<SendFriendRequestResponse>(
                UnityWebRequest.kHttpVerbPOST,
                "/friends/requests",
                new SendFriendRequestBody { playerId = RequirePlayerId(playerId) },
                requiresAuthentication: true,
                cancellationToken: cancellationToken);
        }

        public Task<ApiResult<AcceptFriendRequestResponse>> AcceptRequestAsync(
            string playerId,
            CancellationToken cancellationToken = default)
        {
            return client.SendAsync<AcceptFriendRequestResponse>(
                UnityWebRequest.kHttpVerbPOST,
                $"/friends/requests/{RequirePlayerId(playerId)}/accept",
                new EmptyJsonBody(),
                requiresAuthentication: true,
                cancellationToken: cancellationToken);
        }

        public Task<ApiResult<NoContent>> DeclineRequestAsync(
            string playerId,
            CancellationToken cancellationToken = default)
        {
            return client.SendAsync<NoContent>(
                UnityWebRequest.kHttpVerbPOST,
                $"/friends/requests/{RequirePlayerId(playerId)}/decline",
                new EmptyJsonBody(),
                requiresAuthentication: true,
                cancellationToken: cancellationToken);
        }

        public Task<ApiResult<NoContent>> CancelRequestAsync(
            string playerId,
            CancellationToken cancellationToken = default)
        {
            return client.SendAsync<NoContent>(
                UnityWebRequest.kHttpVerbDELETE,
                $"/friends/requests/{RequirePlayerId(playerId)}",
                requiresAuthentication: true,
                cancellationToken: cancellationToken);
        }

        public Task<ApiResult<NoContent>> RemoveFriendAsync(
            string playerId,
            CancellationToken cancellationToken = default)
        {
            return client.SendAsync<NoContent>(
                UnityWebRequest.kHttpVerbDELETE,
                $"/friends/{RequirePlayerId(playerId)}",
                requiresAuthentication: true,
                cancellationToken: cancellationToken);
        }

        private static string RequirePlayerId(string playerId)
        {
            if (string.IsNullOrWhiteSpace(playerId))
            {
                throw new ArgumentException("Player id is required.", nameof(playerId));
            }

            return Uri.EscapeDataString(playerId.Trim());
        }
    }
}
