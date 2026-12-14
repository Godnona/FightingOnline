# Ripp API client

This folder contains the Unity-side API foundation described by the current integration guide.

## Implemented

- Environment-specific base URL and production HTTPS validation.
- JSON requests through `UnityWebRequest`.
- Automatic `Content-Type`, `Accept`, and Bearer headers.
- Typed success/error results, `Retry-After`, and `x-request-id` capture.
- Email registration/login and password recovery.
- Google, Facebook, and Apple provider-token endpoints (provider SDK integration is outside this layer).
- Automatic single-flight `/auth/refresh` with rotated-token protection.
- Current-session logout and logout-all.
- Identity list/link/removal for email, Google, Facebook, and Apple.
- Current/public profile and profile updates.
- Friends REST API: search, list, requests, accept, decline, cancel, and remove.
- Persistent Friends WebSocket runtime with presence, reconnect, and REST reconciliation.
- Liveness and database-readiness endpoints.
- Admin role updates through `PATCH /admin/users/{userId}/role`.
- Placeholder avatar identifiers `avatar_01` through `avatar_08`.
- Persistent session storage backed by Android Keystore and iOS Keychain.
- Automatic saved-session restoration from the login scene.
- Structured validation and display-name cooldown error details.

## Not yet implemented in this Unity client

- Native Apple SDK UI. `LoginWithAppleAsync` accepts an Apple identity token or staging `mock:*` token.
- Inventory, matchmaking, and matches APIs.

Refresh is configured automatically and is single-flight: a refresh token is single-use and a duplicate
request can invalidate the session.

`FriendsRuntime` is added automatically to the persistent `ApiBootstrap` object. It keeps one WebSocket
open for the signed-in player even when the Friend Panel is closed. UI setup is documented in
`UI/Friends/FRIENDS_UI_SETUP_VI.md`.

`GET /health/ready` intentionally treats both `200` and `503` as typed readiness responses. Check
`ReadinessResponse.IsReady` (and the HTTP status) to distinguish an available database from an outage.

## Setup

1. Create an `ApiClientSettings` asset using **Create > Ripp > API Client Settings**.
2. Add the Local, Staging, and Production URLs supplied by backend.
3. Add `ApiBootstrap` to one GameObject in the startup scene and assign the settings asset.
4. Subscribe to `ApiBootstrap.SessionInvalidated` and return the player to the login screen.
5. Keep **Persist Login Session** enabled on `ApiBootstrap`. Disable it only for development sessions
   that must disappear when Play Mode or the app process ends.

`SecureTokenStorage` uses Android Keystore or iOS Keychain. Editor and unsupported platforms
deliberately use memory-only storage instead of writing raw tokens to `PlayerPrefs` or disk.

Example:

```csharp
ApiResult<AuthResponse> result =
    await ApiBootstrap.Api.Auth.LoginAsync(email, password, deviceInfo);

if (!result.IsSuccess)
{
    Debug.LogError($"API error {result.Error?.code}; request id: {result.RequestId}");
}
```

The default `UnityJsonSerializer` intentionally supports only ordinary object DTOs. If future contracts require top-level arrays or dynamic `details`, replace `IJsonSerializer` with a Newtonsoft-backed implementation.
