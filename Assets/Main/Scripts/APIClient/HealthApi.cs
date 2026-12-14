using System;
using System.Threading;
using System.Threading.Tasks;
using Ripp.ApiClient.Core;
using UnityEngine.Networking;
using ApiHttpClient = Ripp.ApiClient.Core.ApiClient;

namespace Ripp.ApiClient.Health
{
    [Serializable]
    public sealed class LivenessResponse
    {
        public string status;
        public double uptime;
        public string timestamp;
    }

    [Serializable]
    public sealed class ReadinessChecks
    {
        public string database;
    }

    [Serializable]
    public sealed class ReadinessResponse
    {
        public string status;
        public ReadinessChecks checks;

        public bool IsReady => string.Equals(status, "ok", StringComparison.Ordinal) &&
                               checks != null &&
                               string.Equals(checks.database, "up", StringComparison.Ordinal);
    }

    public sealed class HealthApi
    {
        private readonly ApiHttpClient client;

        public HealthApi(ApiHttpClient client)
        {
            this.client = client ?? throw new ArgumentNullException(nameof(client));
        }

        public Task<ApiResult<LivenessResponse>> GetLivenessAsync(
            CancellationToken cancellationToken = default)
        {
            return client.SendAsync<LivenessResponse>(
                UnityWebRequest.kHttpVerbGET,
                "/health",
                cancellationToken: cancellationToken);
        }

        public Task<ApiResult<ReadinessResponse>> GetReadinessAsync(
            CancellationToken cancellationToken = default)
        {
            // The backend intentionally returns the readiness body with 503 when the database is down.
            return client.SendAsync<ReadinessResponse>(
                UnityWebRequest.kHttpVerbGET,
                "/health/ready",
                cancellationToken: cancellationToken,
                additionalSuccessStatusCodes: new long[] { 503 });
        }
    }
}
