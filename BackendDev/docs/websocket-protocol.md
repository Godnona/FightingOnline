# WebSocket protocol

The server uses the WebSocket to tell the game about things as they happen: a friend came online, a friend request arrived. Everything else goes through REST ([integration guide](integration-guide.md)). Nothing is queued: if the game was offline, REST has the current state.

## Connecting

1. Open `wss://api.example.com/ws` using your own deployed domain (locally `ws://localhost:3333/ws`).
2. Within **5 seconds**, send the access token as the first message (never in the URL), with the build's version values:
   ```json
   {
     "type": "auth",
     "id": "1",
     "payload": {
       "accessToken": "eyJ...",
       "simulationVersion": "1",
       "configurationHash": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08"
     }
   }
   ```
3. The server answers `{ "type": "auth.ok", "id": "1", "payload": { "userId": "uuid", "heartbeatIntervalSeconds": 30 } }`, then sends `presence.snapshot`.

The token is only checked here. An open connection stays signed in after the token expires.

`simulationVersion` and `configurationHash` are the values embedded in the build ([match contract](match-contract.md#build-version)): a short text and a SHA-256 (64 hex characters), always sent together. Matchmaking needs them; a malformed value fails `auth` with `VALIDATION_ERROR`.

## Messages

Every message, both ways, is a JSON text frame of up to 16 kB:

```json
{ "type": "presence.update", "id": "optional", "payload": {} }
```

- `type` says what the message is. **Ignore types you don't know**: new ones will be added.
- `id` is optional. If the game sends one, the answer carries the same `id`.

## Keeping the connection alive

- The server sends a WebSocket ping every 30 seconds and drops a connection that doesn't answer. Most libraries answer pings by themselves.
- If yours doesn't, send `{ "type": "ping" }` every 20 to 25 seconds. The server answers `pong`.
- Limits: 5 connections per player (PC and phone at the same time is fine) and 20 messages per second per connection.

## Close codes

| Code          | Why                                     | What the game does                                                                |
| ------------- | --------------------------------------- | --------------------------------------------------------------------------------- |
| `4001`        | Token missing, wrong or expired         | `POST /auth/refresh`, then reconnect. If the refresh fails, show the login screen |
| `4003`        | Account banned                          | Don't reconnect                                                                   |
| `4008`        | `auth` didn't arrive within 5 seconds   | Reconnect and send `auth` right away                                              |
| `4029`        | More than 20 messages per second        | Reconnect, and fix what sends in a loop                                           |
| `4030`        | More than 5 connections for this player | Don't retry in a loop: an old connection was left open                            |
| `1001`        | Server restarting (deploy)              | Reconnect                                                                         |
| Anything else | Network dropped or server error         | Reconnect                                                                         |

**Reconnecting:** wait 1 s, then 2, 4, 8, up to 30 s, plus up to 1 s at random. Go back to 1 s after `auth.ok`. After reconnecting, call `GET /friends/requests` (and `GET /friends`) to catch what changed while offline.

## Errors

If a message can't be handled, the connection stays open and the server answers:

```json
{ "type": "error", "id": "7", "payload": { "code": "UNKNOWN_MESSAGE_TYPE", "message": "..." } }
```

Use `code`, not `message`. Codes: `INVALID_MESSAGE` (not JSON or no `type`), `UNKNOWN_MESSAGE_TYPE`, `VALIDATION_ERROR` (wrong `payload`, `payload.details.issues` lists the fields), `ALREADY_AUTHENTICATED`, `INTERNAL_SERVER_ERROR`. The sign-in errors (`INVALID_ACCESS_TOKEN`, `ACCESS_TOKEN_EXPIRED`, `ACCOUNT_BANNED`...) come right before the close codes above.

## Game → server

| Type                   | Payload                                         | Answer                                |
| ---------------------- | ----------------------------------------------- | ------------------------------------- |
| `auth`                 | `{ "accessToken" }`                             | `auth.ok`                             |
| `ping`                 | none                                            | `pong`                                |
| `invite.send`          | `{ "playerId" }`                                | `invite.send.ok`                      |
| `invite.accept`        | `{ "inviteId" }`                                | `invite.accept.ok`                    |
| `invite.decline`       | `{ "inviteId" }`                                | `invite.decline.ok`                   |
| `invite.cancel`        | `{ "inviteId" }`                                | `invite.cancel.ok`                    |
| `room.create`          | `{ "name"?, "mode"?, "mapId"?, "visibility"? }` | `room.create.ok { "room" }`           |
| `room.join`            | `{ "code" }`                                    | `room.join.ok { "room" }`             |
| `room.leave`           | `{}`                                            | `room.leave.ok`                       |
| `room.update_settings` | `{ "name"?, "mode"?, "mapId"?, "visibility"? }` | `room.update_settings.ok`             |
| `room.start`           | `{}`                                            | `room.start.ok`                       |
| `room.select`          | `{ "characterId", "serumIds" }`                 | `room.select.ok`                      |
| `room.ready`           | `{}`                                            | `room.ready.ok { "locked" }`          |
| `room.kick`            | `{ "playerId" }`                                | `room.kick.ok`                        |
| `matchmaking.join`     | `{ "mode"? }`                                   | `matchmaking.join.ok`                 |
| `matchmaking.cancel`   | `{}`                                            | `matchmaking.cancel.ok`               |
| `matchmaking.accept`   | `{}`                                            | `matchmaking.accept.ok { "started" }` |
| `matchmaking.decline`  | `{}`                                            | `matchmaking.decline.ok`              |

Every action is answered with `<type>.ok` and the same `id`, or with an `error`. Friend requests go through REST. Chat will add more types.

## Server → game

| Type                       | When                                                   | Payload                                                     |
| -------------------------- | ------------------------------------------------------ | ----------------------------------------------------------- |
| `presence.snapshot`        | Right after `auth.ok`, on every connection             | `{ "friends": [{ "playerId", "status" }] }`                 |
| `presence.update`          | A friend connected or disconnected                     | `{ "playerId", "status" }`                                  |
| `friend.request.received`  | Someone sent the player a request                      | `{ "player": { "id", "displayName", "avatar" }, "sentAt" }` |
| `friend.request.accepted`  | A request the player sent became a friendship          | `{ "friend": { ... } }`, same shape as `GET /friends`       |
| `friend.request.cancelled` | The sender took back a request the player had received | `{ "playerId" }`                                            |
| `friend.removed`           | A friend removed the player                            | `{ "playerId" }`                                            |

- `status` is `online`, `in_match` (comes with matches) or `offline`. A player is online while any of their devices is connected. A dropped connection can take up to a minute to show as offline.
- The snapshot lists every friend and replaces the whole status list. Names and avatars come from `GET /friends`.
- Declining a request sends nothing to the sender, on purpose.
- The player who acts gets the result in the REST answer, not on the WebSocket.

Example:

```json
{
  "type": "friend.request.accepted",
  "payload": {
    "friend": {
      "id": "uuid",
      "displayName": "Xandros_Duelist",
      "avatar": null,
      "since": "2026-11-24T18:05:00.000Z",
      "status": "online"
    }
  }
}
```

## Friend invites

A invites a friend B. When B accepts, a room is created with both of them, waiting for A (the host) to press Start.

1. A sends `invite.send { "playerId": B }`. A gets `invite.send.ok { "status": "sent", "invite", "room": null }` and B gets `invite.received { "invite" }`.
2. B answers within **60 seconds** with `invite.accept` or `invite.decline` (`inviteId` = `invite.id`).
3. On accept, both get `room.state` with the new room (see Rooms), and `invite.accept.ok { "invite", "room" }` goes to B.
4. Whenever an invite ends, both get `invite.updated { "inviteId", "status", "reason" }`. When accepted it also has `roomId`.

An invite looks like this:

```json
{
  "id": "uuid",
  "from": { "id": "uuid-a", "displayName": "Rx9_Runner", "avatar": null },
  "to": { "id": "uuid-b", "displayName": "Xandros_Duelist", "avatar": null },
  "status": "pending",
  "expiresAt": "2026-12-08T18:01:00.000Z"
}
```

| `status` in `invite.updated` | `reason`                                                                                                     |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `accepted`                   | `accepted`: the room exists (`roomId`)                                                                       |
| `declined`                   | `declined`: B said no                                                                                        |
| `cancelled`                  | `cancelled`: A took it back. `player_offline`: A or B disconnected. `player_busy`: one of them joined a room |
| `expired`                    | `expired`: no answer in 60 seconds                                                                           |

- `invite.cancel` takes back a waiting invite (only A).
- If B invites A while A's invite to B is waiting, that counts as accepting it: the answer has `"status": "accepted"` and the `room`.
- Only friends who are online and not in a room can be invited. A player has at most one invite waiting for an answer, and can receive several.
- When an invite is accepted, the other waiting invites of both players end with `player_busy`.

Invite errors: `CANNOT_INVITE_YOURSELF`, `NOT_FRIENDS`, `PLAYER_NOT_FOUND`, `PLAYER_OFFLINE`, `PLAYER_BUSY` (in a match or a room), `INVITE_ALREADY_PENDING`, `INVITE_NOT_FOUND` (wrong id, not for this player, or already answered).

## Rooms

Players meet in a room before the match. A room comes from an accepted friend invite, or a player creates one and friends join it with its code.

```
waiting ──host room.start (2/2 players)──▶ selecting (60 s) ──both Ready, or time up──▶ locked ──▶ LoadingScene
   ▲                                            │
   └──────────── a player leaves, is kicked or disconnects ◀┘
```

**Waiting room**

- **`room.create`**: everything is optional. Defaults: name `"<host>'s room"` (1 to 32 characters), mode `1v1`, map `map_arena`, `private`. The answer has the room with its `code`.
- **`room.join { "code" }`**: the 6-character code, in capitals or not. Only waiting rooms can be joined. `public` rooms are also listed in the lobby (`GET /lobby`, REST).
- **Host only:** `room.update_settings` (name, mode, map, visibility; while waiting) and `room.kick { "playerId" }`. The kicked player gets `room.kicked { "roomId" }`.
- **`room.leave`**: if the host leaves, the oldest player becomes host. The last one out closes the room. Disconnecting leaves the room too.

**Selection**

- **`room.start`** (host only): every seat must be taken. From then on nobody else can join. Both players get `room.selection.started { "roomId", "selectionDeadline" }`: open the character and serums screen. The **60-second** timer runs on the server; use `selectionDeadline` for the countdown.
- **`room.select { "characterId", "serumIds" }`**: the player's whole current pick. `characterId` can be `null`, and `serumIds` holds 0 to 3 serums the player owns. **A serum may repeat**, e.g. `["serum_blue", "serum_blue", "serum_blue"]`. Both players may pick the same character and serums. Send it on every change.
- **`room.ready {}`**: confirms and locks the pick. It needs a character; serums are optional (0 to 3). It can't be taken back.
- **The selection ends** when both are ready, or when the 60 seconds are up. Then both get `room.selection.locked` with the final picks: **go to the LoadingScene**.
- **Time up:** picks lock as they are. **Serums are never filled**: empty slots stay empty, so a player may fight with 0 to 3 serums. A player with no character gets a **random** one; `autoFilled: true` marks them.
- **Quick-select boxes** (Last Loadout, Kit 1, Kit 2) come from `GET /kits`: tapping one just sends `room.select` with its serums. See the [integration guide](integration-guide.md#inventory-and-serum-kits).
- **If a player leaves, is kicked or disconnects** during the selection (or after it locked), both get `room.selection.cancelled { "roomId", "reason" }` (`player_left`, `player_kicked`, `player_offline`) and the room goes back to waiting, picks cleared.

```json
{
  "type": "room.selection.locked",
  "payload": {
    "roomId": "uuid",
    "players": [
      {
        "id": "uuid-a",
        "characterId": "char_rx9",
        "serumIds": ["serum_blue", "serum_blue", "serum_blue"],
        "autoFilled": false
      },
      {
        "id": "uuid-b",
        "characterId": "char_xandros",
        "serumIds": ["serum_pink"],
        "autoFilled": true
      }
    ]
  }
}
```

The `match.ready` message with the Photon ticket (see the match contract) comes with the matches feature; for now `room.selection.locked` is the signal to load the match.

**Room state**

After any change, every player in the room gets the whole room in `room.state`:

```json
{
  "type": "room.state",
  "payload": {
    "room": {
      "id": "uuid",
      "name": "Rx9_Runner's room",
      "code": "K7MX2Q",
      "hostId": "uuid-a",
      "mode": "1v1",
      "mapId": "map_arena",
      "maxPlayers": 2,
      "visibility": "private",
      "source": "custom",
      "phase": "selecting",
      "acceptDeadline": null,
      "selectionDeadline": "2026-12-08T18:03:00.000Z",
      "players": [
        {
          "id": "uuid-a",
          "displayName": "Rx9_Runner",
          "avatar": null,
          "characterId": "char_rx9",
          "serumIds": ["serum_blue", "serum_blue", "serum_blue"],
          "ready": true,
          "isHost": true
        },
        {
          "id": "uuid-b",
          "displayName": "Xandros_Duelist",
          "avatar": null,
          "characterId": null,
          "serumIds": [],
          "ready": false,
          "isHost": false
        }
      ]
    }
  }
}
```

`phase` is `waiting`, `confirming` (matchmaking only), `selecting` or `locked`. `acceptDeadline` is set only while confirming and `selectionDeadline` only while selecting. `source` is `custom` (made by a player), `invite` or `matchmaking`. Modes for now: `1v1` (2 players). Maps: `map_arena` until the real map ids are defined.

Room errors: `ROOM_NOT_FOUND`, `ROOM_FULL`, `ROOM_NOT_JOINABLE` (already started), `ROOM_NOT_WAITING`, `ROOM_NOT_FULL`, `ALREADY_IN_ROOM`, `NOT_IN_ROOM`, `NOT_ROOM_HOST`, `PLAYER_NOT_IN_ROOM`, `CANNOT_KICK_YOURSELF`, `UNKNOWN_MODE`, `UNKNOWN_MAP`. Selection errors: `SELECTION_NOT_OPEN`, `SELECTION_ALREADY_CONFIRMED`, `SELECTION_INCOMPLETE`, `UNKNOWN_CHARACTER`, `UNKNOWN_SERUM`, `SERUM_NOT_OWNED`.

## Matchmaking

1v1 against anyone running the same build: queue → match found → both accept → the 60-second selection.

- **`matchmaking.join { "mode"? }`** (mode defaults to `1v1`): needs `simulationVersion` and `configurationHash` in `auth`, otherwise `BUILD_VERSION_REQUIRED`. A player in a room can't join (`PLAYER_BUSY`). No compatible player waiting: `matchmaking.join.ok { "status": "queued", "mode", "queuedAt" }`.
- **Match found:** both get `matchmaking.matched { "roomId", "acceptDeadline" }` and `room.state` (a private "Quick match" room, phase `confirming`). Show Accept / Decline with a countdown to `acceptDeadline` (**15 seconds**).
- **`matchmaking.accept {}`**: when both accepted, both get `room.selection.started` and it works like any room from there (`room.select`, `room.ready`, `room.selection.locked`).
- **`matchmaking.decline {}`**, no answer in time, leaving or disconnecting: both get `matchmaking.cancelled { "roomId", "reason", "searching" }` (`declined`, `timeout`, `player_left`, `player_offline`).
  - `searching: false`: you are out of the room and the queue.
  - `searching: true`: you keep the room, which goes back to looking for an opponent, ahead of players who queued later. The next opponent joins this room, and both accept again.
- **`matchmaking.cancel {}`** stops looking (`NOT_IN_QUEUE` if not queued). If you were keeping a room, you leave it. Disconnecting does the same.
- Matchmaking rooms have no host controls (no Start, settings or kick) and can't be joined by code.

Matchmaking errors: `BUILD_VERSION_REQUIRED`, `ALREADY_IN_QUEUE`, `NOT_IN_QUEUE`, `NO_MATCH_TO_CONFIRM`, `MATCH_ALREADY_ACCEPTED`, `UNKNOWN_MODE`, `PLAYER_BUSY`.

## Testing

On staging, sign in with a test player and connect with any WebSocket client (Postman: New → WebSocket). To see friend events, send a request to that player from a second one over REST (Swagger at `/docs`).
