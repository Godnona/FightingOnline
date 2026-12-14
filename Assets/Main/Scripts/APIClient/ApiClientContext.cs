using System;
using System.Threading;
using System.Threading.Tasks;
using Ripp.ApiClient.Admin;
using Ripp.ApiClient.Authentication;
using Ripp.ApiClient.Configuration;
using Ripp.ApiClient.Core;
using Ripp.ApiClient.Health;
using Ripp.ApiClient.Profile;
using Ripp.ApiClient.Social;
using ApiHttpClient = Ripp.ApiClient.Core.ApiClient;

namespace Ripp.ApiClient
{
    /// Composition root for game code. Create one instance and keep it across scenes.
    public sealed class ApiClientContext : IDisposable
    {
        private RefreshCoordinator refreshCoordinator;

        public ApiClientSettings Settings { get; }
        public ITokenStorage TokenStorage { get; }
        public ApiHttpClient Client { get; }
        public AuthApi Auth { get; }
        public ProfileApi Profile { get; }
        public HealthApi Health { get; }
        public AdminApi Admin { get; }
        public FriendsApi Friends { get; }

        public event Action SessionInvalidated;

        public ApiClientContext(
            ApiClientSettings settings,
            ITokenStorage tokenStorage = null,
            IApiTransport transport = null,
            IJsonSerializer jsonSerializer = null)
        {
            Settings = settings ?? throw new ArgumentNullException(nameof(settings));
            TokenStorage = tokenStorage ?? new InMemoryTokenStorage();
            Client = new ApiHttpClient(Settings, TokenStorage, transport, jsonSerializer);
            Auth = new AuthApi(Client, TokenStorage);
            Profile = new ProfileApi(Client);
            Health = new HealthApi(Client);
            Admin = new AdminApi(Client);
            Friends = new FriendsApi(Client);
            ConfigureRefresh(Auth);
        }

        /// <summary>
        /// Refreshes through the same single-flight coordinator used by authenticated REST calls.
        /// Realtime clients must use this path so a rotated refresh token is never submitted twice.
        /// </summary>
        public Task<RefreshOutcome> RefreshSessionAsync(
            string failedAccessToken,
            CancellationToken cancellationToken = default)
        {
            return refreshCoordinator.RefreshIfNeededAsync(failedAccessToken, cancellationToken);
        }

        /// <summary>Replaces the default backend refresh implementation, primarily for tests.</summary>
        public void ConfigureRefresh(IRefreshTokenService refreshTokenService)
        {
            if (refreshTokenService == null)
            {
                throw new ArgumentNullException(nameof(refreshTokenService));
            }

            if (refreshCoordinator != null)
            {
                refreshCoordinator.SessionInvalidated -= OnSessionInvalidated;
                refreshCoordinator.Dispose();
            }

            refreshCoordinator = new RefreshCoordinator(TokenStorage, refreshTokenService);
            refreshCoordinator.SessionInvalidated += OnSessionInvalidated;
            Client.ConfigureRefreshCoordinator(refreshCoordinator);
        }

        public void Dispose()
        {
            Client.ConfigureRefreshCoordinator(null);
            if (refreshCoordinator != null)
            {
                refreshCoordinator.SessionInvalidated -= OnSessionInvalidated;
                refreshCoordinator.Dispose();
                refreshCoordinator = null;
            }
        }

        private void OnSessionInvalidated()
        {
            SessionInvalidated?.Invoke();
        }
    }
}
