# Integration guide

How the game client talks to the API. This guide explains the flows. Every request and response, with examples and the error codes of each route, is in the API reference:

- **Swagger page:** `/docs` on the staging server (username and password sent separately). "Try it out" sends real requests.
- **OpenAPI file:** [`openapi.json`](openapi.json) next to this guide. It opens in Postman (Import) or in the Swagger Editor without a server.

## Basics

- JSON over HTTPS. Send `Content-Type: application/json`.
- Protected routes need `Authorization: Bearer <accessToken>`.
- Every response has an `x-request-id` header. Include it when reporting a bug, it lets us find the request in the logs.

## Errors

All errors look like this:

```json
{ "code": "VALIDATION_ERROR", "message": "Invalid request", "details": {} }
```

Use `code` in the client logic. `message` is for debugging and can change.

| Status | Code                           | When                                                      |
| ------ | ------------------------------ | --------------------------------------------------------- |
| 400    | `VALIDATION_ERROR`             | Invalid body, `details.issues` lists the fields           |
| 400    | `INVALID_PASSWORD_RESET_CODE`  | Reset code wrong, expired, used or out of attempts        |
| 400    | `INVALID_AVATAR`               | Avatar id not in the list                                 |
| 401    | `INVALID_CREDENTIALS`          | Wrong email or password                                   |
| 401    | `AUTHENTICATION_REQUIRED`      | No Bearer token on a protected route                      |
| 401    | `INVALID_ACCESS_TOKEN`         | Bad access token                                          |
| 401    | `ACCESS_TOKEN_EXPIRED`         | Call `/auth/refresh` and retry                            |
| 401    | `INVALID_REFRESH_TOKEN`        | Refresh token unknown, expired, revoked or already used   |
| 401    | `INVALID_PROVIDER_TOKEN`       | Google, Facebook or Apple token rejected                  |
| 403    | `ACCOUNT_BANNED`               | Account is banned                                         |
| 403    | `FORBIDDEN`                    | The player's role can't do this (admin-only routes)       |
| 404    | `IDENTITY_NOT_FOUND`           | The account has no sign-in method from that provider      |
| 404    | `PLAYER_NOT_FOUND`             | No player with that id                                    |
| 409    | `EMAIL_ALREADY_IN_USE`         | Email already linked to an account                        |
| 409    | `DISPLAY_NAME_TAKEN`           | Display name already taken                                |
| 409    | `DISPLAY_NAME_CHANGE_TOO_SOON` | Renamed less than 30 days ago, see `details.nextChangeAt` |
| 409    | `IDENTITY_ALREADY_LINKED`      | That provider account belongs to another player           |
| 409    | `PROVIDER_ALREADY_LINKED`      | The account already has one from that provider            |
| 409    | `LAST_IDENTITY`                | The last sign-in method can't be removed                  |
| 429    | `RATE_LIMITED`                 | Too many requests, wait for `Retry-After` seconds         |
| 503    | `PROVIDER_NOT_CONFIGURED`      | That provider is not switched on yet on this server       |
| 503    | `PROVIDER_UNAVAILABLE`         | Could not reach the provider, retry in a moment           |

## Authentication

| Route                        | Auth   | Success | What it does                                             |
| ---------------------------- | ------ | ------- | -------------------------------------------------------- |
| `POST /auth/register`        | -      | 201     | Create an account                                        |
| `POST /auth/login`           | -      | 200     | Sign in with email and password                          |
| `POST /auth/refresh`         | -      | 200     | Get a new token pair                                     |
| `POST /auth/logout`          | -      | 204     | End the current session                                  |
| `POST /auth/logout-all`      | Bearer | 204     | End all sessions of the player                           |
| `POST /auth/password/forgot` | -      | 202     | Email a reset code (same answer if the email is unknown) |
| `POST /auth/password/reset`  | -      | 204     | Set a new password with the code from the email          |

Register body: `email`, `password` and optionally `displayName` and `deviceInfo`. Login body: `email`, `password`, optional `deviceInfo`.

`deviceInfo` is a free text like `"Android 14 / Pixel 8"` saved with the session. If you don't send it, the `User-Agent` is used.

Register and login return:

```json
{
  "user": { "id": "uuid", "displayName": "Player482913", "avatar": null, "role": "PLAYER" },
  "session": {
    "tokenType": "Bearer",
    "accessToken": "jwt",
    "accessTokenExpiresAt": "2026-01-01T00:15:00.000Z",
    "refreshToken": "opaque",
    "refreshTokenExpiresAt": "2026-01-31T00:00:00.000Z"
  }
}
```

`/auth/refresh` returns only `session`. `user.id` is the player id used everywhere else (game server included).

### Tokens

- The access token lasts 15 minutes. When a request fails with `ACCESS_TOKEN_EXPIRED`, call `/auth/refresh` once and repeat the request.
- **A refresh token can be used only once.** Always save the new pair returned by `/auth/refresh`. If an old refresh token is sent again, the server assumes it was stolen and ends the whole session.
- Because of that, never send two refresh requests at the same time. Queue them.
- The refresh token lasts 30 days and every refresh starts a new 30 days, so active players stay signed in.
- On `INVALID_REFRESH_TOKEN`, delete the saved tokens and show the login screen.
- Keep the tokens in secure storage (Keychain on iOS, Keystore on Android).

### Field rules

- **Email**: not case sensitive. An email already used by any account can't be registered again.
- **Password**: 8 to 128 characters. Very common passwords are rejected.
- **Display name**: 3 to 16 characters, only letters, numbers and `_`, unique (not case sensitive). If omitted, a name like `Player482913` is generated.

### Password reset

Everything happens inside the game, there is no web page.

1. `POST /auth/password/forgot` with `email`. The answer is always 202, so the game can't tell if the account exists. Go to the reset screen.
2. The player gets an email with a **6 digit code**. It expires in 30 minutes and works once.
3. `POST /auth/password/reset` with `email` (the same as step 1), `code` and `newPassword`. Spaces or a dash in the code are fine (`123 456`). All sessions of the player end, so go back to the login screen.

- A code allows 5 attempts. After that, or on `INVALID_PASSWORD_RESET_CODE` in general, offer "Resend code" (step 1 again).
- Asking for a new code kills the previous one.
- At most 5 codes per hour are sent to the same account. Extra requests still answer 202 but send nothing.

## Google, Facebook and Apple

The game gets a token from the provider (SDK or the provider's own sign-in screen) and sends it to the API. The API checks it with the provider and answers with its own `user` and `session`, so after that everything works like the email login.

| Route                 | Send in `token`                                              |
| --------------------- | ------------------------------------------------------------ |
| `POST /auth/google`   | The Google **ID token** (not the access token)               |
| `POST /auth/facebook` | The Facebook access token, or the Limited Login token on iOS |
| `POST /auth/apple`    | The `identityToken` from Sign in with Apple (iOS)            |

Body: `{ "token": "...", "deviceInfo": "optional" }`. All three answer 200 with the same body as the email login plus `isNewUser`:

```json
{ "user": { ... }, "session": { ... }, "isNewUser": true }
```

- The first sign-in creates the account with a name like `Player482913`. Use `isNewUser` to offer a name change.
- The next sign-ins with the same provider account return the same player.
- Apple gives the player's name to the app **only on the very first authorization**, and it is not inside the `identityToken`. On iOS, send it with that first sign-in as `"fullName": { "givenName": "...", "familyName": "..." }` (from `ASAuthorizationAppleIDCredential.fullName`). Later sign-ins don't need it. The API keeps the first name it gets and never replaces it. It is the real name of the player, kept with the Apple sign-in method, and it is not the display name.
- When the player chose "Hide My Email", Apple gives a relay address like `xyz@privaterelay.appleid.com`. It works for email, and the identity says `isPrivateEmail: true`.

### Which flow on each platform

|          | Android                         | iOS                       | PC                              |
| -------- | ------------------------------- | ------------------------- | ------------------------------- |
| Google   | Google Sign-In plugin           | Google Sign-In plugin     | Browser through the API (below) |
| Facebook | Facebook SDK                    | Facebook SDK              | Browser through the API (below) |
| Apple    | Browser through the API (below) | Native Sign in with Apple | Browser through the API (below) |

On Android, the Google plugin must use the **Web** client ID as "server client ID": that's the audience the API accepts.

On PC the three providers use the same browser flow, so the game needs no OAuth code of its own.

### Browser sign-in through the API (Google and Facebook on PC, Apple on Android and PC)

Where the game has no SDK, the sign-in happens in the browser. The API sits in the middle: the provider sends the player back to an HTTPS page of the API (Apple only accepts that, and the codes of Google and Facebook can only be traded with a secret that never goes inside the game), and the API hands the game a short code at the end. It works the same for all of them, only `{provider}` changes: `google`, `facebook` or `apple`.

1. Generate a **code verifier**: a random string of 43 to 128 characters (letters, digits, `-`, `.`, `_`, `~`). Keep it in memory. The **code challenge** is `base64url(sha256(codeVerifier))` without `=` padding (PKCE S256).
2. Pick the **return url**:
   - PC: start a small HTTP listener on `127.0.0.1` with a free port, for example `http://127.0.0.1:53682/callback`.
   - Android: an app link scheme like `ripptopia://auth/callback`. Tell us the scheme, the server only accepts the ones on its list.
3. Open in the system browser (PC) or a Custom Tab (Android):
   ```
   GET /auth/{provider}/web?returnUrl=<url encoded>&codeChallenge=<challenge>&state=<random>
   ```
4. The player signs in on the provider's page. The browser then lands on the return url:
   - `?code=...&state=...` on success. Check that `state` is the one you sent.
   - `?error=cancelled`, `?error={provider}_error` or `?error={provider}_unavailable` otherwise (for example `apple_error`).
5. Within **2 minutes**, send `POST /auth/{provider}/web/token` with `{ "code": "...", "codeVerifier": "..." }`. The answer and the errors are the same as `POST /auth/{provider}`. A code only works on the route of its own provider.

On PC, answer the browser from the listener with a short page like "You can close this window and go back to the game". The code is useless without the code verifier, so another app catching the return url can't sign in with it.

For Apple, the game doesn't need to send the name in this flow: Apple posts it to the API on the first authorization, and the API keeps it.

### Same email, different account

Accounts are never merged by email. If the email of the Google, Facebook or Apple account already belongs to another player, the answer is `409 EMAIL_ALREADY_IN_USE`. Show something like "This email already has an account. Sign in with it and link Google in the settings", then use the linking routes below.

### Linking sign-in methods

All need `Authorization: Bearer <accessToken>`. `{provider}` is `google`, `facebook` or `apple` (and `email` for removing).

| Route                                | Success | What it does                                 |
| ------------------------------------ | ------- | -------------------------------------------- |
| `GET /auth/identities`               | 200     | List the sign-in methods of the player       |
| `POST /auth/identities/{provider}`   | 200     | Link a provider, body `{ "token": "..." }`   |
| `DELETE /auth/identities/{provider}` | 204     | Remove a sign-in method (never the last one) |

Each identity looks like this:

```json
{
  "provider": "APPLE",
  "email": "xyz@privaterelay.appleid.com",
  "isPrivateEmail": true,
  "givenName": "Ana",
  "familyName": "Souza",
  "linkedAt": "2026-01-01T00:00:00.000Z",
  "lastUsedAt": null
}
```

`givenName` and `familyName` are only filled for Apple. When linking Apple on iOS, send `fullName` in the body too, like on the sign-in.

Linking the same provider account twice is fine (same answer). One account can have only one identity per provider.

### Testing before the real keys exist

Until the Google client ids, the Facebook app and the Apple bundle id are set on the server, staging accepts fake tokens for those providers:

- `mock:<id>`, for example `mock:tester1`
- `mock:<id>:<email>`, for example `mock:tester1:tester1@example.com`

The same `<id>` always returns the same player, so this is enough to test new accounts, returning players, the email conflict and linking. Fake tokens stop working for a provider as soon as its real settings are in place, and the production server won't accept them.

The browser sign-in works the same way: until the provider settings exist, `GET /auth/{provider}/web` skips the provider's page and goes straight to the return url with a code. Add `mockUser=<id>` (and optionally `mockEmail=<email>`, `mockGivenName` and `mockFamilyName`) to choose the player and, for Apple, the name it would send. A `mockEmail` ending in `@privaterelay.appleid.com` behaves like a hidden email. The rest of the flow (state check, `POST /auth/{provider}/web/token` with the verifier) is the real one.

## Profile

All need `Authorization: Bearer <accessToken>`.

| Route               | Success | What it does                              |
| ------------------- | ------- | ----------------------------------------- |
| `GET /profile`      | 200     | Profile of the signed-in player           |
| `PATCH /profile`    | 200     | Change the display name and/or the avatar |
| `GET /players/{id}` | 200     | Public profile of another player          |

`GET /profile` and `PATCH /profile` return:

```json
{
  "id": "uuid",
  "displayName": "Player482913",
  "avatar": "avatar_03",
  "role": "PLAYER",
  "createdAt": "2026-01-01T00:00:00.000Z",
  "nextDisplayNameChangeAt": null
}
```

`PATCH /profile` body: `displayName`, `avatar` or both. Only what you send changes.

- **Display name**: same rules as at sign-up. The first change is always allowed, then once every 30 days. `nextDisplayNameChangeAt` is `null` when the player can rename now, otherwise the date when it becomes possible (show it in the settings screen). Sending the current name again is not a change.
- **Avatar**: one id from the avatar list, or `null` to remove it. The list is still a placeholder (`avatar_01` to `avatar_08`) until the game sends the real one.

`GET /players/{id}` returns only `id`, `displayName` and `avatar`.

## Friends

All need `Authorization: Bearer <accessToken>`.

| Route                                       | Success | What it does                                 |
| ------------------------------------------- | ------- | -------------------------------------------- |
| `GET /players/search?q=rx9`                 | 200     | Find players by the start of the name        |
| `GET /friends`                              | 200     | The friends of the player                    |
| `GET /friends/requests`                     | 200     | Pending requests: `incoming` and `outgoing`  |
| `POST /friends/requests`                    | 200     | Send a request, body `{ "playerId": "..." }` |
| `POST /friends/requests/{playerId}/accept`  | 200     | Accept a request you received                |
| `POST /friends/requests/{playerId}/decline` | 204     | Decline a request you received               |
| `DELETE /friends/requests/{playerId}`       | 204     | Cancel a request you sent                    |
| `DELETE /friends/{playerId}`                | 204     | Remove a friend (for both players)           |

- **Search**: the start of the display name, not case sensitive, letters, digits and `_` only. Up to 20 players. The player searching, banned and deleted players are left out.
- **Sending**: if the other player had already sent you a request, you become friends right away and the answer has `"status": "accepted"` (otherwise `"requested"`).
- **Limit**: 200 friends per player (`FRIEND_LIMIT_REACHED`).
- Declining doesn't tell the other player.

A friend looks like this:

```json
{
  "id": "uuid",
  "displayName": "Rx9_Runner",
  "avatar": "avatar_03",
  "since": "2026-01-01T00:00:00.000Z",
  "status": "online"
}
```

`status` is `online`, `in_match` or `offline`, as it is right now. `in_match` only shows up once matches exist.

Errors: `CANNOT_FRIEND_YOURSELF` (400), `PLAYER_NOT_FOUND`, `FRIEND_REQUEST_NOT_FOUND`, `NOT_FRIENDS` (404), `ALREADY_FRIENDS`, `FRIEND_REQUEST_ALREADY_SENT`, `FRIEND_LIMIT_REACHED` (409), `RATE_LIMITED` (429, at most 30 searches or requests per minute).

### Live updates (WebSocket)

While the game is connected to `/ws`, friend requests and friends' status changes arrive as they happen. How to connect and every message: [WebSocket protocol](websocket-protocol.md).

## Lobby

`GET /lobby` (Bearer) returns how many players are online and the public rooms that are waiting and have a free seat (newest first, at most 20):

```json
{
  "onlinePlayers": 42,
  "rooms": [
    {
      "id": "uuid",
      "code": "K7MX2Q",
      "mode": "1v1",
      "mapId": "map_arena",
      "players": 1,
      "maxPlayers": 2,
      "host": { "id": "uuid", "displayName": "Rx9_Runner", "avatar": null }
    }
  ]
}
```

Join a room by sending its `code` in the WebSocket `room.join` message. Refresh the list every few seconds while the lobby screen is open. Rooms themselves (create, join, start, selection) run on the WebSocket: see [WebSocket protocol](websocket-protocol.md#rooms).

## Inventory and serum kits

All need `Authorization: Bearer <accessToken>`.

| Route             | Success | What it does                                               |
| ----------------- | ------- | ---------------------------------------------------------- |
| `GET /catalog`    | 200     | Characters and serums the game can use                     |
| `GET /inventory`  | 200     | The player's items. Load it after sign-in                  |
| `GET /kits`       | 200     | Kit 1, Kit 2 and the Last Loadout (selection screen boxes) |
| `PUT /kits/{kit}` | 200     | Save kit `1` or `2`, body `{ "serumIds": [...] }` (0 to 3) |

- **IDs:** characters `char_rx9`, `char_xandros`; serums `serum_pink`, `serum_blue`, `serum_red`, `serum_green`, `serum_purple`. Use these ids everywhere (selection, rooms, kits), never Unity's enum numbers.
- **Starter items:** every player has the starter serums. For now that is all 5, so any kit is possible. They show up the first time the inventory is read.
- **Kits:** each account has Kit 1 and Kit 2, for any character. A kit holds 0 to 3 serums the player owns; a serum may repeat (`["serum_blue", "serum_blue", "serum_blue"]` is fine). Saving again replaces it, and `[]` clears it. A kit never saved comes back empty.
- **Last Loadout:** the character and serums the player took into their last match, whatever the character. `null` before the first match.
- Tapping a box only fills the selection screen: send `room.select` with its serums as usual.

An inventory item:

```json
{
  "type": "serum",
  "id": "serum_pink",
  "quantity": 1,
  "source": "starter",
  "acquiredAt": "2026-12-07T12:00:00.000Z"
}
```

`GET /kits`:

```json
{
  "kits": [
    { "kit": 1, "serumIds": ["serum_red", "serum_red", "serum_blue"] },
    { "kit": 2, "serumIds": [] }
  ],
  "lastLoadout": {
    "characterId": "char_xandros",
    "serumIds": ["serum_pink"],
    "matchId": "uuid",
    "playedAt": "2026-12-10T18:00:00.000Z"
  }
}
```

Errors: `UNKNOWN_SERUM`, `VALIDATION_ERROR` (kit not 1 or 2, more than 3 serums) (400), `SERUM_NOT_OWNED` (403, `details.serumIds` lists them).
