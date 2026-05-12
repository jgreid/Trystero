# Trystero Stage 3 — wire protocol

Server-authoritative multiplayer for trick-taking card games. This document
specifies the **shape** of messages exchanged between client and server. The
**transport** (WebSocket, WebTransport, IPC, RTC) is a separate layer; the
shape is transport-agnostic.

## Trust model

The server holds the canonical `MatchState` and `HandState`. It runs the
engine: `applyMove` is the sole reducer; bots, if any, are server-side
policies. Clients are presentation + input only — they never see other
seats' hand contents, and they don't run the engine's reducer.

```
client ──move──▶  validateMove ─ok─▶ applyMove ─▶ state ─project─▶ broadcast
   ▲                  │
   │                  └── error ─▶ ServerError
   └────────────────────────────────────────────────────────────────┘
```

Trust boundaries:

| Concern              | Server-only        | Client-visible       |
|----------------------|--------------------|----------------------|
| `HandState.hands[*]` | full               | own seat only        |
| Pass selections      | full (post-commit) | own only; others masked |
| Trump, breakStatus   | full               | full (public)        |
| Bids (after placement)| full              | full (public)        |
| Won-card piles       | full               | full (public)        |
| PRNG seed            | server-only        | never sent           |

## Versioning

`WIRE_VERSION = 1`. Both parties exchange it in the first message of a
session (`ClientJoin` and `ServerWelcome`). Mismatch → session aborts with
`wire-version-mismatch`. Versions bump on incompatible changes; migration
shims would live in `src/wire/migrations/` if/when needed.

Non-handshake messages don't include `wireVersion` (it's been negotiated).

## Client → Server

```ts
type ClientMessage = ClientJoin | ClientLeave | ClientMove | ClientPing;
```

### `join`

```ts
{ kind: 'join', wireVersion, playerId, displayName? }
```

Initiates a session. Server replies with `welcome` (seat assignment) or
`error` (`wire-version-mismatch`, `match-not-started`, `unknown-player`).

### `leave`

```ts
{ kind: 'leave', playerId }
```

Clean disconnect. Server marks the seat as unattended; whether the match
continues with a bot or pauses is server policy (out of scope here).

### `move`

```ts
{ kind: 'move', playerId, seq, basedOnStateVersion, move }
```

The interesting one. Three guards:

1. **`seq`** is a per-client monotonic counter. Server rejects
   `out-of-order-seq` if it goes backward. Lets the server be idempotent on
   retries.

2. **`basedOnStateVersion`** is the last `stateVersion` the client saw. If
   the server has advanced since (a bot played, another player moved),
   server rejects with `stale-state` and the client resyncs from the next
   `state` push. Optimistic concurrency, no locks.

3. **`move`** is the engine `Move` tagged union — `bid | passSelect | play`.
   Server validates via `validateMove` and rejects with `not-your-turn` /
   `illegal-move` if necessary.

### `ping`

```ts
{ kind: 'ping', playerId, timestamp }
```

Server echoes with `pong`. Used for liveness detection and RTT measurement.

## Server → Client

```ts
type ServerMessage = ServerWelcome | ServerState | ServerError | ServerPong | ServerMatchOver;
```

### `welcome`

```ts
{ kind: 'welcome', wireVersion, seat, playerId, stateVersion, match, hand }
```

Sent in response to `join`. Carries the player's seat assignment and the
initial projected state.

### `state`

```ts
{ kind: 'state', stateVersion, match, hand }
```

Pushed after every state change. **`hand` is projected for the receiving
seat** — `projectHandFor(state, seat)`. Different clients receive different
`hand` payloads for the same server state.

`stateVersion` is monotonic across the session. Clients use the latest one
in their next `basedOnStateVersion`.

### `error`

```ts
{ kind: 'error', code, message, seq? }
```

Move rejection or session-level failure. `seq` (when present) is the client
seq that failed, so the client can correlate.

Codes:

- `wire-version-mismatch` — protocol incompatible
- `not-your-turn` — wrong phase or out-of-turn play
- `illegal-move` — engine rejected (illegal card, bid out of range, hook rule)
- `stale-state` — `basedOnStateVersion` is behind
- `out-of-order-seq` — `seq` went backward or skipped
- `unknown-player` — `playerId` not in this session
- `match-not-started` — `move` arrived before `welcome`
- `match-over` — `move` arrived after match end

### `pong`

```ts
{ kind: 'pong', clientTimestamp, serverTimestamp }
```

### `matchOver`

```ts
{ kind: 'matchOver', winners, finalScores }
```

Sent once when the match concludes. `winners` may be multiple seats on a
tie; for `lowScoreWins` games the winner has the lowest score.

## Projection rules

`projectHandFor(state, seat)` produces a `PlayerView`:

- **`hand`**: the player's own cards, full contents.
- **`handSizes`**: per-seat card counts (public — every player can count cards in person).
- **`wonCards`**: per-seat won-card piles (public).
- **`completedTricks`**: full history.
- **`trump`, `breakStatus`, `bids`**: verbatim from server state.
- **`phase`**: see below.

### Phase projection

The engine `HandPhase` and the wire `ProjectedPhase` diverge in one place:
`passing`. Other phases pass through verbatim.

```ts
type PassSelectionView =
  | { state: 'awaiting' }                            // hasn't selected
  | { state: 'committed' }                           // selected; cards hidden
  | { state: 'visible'; cards: readonly Card[] };    // own seat only
```

Rationale: showing the count tells UIs "all four players ready" without
leaking the contents. Contents are revealed only once the pass-swap fires
server-side (after which they're part of `state.hands`, projected normally).

## Reference implementation

`src/server/InProcessServer.ts` is the canonical server reducer. It consumes
`ClientMessage` and broadcasts projected `ServerMessage` to subscribed
clients via plain callbacks. No transport — drop-in for any I/O layer.

`src/server/LocalClient.ts` is a bot-driven client. It receives a
`ServerWelcome` / `ServerState`, reconstructs an engine `HandState` (with
opponents' hands filled with placeholders — only their lengths are read
by determinizing bots), runs a `BotStrategy`, and emits a `ClientMove`.

`bin/demo.ts` wires both together: four bot-driven `LocalClient`s join,
play a full match, and the wire trace is printed. Run with
`npm run demo -- whist` (or any other game id; `quiet` as the second arg
suppresses the trace).

## Server reducer pattern

The engine's `applyMove` is pure. A server implementation is essentially:

```ts
let match: MatchState;
let hand: HandState;
let stateVersion = 0;

function onClientMove(msg: ClientMove): void {
  if (msg.basedOnStateVersion < stateVersion) {
    send(playerId, { kind: 'error', code: 'stale-state', seq: msg.seq, ... });
    return;
  }
  const result = validateMove(def, hand, msg.move);
  if (!result.ok) {
    send(playerId, { kind: 'error', code: result.code, message: result.message, seq: msg.seq });
    return;
  }
  hand = result.state;
  stateVersion++;
  if (hand.phase.kind === 'scoring') {
    match = finalizeHand(def, hand, match);
    if (match.winners) {
      broadcast({ kind: 'matchOver', winners: match.winners, finalScores: match.cumulativeScores });
    } else {
      hand = dealHand(def, match, rng);
      stateVersion++;
    }
  }
  for (const seat of SEATS) {
    send(seatPlayerId(seat), {
      kind: 'state',
      stateVersion,
      match: projectMatch(match),
      hand: projectHandFor(hand, seat),
    });
  }
}
```

Bot integration: server-side bots fill empty seats by reading the same
state and emitting `Move`s through the same `applyMove` path. They never
need the wire layer.

## What's not specified here

- **Transport**. WebSocket framing, RTC data channels, message ordering
  guarantees. The wire format assumes ordered, reliable delivery; the
  transport layer is responsible for providing that.
- **Authentication**. `playerId` is opaque here. Real implementations need
  an auth layer (JWT, session cookie, OAuth) that maps a real identity to a
  `playerId`.
- **Lobby / matchmaking**. How players find a match and get assigned to a
  server instance.
- **Reconnection**. The current `welcome` returns initial state. On
  reconnect, a future revision should support `rejoin` with the last seen
  `stateVersion` to detect missed updates.
- **Schema validation at runtime**. We do a coarse shape check (`kind` is a
  string, top-level is an object). A real implementation may want zod /
  typebox to validate field-by-field; we kept the dependency footprint
  minimal.

## Future work

- **Zod / typebox runtime schema** for every message type, replacing the
  current ad-hoc shape checks.
- **Compression**: server pushes can be diffs against prior `stateVersion`
  rather than full views.
- **Spectator mode**: a read-only `PlayerView` with no `seat` and no hand.
- **Chat / emotes**: a `ClientChat` / `ServerChat` pair, orthogonal to
  game-state messages.
