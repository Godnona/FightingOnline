# Match contract

How a match goes from "players found" to "result saved", and what the backend, the game and Photon send each other. Reviewed with the Unity dev on 01/12/2026. The backend builds it in weeks 6 to 8.

## Flow

1. Two players are matched (matchmaking, invite or private room). The backend creates the match and sends each player `match.ready` on the WebSocket, with a **MatchTicket**.
2. Each game connects to Photon with that ticket. Photon calls the backend (**Custom Authentication**). The backend checks the ticket and answers with the player's id, character and serums.
3. Both games join the Photon room named after the `matchId` (`JoinOrCreateRoom`, 2 players, not visible).
4. When both players have passed Custom Authentication, the match is `in_progress`.
5. At the end, the **designated client** sends the **MatchResult** to the backend. Later the trusted server (Quantum plugin) sends it instead.

## Match states

| State         | Meaning                                                                                            |
| ------------- | -------------------------------------------------------------------------------------------------- |
| `pending`     | Created, waiting for both players to pass Custom Authentication                                    |
| `in_progress` | Both players authenticated with Photon                                                             |
| `finished`    | Ended with a result                                                                                |
| `cancelled`   | Never started: a player didn't connect within **60 s**, or the match was cancelled before starting |
| `abandoned`   | Started, but ended without a normal result: a player left, or no result came within the time limit |

`finished`, `cancelled` and `abandoned` are final. A match lasts **30 minutes** at most. One that is `in_progress` with no result after **40 minutes** (30 plus 10 of margin for loading and the result) becomes `abandoned`. On staging this limit can be lowered to test it quickly. Shorter test matches, set in Unity, need nothing from the backend.

`disputed` is not a match state. It is the verification status of a result (see MatchResult).

## `match.ready` (WebSocket, backend → game)

The pre-match payload. Both players get it, each with their own ticket.

```json
{
  "type": "match.ready",
  "payload": {
    "matchId": "0193...uuid",
    "mode": "1v1",
    "roomName": "0193...uuid",
    "ticket": "opaque string",
    "ticketExpiresAt": "2026-12-08T18:40:00.000Z",
    "resultReporter": true,
    "simulationVersion": "1",
    "configurationHash": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
    "players": [
      {
        "slot": 1,
        "userId": "uuid-a",
        "displayName": "Rx9_Runner",
        "characterId": "char_rx9",
        "serumIds": ["serum_pink", "serum_blue", "serum_red"]
      },
      {
        "slot": 2,
        "userId": "uuid-b",
        "displayName": "Xandros_Duelist",
        "characterId": "char_xandros",
        "serumIds": ["serum_green", "serum_purple", "serum_blue"]
      }
    ]
  }
}
```

- `roomName` is the `matchId`.
- `simulationVersion` and `configurationHash` are the ones the players' builds reported (see below).
- `resultReporter` is `true` for exactly one of the two players: the designated client.
- `slot` defines who is `player1` and `player2` in the MatchResult.
- Picks are locked when the match is created. They don't change during the match.
- `serumIds` holds **0 to 3** serums: empty slots are left out (no nulls).

## Build version

Each Unity build carries two values:

- `simulationVersion`: a text version set by the Unity/Quantum team, e.g. `"1"`. It goes up whenever the deterministic simulation changes in an incompatible way.
- `configurationHash`: a SHA-256 (64 hex characters) generated at build time from the deterministic configuration (Quantum configs, maps, prototypes, balance data).

The game reports them in two places:

- In the WebSocket `auth` message, once per connection: `{ "accessToken", "simulationVersion", "configurationHash" }`. Matchmaking, invites and rooms use these values.
- In the Photon Custom Authentication (below).

Matchmaking only pairs players with the same values, and the match keeps them. In the alpha, a difference anywhere else is only logged: nobody is blocked. Enforcement can be turned on later.

## MatchTicket

- An opaque string. The game doesn't read it, it only passes it to Photon.
- Tied to one player and one match. It can be used again until it expires (`ticketExpiresAt`, 40 minutes after the match is created), so a player who drops can connect to Photon again.
- Signed and encrypted by the backend. Changing any character makes it invalid.

## Photon Custom Authentication

This section describes a planned integration; `/photon/auth` is not implemented in this backend yet.

**Photon dashboard (set up once by whoever owns the Photon app):**

- Authentication URL (after implementation): `https://api.example.com/photon/auth`, using your own domain.
- Query parameter `key` = a secret the backend sends privately. Photon adds it to every call and the client never sees it, so the backend knows the call comes from Photon.
- **"Reject all clients if not available": ON**, so nobody plays without passing the check when the backend is down.

**Game side (Quantum / Realtime `AuthenticationValues`):**

- `AuthType = Custom`.
- `AuthPostData` = a dictionary, so Photon sends a JSON POST (confirmed on Quantum 3.0.14):
  ```json
  {
    "ticket": "opaque string",
    "appVersion": "0.1.0",
    "region": "sa",
    "simulationVersion": "1",
    "configurationHash": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
  }
  ```
- Don't set `UserId`. The backend returns it.

`appVersion` and `region` are only logged, for debugging. `simulationVersion` and `configurationHash` are compared with the match: in the alpha a difference is only logged, the player is not rejected.

**Backend checks:** the ticket signature and expiry, that the player is part of the match, that the match is `pending` or `in_progress`, and that the account is not banned.

**Success:**

```json
{
  "ResultCode": 1,
  "UserId": "uuid-a",
  "Nickname": "Rx9_Runner",
  "Data": {
    "matchId": "0193...uuid",
    "roomName": "0193...uuid",
    "slot": 1,
    "characterId": "char_rx9",
    "serum1": "serum_pink",
    "serum2": "serum_blue",
    "serum3": "serum_red",
    "simulationVersion": "1",
    "configurationHash": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
    "networkProfile": "default_v1",
    "resultReporter": true
  },
  "AuthCookie": { "matchId": "0193...uuid", "userId": "uuid-a" }
}
```

- `UserId` is the backend player id (`Player_UUID`). Photon uses it as the player's UserId, and it can't be changed after that.
- `Data` reaches the game. Photon doesn't allow nested objects or arrays in it, so the serums are `serum1` to `serum3`, filled in order. An empty slot is `""` (a player may have 0 to 3 serums).
- `AuthCookie` is encrypted inside Photon's token. The game can't read it. It is there for future webhooks.
- `networkProfile` is a profile id, always a string. In the alpha every match uses `"default_v1"`. The Unity team defines and versions the real profiles later; the backend only passes the agreed id to both clients and the trusted server.
- Nothing else is needed in `Data` for now. Mapping it into `RuntimePlayer` is done on the Unity side.

**Failure:** the HTTP status is always 200, with `ResultCode` and a reason in `Message`:

| ResultCode | Message              | When                                                |
| ---------- | -------------------- | --------------------------------------------------- |
| 2          | `TICKET_INVALID`     | Signature wrong, or the ticket was changed          |
| 2          | `TICKET_EXPIRED`     | Past `ticketExpiresAt`                              |
| 2          | `MATCH_NOT_JOINABLE` | The match is `finished`, `cancelled` or `abandoned` |
| 2          | `ACCOUNT_BANNED`     | The player is banned                                |
| 3          | `TICKET_REQUIRED`    | No `ticket` in the request                          |

The game receives `Message` in `OnCustomAuthenticationFailed`. A wrong dashboard `key` returns HTTP 401: that is a setup error, not a player error.

## MatchResult

**Who sends it:** the designated client (`resultReporter: true`), with its backend access token. The other client doesn't need to. If it does, the same rules apply: same result is a duplicate, a different one is a conflict. When the trusted server exists, it sends the result through a service route and its result is authoritative.

`POST /matches/{matchId}/result` with `Authorization: Bearer <accessToken>`:

```json
{
  "schemaVersion": 1,
  "status": "finished",
  "winnerUserId": "uuid-a",
  "player1Score": 3,
  "player2Score": 1,
  "simulationVersion": "1",
  "configurationHash": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
  "endedAt": "2026-12-08T18:25:00.000Z",
  "reasonCode": null
}
```

| Field                                    | Rules                                                                                     |
| ---------------------------------------- | ----------------------------------------------------------------------------------------- |
| `schemaVersion`                          | `1`. Version 2 (2v2 and FFA) will replace the two scores with a list of players           |
| `status`                                 | `finished`, `cancelled` or `abandoned`                                                    |
| `winnerUserId`                           | One of the two players, or `null` (draw, or no winner)                                    |
| `player1Score`, `player2Score`           | Integers, 0 or more. `player1` is `slot` 1 from `match.ready`                             |
| `simulationVersion`, `configurationHash` | The values from `match.ready`                                                             |
| `endedAt`                                | When the match ended                                                                      |
| `reasonCode`                             | Optional, up to 64 characters, e.g. `opponent_left`, `timeout`. Expected with `abandoned` |

The backend adds `matchId`, `source` (`provisional_client` here, `trusted_server` later) and `verificationStatus` (`provisional`, `verified` or `disputed`).

**Answers:**

| Status | When                                                                                                                            |
| ------ | ------------------------------------------------------------------------------------------------------------------------------- |
| 201    | Result saved. The match becomes final (`status` of the result)                                                                  |
| 200    | **Same result sent again** (same payload): duplicate, nothing changes. Safe to retry after a network error                      |
| 409    | `RESULT_CONFLICT`: a different result was already saved. The saved one is kept, marked `disputed`, and the difference is logged |
| 403    | `NOT_IN_MATCH`: this player is not one of the two players                                                                       |
| 404    | `MATCH_NOT_FOUND`                                                                                                               |
| 400    | `VALIDATION_ERROR`: e.g. a winner who is not in the match                                                                       |

- One result per match. Retrying with the same payload is always safe.
- If `simulationVersion` or `configurationHash` differ from the match, the result is still saved, marked `disputed`, and the difference is logged. Nothing is blocked.
- Results from clients are always `provisional`. Nothing in the alpha depends on them being verified.
