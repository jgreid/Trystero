# Trystero Stage 3 — wire protocol

Server-authoritative multiplayer for trick-taking card games. This document
specifies the **shape** of messages exchanged between client and server. The
**transport** (WebSocket, WebTransport, IPC, RTC) is a separate layer; the
shape is transport-agnostic.

A reference WebSocket transport ships in `src/server/transport/`
(Node-side via the `ws` package); the Cloudflare Workers / Durable Objects
deployment ships under `worker/` (see the Cloudflare section below). The
wire format is the same on every transport.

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

### Known limitations (reference deployment)

The reference server and Worker are intentionally minimal. One property a
production deployment should add, and one the hosts already provide:

- **`playerId` is the sole credential.** A socket that presents another player's
  `playerId` can bind as, and act for, that player (the transport enforces
  one-socket-one-identity, but the id itself is unauthenticated). A real
  deployment should issue an unguessable, server-side session/reconnect token in
  `welcome` and require it on `rejoin`/`move` and on any attempt to supersede an
  active `playerId`. Keep `playerId` as a display/routing key, not the
  authenticator.
- **Absent and leaving players get a stand-in, not an empty chair.** Bot fill
  seats the bots a table was created with, and at `start` the chairs still
  open (see the Cloudflare section); a seat whose player
  goes away is handled by the hosts' **seat steward**
  (`src/server/seatSteward.ts`). A dropped transport keeps the binding for
  `rejoin` and the seat reads `away`; after a grace period a stand-in bot plays
  it under the same `playerId` until the player returns (never once the match
  has concluded). A mid-match `leave` (wire v3) skips the grace: the server
  keeps the seat and the stand-in takes it on the next tick. A stand-in is
  only seated while someone else is at the table — another seated human with
  a transport, or a spectator: a lone human's three fill bots wait for them
  instead of playing the match out to an empty room, and the takeover
  happens as soon as someone arrives. A player who wants the match over for
  everyone sends `abandon`.

The Worker adds production guards the in-process server doesn't need:
- per-room socket caps, split by role: 32 player sockets and 32 spectator
  sockets. A socket that opens with `?role=spectator` (the browser adds it
  for a watch link) counts against the spectators' allowance and cannot take
  a seat. A reconnect for an id that already has a socket is exempt;
- a per-socket message budget: a token bucket of 40 that refills at 20/s.
  A socket that empties it is closed `1008`;
- oversize-frame rejection;
- an idle-timeout alarm that closes sockets silent for 10 minutes and
  releases a room with none left;
- WebSocket hibernation: a quiet room leaves memory while its sockets stay
  open (see "Hibernation");
- rate limits on `create-match` (10/min per IP) and on the WebSocket
  upgrade (60/min per IP per room), both answering `429` + `Retry-After`;
- **issued rooms only**: a room exists once `create-match` has issued it,
  and any other `/match/…/ws` URL gets `404` from its Durable Object,
  which writes no record and arms no alarm;
- an Origin allowlist (`ALLOWED_ORIGINS`) that **fails closed**: unset, no
  origin may connect.

`DEV_MODE=1` (set by `npm run worker:dev`) opens origins and admits ad-hoc
rooms for local `wrangler dev`; a deployment never sets it.

## Versioning

`WIRE_VERSION = 20`. Both parties exchange it in the first message of a
session (`ClientJoin` / `ClientRejoin` / `ClientSpectate` and
`ServerWelcome`). Mismatch → the server answers `error wire-version-mismatch`
(both `WsServer` and the Worker, which then closes `1003`), and the browser
maps it to "reload" and stops reconnecting.
There are no migration shims, and no bump so far could have used one. A v2
client could not read a v3 server's replies anyway (its decoder rejects a
`welcome` at another version), so the handshake's `wire-version-mismatch` —
"a new version is available, reload" in the UI — is the whole story. v4
(Euchre: the `trumpSelection` phase kind on every view, the `trumpCall`
move, `maker` on the views) has no v3 → v4 shim for the same reason: a v3
client has no rendering for the new phase, so it reloads.

Non-handshake messages don't include `wireVersion` (it's been negotiated).

### History

- **v1** — initial: join / leave / move / ping; welcome / state / error /
  pong / matchOver. State pushes carried a `hand: PlayerView | null`.
- **v2** — added `rejoin` (resume after transport drop) and `spectate`
  (read-only subscription). Welcome / state now carry
  `view: PlayerView | SpectatorView | null`; welcome's `seat` is nullable
  for spectators; welcome includes a `resumed: boolean` flag. Later,
  additively: an optional per-seat `presence` on welcome / state.
- **v3** — the 3.0.0 hardening release. `abandon` (any seated player ends
  the match for everyone); `matchOver` gains a required
  `reason: 'complete' | 'abandoned'` and, when abandoned, `abandonedBy`
  (the seat); a **mid-match** `leave` keeps the seat bound (away, then a
  stand-in) instead of freeing it — before the deal and after the match it
  still frees it; `playerId` and `displayName` are capped at 64 characters.
  (`MAX_IDENTITY_LENGTH`), and the Worker refuses a longer `playerId` at the
  upgrade. Later, additively: per-seat `seatNames` on welcome / state, and
  `displayName` on `rejoin` (a rename is a handshake away).
- **v4** — Euchre: the `trumpSelection` phase kind on every view, the
  `trumpCall` move, and an optional `maker` on both views. No v3 → v4 shim:
  a v3 client has no rendering for the phase, so it reloads.
- **v5** — Knockout Whist: the `knockoutWhist` game id, an optional
  `seatsInPlay` on both views (who was dealt into the hand), and an optional
  `namer` on the `trumpSelection` phase (that one seat names any suit and
  may not pass). No v4 → v5 shim: a v4 client cannot follow a hand that a
  seat sits out, so it reloads.
- **v6** — Ninety-Nine: the `ninetyNine` game id, a three-seat table (seat 3
  is never seated or dealt), the `discard` pass direction, an optional
  `premium` (`declare` | `reveal`) on `passSelect`, and optional
  `hiddenBids`, `discards` and `premium` on both views. A hidden bid and its
  discards are shown only to their owner (`null` to everyone else) until the
  hand is scored; a declarer's or revealer's bid is public. No v5 → v6 shim:
  a v5 client would show hidden bids as missing, so it reloads.
- **v7** — Five Hundred: the `fiveHundred` game id, the joker card
  (`suit: 'joker'`), auction bid levels up to 10 (the game's protocol rules
  on legality; Bridge still stops at 7), an optional `noDummy` on the
  contract (the declarer's partner plays their own, unseen hand), and an
  optional `discards` on the `trumpSelection` phase (the declarer's kitty
  exchange). The kitty itself is server-only and never projected. No v6 → v7
  shim: a v6 client cannot draw the joker or bid above 7, so it reloads.
- **v8** — take-backs with consent: `takeBackRequest` and
  `takeBackAnswer` from the client, an optional `takeBack` status on
  `welcome` and `state`, and the `take-back-unavailable` error. No v7 → v8
  shim: a v7 server would reject the new messages, so a v7 client reloads.
- **v9** — Black Maria: the `blackMaria` game id (three seats, like
  Ninety-Nine), a `left` / `right` pass that steps over the empty chair, and
  an optional `houseRules` on both hand views: the match's house rules, for a
  game whose play or scoring reads them after the deal (the match view has
  carried the same set since house rules shipped). No v8 → v9 shim: a v8
  client does not know the game, so it reloads.
- **v10** — the canonical-rules review (2026-12-07): several games' default
  rules changed under the same game id (Whist is a partnership game scored in
  odd tricks; Oh Hell and Wizard are series of hands of changing size and
  count hands, and Wizard's dealer names trump through the `trumpSelection`
  phase when a Wizard is turned; Hearts, Spades, Knockout Whist, Five Hundred
  and Sloppy Seconds follow), and `cutthroatWhist`, `romanianWhist` and
  `contractWhist` are new game ids. The views' `houseRules` is present
  whenever any of the table's house rules is on. Blind bidding (Spades' blind
  nil): the `bid` move takes an optional `blind: 'declare' | 'look'`, and the
  views carry an optional, public `blind` (`open`, `declared`, `behind` per
  seat); a seat still `open` is sent an empty `hand` until it bids blind or
  looks. Five Hundred: a bid call, the standing bid and the contract take an
  optional `misere: 'closed' | 'open'`, and the `play` move an optional
  `named` suit (the joker led at no-trumps names the suit to follow; absent,
  the server takes the game's first choice). No v9 → v10 shim: a v9 client
  would size and score these hands by the old rules, so it reloads.
- **v11** — Pitch: the `pitch` game id, and an optional `standing` on both
  hand views: the match scores and target when the hand was dealt, for a game
  whose bots bid by the score. No v10 → v11 shim: a v10 client does not know
  the game, so it reloads.
- **v12** — Bid Whist: the `bidWhist` game id; an optional `direction`
  (`up` | `down`) on a `bid` call and on the contract, and `trumpToName` on
  the contract while its winner has a suit to name; a `direction` trump call;
  and `names` and `kittyNext` on the trump-selection phase. No v11 → v12
  shim: a v11 client does not know the game, so it reloads.
- **v13** — Pinochle: the `pinochle` game id; a `bid` call's `level` is any
  whole number from 1 to 1000 (Pinochle bids in points; each game's own
  auction still refuses what it does not offer); `melds` on both hand views,
  what every seat laid down before the first lead (cards, points and the
  names of the combinations: public); and `passesToMe` on a seated view, the
  cards passed to that seat and by whom, sent only while a pass in answer is
  still owed (Pinochle's bidder, after their partner's four) and never to
  another seat or a spectator. No v12 → v13 shim: a v12 client does not know
  the game, so it reloads.
- **v14** — choosing chairs: `sit` and `start` from the client, an optional
  `seating` status on `welcome` and `state`, a second `welcome` to a player
  whose chair changed before the deal, and the `seating-closed` and
  `table-not-full` errors. A server with seating on no longer deals the
  moment a table two people share is full, so a v13 client there would wait
  for cards that never come: no v13 → v14 shim, it reloads.
  Also in v14, tables of three to six: a room may be created at another
  size (`seats`, below), where a seat index runs to 5 and the per-seat
  tuples are as long as the table.
- **v15** — Rook: the `rook` game id, and `kitty` on both hand views in any
  game that sets cards aside (Rook's nest, Five Hundred's and Bid Whist's
  kitty): `{ count }` for everyone, and `cards` as well for the declarer
  alone once the auction is over, when the cards lying there are its own
  discards. No other seat and no spectator is ever sent them, during the
  hand or after it; a client that lacks them holds card backs, and Rook's
  nest is scored as what the tricks leave of the 120 so every client reaches
  the server's score. A v14 client does not know the game: no shim, it reloads.
- **v16** — Skat (the twenty-second game): four `trumpCall` calls,
  `{kind:'takeKitty'}`, `{kind:'declare', declaration}` (a `declaration`
  is `{game, hand?, schneider?, schwarz?, ouvert?}`) and, where a table
  plays Kontra and Re, `{kind:'double'}` and `{kind:'redouble'}`;
  `names: 'game'` and an optional `challenge` (the seats still to be asked
  for a double) on the `trumpSelection` phase; a hand may reach `scoring`
  with cards still in hand (a game a trick has already lost); an optional
  `declared` on the contract; and an optional `kittySeenBy` (a seat) on both
  views: who picked the kitty up. `kitty.cards` now goes to that seat (in
  every game with a kitty) and not to the declarer as such, so a declarer
  who plays from the hand as dealt is never sent it. No v15 → v16 shim: a
  v15 client does not know the game, so it reloads.
- **v17** — co-operative play (The Muted Horn): the `mutedHorn` game id; a
  fifth suit, `horn`; a hand phase `briefing` (`step` `claim` or `signal`,
  `toAct`, `left`); two moves, `claim` (`seat`, `task`, optional `value`) and
  `signal` (`seat`, `card` or `null` to hold it; also legal on the seat's own
  turn in `playing`); and `coop` on both views: the tasks and their owners,
  the signals sent, signals left, cards set aside, the result. All of `coop`
  is public; hands are projected as before. No v16 → v17 shim: a v16 client
  does not know the phase, so it reloads.
- **v18** — Euchre's lone hand: an optional `alone` on the `orderUp` and
  `name` trump calls, and `loners` / `alone` on the `trumpSelection` phase;
  the partner who sits out is `seatsInPlay` (v5). No v17 → v18 shim.
- **v19** — sealed bids, open hands and the call (Under the Rose): the
  `underTheRose` game id; `hiddenBids` (v12) is now also set from the deal,
  for a game whose bids are sealed, and while a seat's flag is set its bid is
  `null` to every other seat and to spectators, in `bids` and in the
  `bidding` phase's own `bids`; an optional `hands` on both views (every
  seat's cards, sent only when the hand is played face up); an optional
  `challenges` on both views (each call made: `by`, `target`, `bid`, `right`,
  `stake`, `trick`, and an optional `pays` where the points it moved are not
  the stake itself, which no server sends today since a served table plays
  the default rules; all public); and one move, `challenge` (`seat`, `target`,
  `bid`), legal for the seat about to lead while the def's challenge is open
  to it. A right call clears the target's `hiddenBids` flag. No v18 → v19
  shim: a v18 client does not know the move, so it reloads.
- **v20** — a card held face down in an open hand (Under the Rose): a
  `passing` phase of direction `hide`, in which each seat selects one card
  with `passSelect` (masked like any selection) that stays in its hand; while
  it runs no `hands` are sent. From then on each
  seat's `hands` entry leaves out the one card that seat holds face down,
  for every other seat and for spectators (the seat's own entry is whole);
  an optional `faceDown` on both views (per seat, whether it still holds
  such a card: the count of its hand is one more than the cards listed);
  and an optional `ownFaceDown` on the player view (the id of the viewer's
  own face-down card, which is in `hand`). The card is public from the play
  that shows it. No v19 → v20 shim: a v19 client would count a seat's
  cards one short, so it reloads.

## Schema validation

`decodeClient(raw)` is a total function: any input → `DecodeResult`,
never throws. Three gates run in order:

1. **Oversize** — strings longer than `MAX_WIRE_BYTES` (64KB) are
   rejected before `JSON.parse` allocates a buffer.
2. **JSON parse** — structural validity.
3. **Zod schema** — per-message-kind shape (discriminated on `kind`) plus
   handshake version negotiation. Strict for `ClientMessage` (every field
   validated; out-of-range values rejected). Shape-only for
   `ServerMessage` (top-level fields typed; nested `view` passes through —
   clients trust their own server's projection).

The zod schemas live in `src/wire/schema.ts`, written against `zod/mini`
(the tree-shakeable API, since the module ships in the browser's remote
chunk). They use `z.discriminatedUnion('kind', […])` so the parsed type
narrows per `kind` automatically.

## Client → Server

```ts
type ClientMessage =
  | ClientJoin
  | ClientRejoin
  | ClientSpectate
  | ClientLeave
  | ClientAbandon
  | ClientMove
  | ClientPing;
```

### `join`

```ts
{ kind: 'join', wireVersion, playerId, displayName? }
```

Initiates a fresh session. Server replies with `welcome` (seat assignment,
`resumed: false`) or `error` (`wire-version-mismatch`, `role-conflict` when the
`playerId` is already bound in a spectator role, `table-full` when all four
seats are already assigned).

If the `playerId` is already bound to a seat, the server treats the join
as a reconnect and routes to rejoin semantics — the same playerId can't
hold two seats.

### `rejoin`

```ts
{ kind: 'rejoin', wireVersion, playerId, lastStateVersion, displayName? }
```

`displayName`, when present, replaces the name the server holds for this
seat (see *Seat names*); absent keeps it.

Reconnects after a transport drop. Requires the `playerId` to still be
bound to a seat on the server (i.e. the player had `join`-ed earlier and
hasn't sent `leave`). Server replies with `welcome` carrying
`resumed: true` and the current projected state for this seat. If the
match has already concluded, the server also replays `matchOver`.

Rejection codes:

- `wire-version-mismatch` — handshake version is wrong.
- `rejoin-failed` — `playerId` is not bound to a seat (never joined, or
  released the seat with a `leave` before the deal or after the match; a
  mid-match `leave` keeps the binding).

An empty `displayName` keeps the current name; `spectate`'s `displayName` is
ignored (spectators have no seat to name).

`lastStateVersion` is currently ignored by the reference server (the
welcome itself carries the full current state; `bin/demo.ts` prints it in
its trace). A future revision may use it to ship a state-delta instead of a
full reprojection.

### `spectate`

```ts
{ kind: 'spectate', wireVersion, playerId, displayName? }
```

Subscribes as a read-only spectator. Spectators do NOT consume a seat —
a match with four seated players and any number of spectators is still
"ready" to start. They receive `welcome` (with `seat: null`) and every
subsequent `state` push, both carrying a `SpectatorView` (no hand
contents; passing selections always masked as `awaiting` / `committed`).
Spectators cannot submit moves; doing so returns `not-your-turn`.

Rejection codes:

- `wire-version-mismatch`
- `spectate-failed` — `playerId` collides with a seated player.

### `leave`

```ts
{ kind: 'leave', playerId }
```

Intentional exit. What it does depends on where the match is:

- **Before the first deal, or once the match is over**: the server releases
  the seat (or removes the spectator subscription). A subsequent `rejoin`
  for the same playerId returns `rejoin-failed`.
- **Mid-match** (wire v3): the seat is *not* freed — three other players are
  mid-hand. The binding stays, the sink is dropped (the seat reads `away`),
  and the server tells its `onSeatLeft` listeners; the hosts' seat steward
  seats a stand-in bot under the same playerId at once. The same playerId
  coming back later (`join` or `rejoin`) supersedes the stand-in, as after a
  drop. Hosts without a steward leave the seat `away`.

Distinguished from a transport-level disconnect (socket drop): a drop
keeps the seat binding and waits out the steward's grace before a
stand-in plays. The transports treat a `leave` as giving up the socket's
claim on the id — its later close does not disconnect whatever now holds
that sink — and re-attach the socket on its next `join` / `rejoin` /
`spectate`.

### `abandon`

```ts
{ kind: 'abandon', playerId }
```

Wire v3. Any **seated** player ends the match for everyone: the server
concludes it with no winners at the current scores (`match.winners = []`),
drops a hand-summary hold in progress, bumps `stateVersion`, pushes the final
`state` to everyone and then `matchOver { reason: 'abandoned', abandonedBy }`.
A spectator or stranger gets `not-your-turn`; a concluded match,
`match-over`. The Worker deletes the room record at once (as for any
concluded match) and releases the live room a minute later, so the URL
hosts a fresh match. The browser asks for confirmation before sending it.

### `takeBackRequest` and `takeBackAnswer`

```ts
{ kind: 'takeBackRequest', playerId }
{ kind: 'takeBackAnswer', playerId, accept: boolean }
```

Wire v8. A seated player asks to take back their own last move this hand.
The server remembers the hand before each recent human move (bot-driven ids
excluded) for the hand in play, and each seat may be granted
`TAKE_BACKS_PER_HAND` (4) asks a hand. Every other seat whose presence is
`connected` must accept within `TAKE_BACK_ANSWER_MS` (15 s); bots, empty
seats and away players accept (a stand-in plays an away seat). With nobody
to ask the take-back applies at once. One refusal, the timeout, or any
committed move closes the request. Granted, the hand rewinds to before the
asker's newest remembered move — every move since goes with it — at a new,
higher `stateVersion` (never an old one), and the ask counts against the
asker. Never across a hand: the hand-ending move is final, and a new deal
forgets the earlier hand. Never past a look either: a move that showed its
player something they could not see before (the opening lead that lays the
dummy down, a kitty picked up, a blind hand looked at, a call of a sealed
bid) is not remembered, and it clears the moves remembered before it
(`toldMover`, src/wire/view.ts). A request that doesn't apply (nothing to take
back, the hand's asks used, one already open, an answer nobody asked for)
gets `take-back-unavailable`.

The remembered hands and the counts are server-only state kept in the
snapshot (`takeBacks`); a request in progress is not, so a restart drops it.
What clients see is the public `takeBack` status:

```ts
takeBack?: {
  canRequest: [bool, bool, bool, bool],   // may this seat ask now
  left: [n, n, n, n],                      // asks left this hand
  pending: { from, awaiting: SeatIndex[], timeoutMs } | null,
}
```

on `welcome` and on every `state` while a hand is in play; a request
opening, an answer and a close each push a `state`.

### `sit` and `start`

```ts
{ kind: 'sit', playerId, seat }
{ kind: 'start', playerId }
```

Wire v14, and only at a server that offers seating (`ServerOptions.seating`;
the Worker's rooms do). Until the first hand is dealt, `welcome` and `state`
carry `seating`, and a seated player may:

- **`sit`** in another chair in play. An open chair is taken. A chair someone
  holds, a bot or a person, is swapped for the sender's: before the deal
  nothing rides on a chair, and anyone moved can move back. Each player whose
  chair changed is sent a `welcome` (`resumed: true`) naming the new seat,
  and everyone a `state` with the new `presence` and `seatNames`. Sitting
  where you sit is a no-op.
- **`start`** the match. With seating on, a full table that two or more
  people share is **not** dealt until one of them sends `start` (so the last
  to arrive can still change chairs); a table with one person, the rest
  bots, is dealt the moment it fills, as without seating. `start` at a table
  with open chairs asks the host to fill them (`onStartRequested`: the
  Worker seats a bot in each, then the hand is dealt); a host that cannot
  answers `table-not-full`.

After the deal, or at a server without seating, both get `seating-closed`.
From a player with no seat, `unknown-player`. The chairs are part of the
snapshot (`seatBindings`), so a restarted room comes back as chosen and still
waiting; a `start` that was asked but not yet met is not kept.

### `move`

```ts
{ kind: 'move', playerId, seq, basedOnStateVersion, move }
```

Three guards:

1. **`seq`** is a per-client counter. The server rejects `out-of-order-seq`
   when it is not greater than the last one accepted (a repeat or a step
   back; a skip is fine). A rejected illegal move still consumes its `seq`,
   and the cursor resets on `rejoin` and `leave`. Lets the server be
   idempotent on retries.

2. **`basedOnStateVersion`** is the last `stateVersion` the client saw.
   If it is not the server's current version (a bot played, another player
   moved), the server rejects with `stale-state` and the client resyncs
   from the next `state` push. Optimistic concurrency, no locks.

3. **`move`** is the engine `Move` tagged union — `bid | call | trumpCall | passSelect | play`.
   The Euchre `trumpCall` move is `{ kind: 'trumpCall', seat, call }` where `call` is
   `{kind:'pass'} | {kind:'orderUp'} | {kind:'name', suit} | {kind:'discard', card}`
   (`suit` a standard suit; the engine re-canonicalizes `card` by id like a play).
   The Bridge `call` move is `{ kind: 'call', seat, call }` where `call` is
   `{kind:'bid', level, strain} | {kind:'pass'} | {kind:'double'} | {kind:'redouble'}`
   (level 1–7; strain one of clubs|diamonds|hearts|spades|notrump). Server
   validates via `validateMove` and rejects with `not-your-turn` or
   `illegal-move` if necessary.

### `ping`

```ts
{ kind: 'ping', playerId, timestamp }
```

Server echoes with `pong`. Used for RTT measurement.

### Keepalive (transport level)

The browser's heartbeat is NOT a JSON message: every 45 s it sends the
constant text frame `ping` (`KEEPALIVE_REQUEST` in `src/wire/serialize.ts`)
and every server answers the constant `pong` (`KEEPALIVE_RESPONSE`). Being
constant lets the Worker register it with `setWebSocketAutoResponse`, so the
runtime answers it without waking a hibernated room. It is never valid JSON,
so neither decoder sees it, and it spends no message budget. `WsServer` and
the e2e room server answer it the same way. The JSON `ping` above stays for
callers that want a timestamped round trip; older browsers that still send
it keep working.

The browser also uses it to detect a socket that is dead but says open (a
phone that slept, a network that went silent with no `offline` event): a
keepalive with nothing back within 10 s (`KEEPALIVE_TIMEOUT_MS`) drops the
socket into the reconnect loop, and a tab coming back to the foreground sends
one at once. Any inbound frame proves the socket alive, not only the `pong`.

**Superseded.** A second connection for the same `playerId` replaces the
first, which every server closes with `4000 'superseded by reconnect'`. The
browser treats that code as terminal: it does not reconnect (two tabs of one
player would otherwise supersede each other every backoff), shows "this
table is open in another tab or app on this device", and only a deliberate
"take over here" reconnects — superseding the other tab in turn.

## Server → Client

```ts
type ServerMessage =
  | ServerWelcome
  | ServerState
  | ServerError
  | ServerPong
  | ServerMatchOver;
```

### `welcome`

```ts
{
  kind: 'welcome',
  wireVersion,
  seat,          // SeatIndex | null  (null = spectator)
  playerId,
  stateVersion,
  resumed,       // boolean — true if this was a rejoin
  match,
  view,          // PlayerView | SpectatorView | null
  presence?,     // SeatTuple<'connected' | 'away' | 'bot' | 'empty'>
  seatNames?,    // SeatTuple<string | null>
  seating?,      // { full: boolean, fill: boolean }: chairs may still be changed (v14)
}
```

Sent in response to `join`, `rejoin`, or `spectate`. Carries the
player's seat assignment (or null) and the initial projected state.
Since v14 it is also sent, unasked, to a player whose chair changed before
the deal (`sit`, theirs or someone else's): the client takes the new `seat`.

`seating` is present only before the first deal at a server that offers
seating. `full`: every chair is taken, so `start` deals. `fill`: a `start`
with chairs open has the host seat bots in them.

`resumed: true` indicates the welcome came from a rejoin and the
client should drop any local optimistic state in favor of the
server's view.

### `state`

```ts
{ kind: 'state', stateVersion, match, view, presence?, seatNames?, seating? }
```

Pushed after every state change. **`view` is projected for the
receiving client** — `projectHandFor(state, seat)` for seated players,
`projectForSpectator(state)` for spectators. Different clients receive
different `view` payloads for the same server state.

`stateVersion` is monotonic across the session. Clients use the latest
one in their next `basedOnStateVersion`.

Also pushed, with an **unchanged** `stateVersion`, when only `presence`
or `seatNames` changed — a seat bound before the deal (then `view` is
`null`), a seated player's transport dropped or re-attached, a bot marked or
unmarked, a player renamed. A client must treat a repeated `stateVersion` as
a re-render, not a new state.

### Presence

`presence` (on `welcome` and `state`) says who is behind each seat, and is
public — spectators get it too. It never carries ids or hands:

- `connected` — a player whose transport is attached;
- `away` — the seat binding survives but the transport dropped (a `rejoin`
  resumes it; the host may hand the seat to a stand-in after a grace);
- `bot` — a server-side bot drives the seat: a fill bot, or a stand-in for
  an away player, whose return supersedes it;
- `empty` — nobody is bound.

### Seat names

`seatNames` (on `welcome` and `state`, beside `presence`) is the display name
each seated player gave on `join` or `rejoin`, or `null` for an unnamed
human and an empty seat. A bot the server seats to fill a chair
(`fillSeatsWithBots`) joins under the name of one of the house regulars
(`src/bots/regulars.ts`, drawn from its id), so every screen reads the same
name over it; a bot seated by a server that names none (or before this was
added) is `null`, and a client gives it a name of its own. Public,
spectators included; never an id.
The server sanitizes a name before keeping it (`sanitizeDisplayName` in
`src/wire/displayName.ts`: control and format characters stripped, whitespace
collapsed, trimmed, capped at 64; an empty result is "no name"), keeps it for
as long as the seat binding — a mid-match `leave` leaves it for the stand-in
and the returning player, a `leave` that frees the seat drops it — and
carries it in the snapshot. A `rejoin` (or a `join` from a bound id) with a
different name renames the seat: the renamer's welcome carries it and the
rest of the table gets a `state` push with an unchanged `stateVersion`, like
a presence change.

The field is optional on the wire so a client can still read a server that
predates it (additive within wire v3); the reference server always sends it.
Which ids are bot-driven is transport knowledge (`InProcessServer.markBot`,
`detachBot`) and is not persisted — a host re-marks its bots as it re-seats
them after a restore.

### `error`

```ts
{ kind: 'error', code, message, seq? }
```

Move rejection or session-level failure. `seq` (when present) is the
client seq that failed, so the client can correlate.

Codes:

- `wire-version-mismatch` — protocol incompatible
- `not-your-turn` — wrong phase, out-of-turn play, or move from a
  spectator
- `illegal-move` — engine rejected (illegal card, bid out of range, hook
  rule)
- `stale-state` — `basedOnStateVersion` is not the server's current version
- `out-of-order-seq` — `seq` not greater than the last accepted one
- `unknown-player` — a `move` from an id with no attached transport, or a
  socket sending as another id
- `match-not-started` — a `move` before the first deal (fewer than four
  seats bound)
- `match-over` — `move` arrived after match end
- `rejoin-failed` — `rejoin` for an unbound `playerId`
- `spectate-failed` — `spectate` for a `playerId` that's already seated
- `table-full` — all four seats are already assigned; a `join` has no room
- `role-conflict` — a subscribed spectator attempting to `join` as a seated
  player (a seated id that sends `spectate` gets `spectate-failed`)
- `take-back-unavailable` — a `takeBackRequest` or `takeBackAnswer` that
  doesn't apply now (wire v8)
- `seating-closed` — a `sit` or `start` after the first deal, at a server
  without seating, or a `sit` to a chair that is not in play (wire v14)
- `table-not-full` — a `start` with chairs open at a host that does not
  fill them (wire v14)

### `pong`

```ts
{ kind: 'pong', clientTimestamp, serverTimestamp }
```

### `matchOver`

```ts
{ kind: 'matchOver', winners, finalScores, reason, abandonedBy? }
```

Sent once when the match concludes. `reason` is `'complete'` when it was
played to its target and `'abandoned'` when a player sent `abandon` —
`winners` is then empty and `abandonedBy` names that player's seat. `winners` may be multiple seats on
a tie; for `lowScoreWins` games the winner has the lowest score. A
client that joins or spectates after the match has concluded receives
`matchOver` immediately after their `welcome` so the terminal screen
can render without polling.

## Projection rules

`projectHandFor(state, seat)` produces a `PlayerView`:

- `kind: 'seated'`
- `hand`: the player's own cards, full contents
- `handSizes`: per-seat card counts (public — every player can count
  cards in person)
- `wonCards`: per-seat won-card piles (public)
- `completedTricks`: full history
- `trump`, `breakStatus`, `bids`: verbatim from server state
- `ownPass`: the viewer's own Hearts pass (`to`, `cards`), present from the
  pass swap to the end of the hand, so a reconnecting bot seats the cards it
  passed; never anyone else's (C9)
- `maker` (optional): Euchre, the seat that made trump once selection ends;
  null before, absent for other games
- `handNumber`, `dealer`, `seat`: verbatim
- `contract`: the resolved Bridge contract, or null (non-Bridge / pre-auction)
- `dummySeat` / `dummyHand`: the exposed dummy's seat and full hand once the
  opening lead is played (both null until then). This is the one sanctioned
  relaxation of hidden-hand hiding — after the lead the dummy's cards are
  public, so every view reveals them.
- `auctionRecord`: the completed Bridge auction (empty for non-auction games)
- `vulnerability`: this board's per-partnership NS/EW vulnerability (Bridge)
- `phase`: see below

`projectForSpectator(state)` produces a `SpectatorView`:

- `kind: 'spectator'`
- **No `seat`, no `hand`**
- Same public fields as PlayerView, including the Bridge fields above
  (`contract`, `dummySeat`/`dummyHand`, `auctionRecord`, `vulnerability`)
- Passing selections **always masked** — `awaiting` or `committed`,
  never `visible`

### Phase projection

The engine `HandPhase` and the wire projected phase diverge in one
place: `passing`. Other phases pass through verbatim.

```ts
type PassSelectionView =
  | { state: 'awaiting' }                            // hasn't selected
  | { state: 'committed' }                           // selected; cards hidden
  | { state: 'visible'; cards: readonly Card[] };    // own seat only (PlayerView)
```

Rationale: showing the count tells UIs "all four players ready" without
leaking the contents. Contents are revealed only once the pass-swap
fires server-side (after which they're part of `state.hands`, projected
normally).

### Match projection

`projectMatch(match)` produces the `MatchView` carried by `welcome` and
`state`: `defId`, `targetScore`, `cumulativeScores`, `handNumber`, `dealer`,
`winners`, `aux` — the game's cross-hand accumulator (Spades sandbags),
which is public — and, for a game that declares house rules, `houseRules`
(rule id → on/off, fixed for the match; added in v7 without a bump, since a
client that ignores it plays the same hand). Nothing server-only (the PRNG, other seats' `passLog`
entries) is ever projected; the viewer's own entry is `ownPass`.

## Reference implementations

`src/server/InProcessServer.ts` is the canonical server reducer. It
consumes `ClientMessage` and broadcasts projected `ServerMessage` to
subscribed clients via plain callbacks. No transport — drop-in for any
I/O layer.

`src/server/LocalClient.ts` is a bot-driven client. It receives a
`ServerWelcome` / `ServerState`, reconstructs an engine `HandState`
(with opponents' hands filled with placeholders — only their lengths
are read by determinizing bots), runs a `BotStrategy`, and emits a
`ClientMove`.

`src/server/transport/WsServer.ts` wraps `InProcessServer` with a `ws`
WebSocketServer. Each socket binds lazily to a `playerId` on its first
identifying message. Socket drops call `server.disconnect(playerId)`
(keeps the seat) so a fresh socket + `rejoin` can resume cleanly.

`src/server/transport/WsClient.ts` is the Node-side WebSocket client
used by the demo and integration tests; it wraps a `LocalClient` and
the encode/decode round-trip.

`bin/demo.ts` wires everything in-process: four bot-driven
`LocalClient`s join, play a full match, and the wire trace is printed.
Run with `npm run demo -- whist` (or any other game id; `quiet` as the
second arg suppresses the trace).

`bin/wsdemo.ts` exercises the actual WebSocket adapter: four bots
connect over real frames, play a full match, and optionally a spectator
watches. Run with `npm run wsdemo -- whist` or
`npm run wsdemo -- whist --spectate`.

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
      broadcast({ kind: 'matchOver', winners: match.winners, finalScores: match.cumulativeScores, reason: 'complete' });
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
      view: projectHandFor(hand, seat),
    });
  }
  for (const spectatorId of spectators) {
    send(spectatorId, {
      kind: 'state',
      stateVersion,
      match: projectMatch(match),
      view: projectForSpectator(hand),
    });
  }
}
```

Two refinements the reference server adds to this sketch: with
`handSummaryMs > 0` the `scoring` state is broadcast first and the
finalize + deal are committed by a timer one push later (clients project the
post-hand totals themselves), and an `onCommit` hook fires after every
committed change so a host can persist `snapshot()`.

Bot integration: server-side bots fill empty seats by reading the same
state and emitting `Move`s through the same `applyMove` path. They never
need the wire layer.

## Cloudflare deployment (worker/)

A reference Cloudflare Workers + Durable Objects deployment lives under
`worker/`. The Worker (`worker/src/app.ts`, behind the entry `worker/src/index.ts`) is the lobby/router; the
Durable Object (`worker/src/MatchRoom.ts`) wraps `InProcessServer` and
accepts its sockets through the WebSocket Hibernation API, so a quiet room
is evicted from memory while its sockets stay connected (see
"Hibernation" below).

Routing:

```
GET  /healthz                                       → 200 { ok, version, sha, ts }
GET  /api/lobby/create-match?game=:gameId&bots=:n[&seats=:m][&rules=:r]
                                                    → { matchId, url, game, bots[, seats][, rules] }
                                                       (issues the room: POST /issue to its DO)
GET  /match/:gameId/:matchId/ws?playerId=[&bots=:n][&seats=:m][&rules=:r][&role=spectator]
                                                    → 101 WebSocket upgrade
                                                       (403 foreign origin or a fill bot's id, 400 missing or
                                                       over-long playerId, 404 unknown game or unissued room,
                                                       426 no Upgrade header, 429 rate, 503 room full)
                                                       ↓
                          MATCH_ROOM.idFromName(`${gameId}:${matchId}`)
POST /admin/purge?game=:gameId&match=:matchId       → 204 (Bearer ADMIN_TOKEN; 404 when unset, 401 bad token,
                                                       405 not POST, 400 bad game or match id, 500)
POST /api/feedback                                  → 204 (playtest thumbs, src/wire/feedback.ts; 403 foreign
                                                       origin, 400 invalid, 413 > 4 KB, 429 rate, 507 store full)
GET  /admin/feedback[?format=csv][&game=:gameId]    → { summary, entries } or CSV (Bearer ADMIN_TOKEN; 404 unset)
DELETE /admin/feedback                              → 204, every entry gone (Bearer ADMIN_TOKEN)
POST /api/regulars/match | /move                    → 200 JSON | 204 (silence) | 404 (no key); not the game
                                                      protocol: src/wire/regulars.ts, docs/RUNBOOK.md
POST /api/errors                                    → 204 (a browser's anonymous error report, src/wire/errorReport.ts;
                                                      same gates as feedback; 507 when 500 distinct breaks are held)
GET  /admin/errors                                  → { total, groups } most recent first (Bearer ADMIN_TOKEN; 404 unset)
DELETE /admin/errors                                → 204, every report gone (Bearer ADMIN_TOKEN)
```

**Issued rooms.** `create-match` asks the new room's Durable Object to
write an `issued` marker (the game, the match id, the bot count) before
it returns the URL. A Durable Object with neither that marker nor a saved
match answers an upgrade with `404` and stores nothing, so a typo'd or
scripted room URL invokes a Durable Object that writes no record and arms
no alarm. The marker's
bot count is the room's; the URL's `bots` is only a hint. The same holds
for the table size (`seats`) and the house rules (`rules`: the ids of the
rules the table plays other than as the game ships them, comma-separated, a
rule switched off written with a minus; an id the game does not declare is
dropped). The rules are fixed when the room's match is made, ride in its
snapshot, and reach every seat as the match view's `houseRules`; the
creating client sends its player's own house rules for the game, and the
room URL carries them so "Play again" makes the next table the same. A room that holds
no seat (spectators only, or its last seat left before the deal) writes no
record. The marker lives until the room has been idle for
`PURGE_AFTER_MS`, counted from the end of its last match, or from its
issue if nobody ever played; then the URL is dead.

**Origins.** `ALLOWED_ORIGINS` is a comma-separated list of UI origins.
CORS echoes a listed `Origin`, and an upgrade from any other origin gets
`403`. With the variable unset the Worker **fails closed**: no CORS grant
and every upgrade refused. The deploy workflow sets it from each
environment's `APP_ORIGIN`. `DEV_MODE=1` is the local-development switch:
any origin, and rooms `create-match` never issued (a URL typed by hand).
An explicit `ALLOWED_ORIGINS` still wins over it.

**Logs.** The Worker writes one JSON line per event to `console.log`:

| Event | Where | Fields |
|---|---|---|
| `upgrade`, `create-match` (with `bots`), `purge` | Worker | ray id, room, player tag, origin, status |
| `feedback` (game, kind, verdict, note), `feedback-admin`, `error-report` (kind, build, where), `error-admin` | Worker | ray id, status |
| `socket-open`, `socket-close`, `socket-idle` | room | code and reason on close |
| `join`, `rejoin`, `spectate`, `leave`, `abandon` | room | seat, seats bound, whether the match is over |
| `fill-open-chairs` (a table dealt with chairs still open) | room | `bots`: how many were seated |
| `match-over` | room | one line per match played to the end (an `abandon` has its own line) |
| `stand-in`, `stand-down`, `stand-in-deferred` (grace over, nobody at the table) | room | seat |
| `bot-engine` (once per live Bridge room, at its bots' first card with a choice) | room | `engine`: `dds`, or `in-house` / `rules` with `level: 'error'` when the solver did not load; `layouts` |
| `room-refused` (`reason`: `not issued`, or `bot id` for an upgrade carrying a fill bot's id), `room-full` (with `role`), `room-restored` (with the stand-ins re-seated), `room-woken` (`sockets`, `restored`), `room-purged` | room | — |
| errors (`handle-threw` with the state version, `persist-failed`, `sink-threw`, `send-failed`, `rate-limited`, `decode-failed`, `player-mismatch`, `restore-failed`, `bot-move-failed`, `stand-in-move-failed`) | room | written with `level: 'error'` |

Player ids are never logged, only an FNV tag. [`docs/RUNBOOK.md`](./docs/RUNBOOK.md)
is how to read them.

Each `(gameId, matchId)` pair routes to a single Durable Object. The
DO holds one `InProcessServer` instance for the lifetime of the
match. Server broadcasts route via real closure sinks attached to
each connected WebSocket; on close the sink is dropped but the seat
binding survives so `rejoin` reconnects cleanly.

The WebSocket upgrade **requires `?playerId=`** in the URL, and the DO
closes (1008) any socket whose wire-body playerId differs from it —
one socket, one identity. Browser clients append the param
automatically (`withPlayerId` in `src/ui/data/remoteTransport.ts`).

**Table size**: `seats` (3–6) asks for the game at a table of that many
players, where the game offers it (`GameDef.seatOptions`: Oh Hell, Wizard
and Hearts at three to six); anything else is the game's usual table. It
rides in the room URL beside `bots`, and a client reads it there to lay
out the table (`seatsFromRoomUrl`). At a table of five or six every
per-seat tuple in a message is five or six long and a seat index may be 4
or 5; at three the tuples stay four long and seat 3 is the empty chair.

**Server-side bot fill**: `bots` (0–5, default 0, never more than the
table's other chairs) reserves seats the
room fills with server-side bots (`src/server/botFill.ts`: the Tactician;
at Bridge the Strategist, searching over DDS without a clock,
`src/server/serverBots.ts`; `BOT_SEARCH=0` keeps the Tactician everywhere)
after the first human `join` — the creator lands at seat 0 and a lone
browser plays immediately. The count rides in the room URL minted by
create-match, so every client sharing an invite carries the same
config; the DO takes the count from its issued marker and uses the URL's
only under `DEV_MODE`. Bot moves are paced (~650 ms)
and clamped to the free seats, so a `bots=2` room still seats a second
human. A mid-match `leave` hands the seat to the seat steward's stand-in
at once (below); before the deal it frees the seat.

**Absent players**: a seated human whose socket drops keeps the seat and
the table sees it as `away` (the `presence` field). The room's seat
steward (`src/server/seatSteward.ts`) waits `AWAY_GRACE_MS` (90 s — a
locked phone, a network switch, a reload) and then seats a stand-in
bot (the one bot fill would seat) **under the same `playerId`**: no binding changes, the seat
reads `bot`, and the other three keep playing — provided someone is there
to play: while no other seated human and no spectator is connected the
takeover is deferred (`stand-in-deferred`) and the table waits where the
player left it, until someone arrives or the player returns. The player's
next socket supersedes the stand-in before its own `rejoin` lands
(`noteReconnect` runs before the sink is attached). After a restart every
human is away until they reconnect, so the steward is re-armed for all of
them on restore; the record's `standIns` (the seats whose grace had already
run out) are taken over again on the first tick, so an eviction never costs
the table a second 90 s wait. A socket whose player sent `leave` is not
handed a sink on a wake (its next `join` re-attaches it) and still counts
toward the socket cap until it closes or the sweep closes it. The Node
`WsServer` runs the same steward when given `awayGraceMs`; the e2e room
server uses a short grace (`E2E_AWAY_GRACE_MS`, 8 s) and carries the
stand-ins across its simulated restart.

### Deploying

`.github/workflows/deploy.yml` ships the Worker and the UI together, in one
action per environment:

| Trigger | Environment | Worker | UI (Cloudflare Pages) |
|---|---|---|---|
| tag `v*` | `production` | `wrangler deploy` (`trystero`) | production branch (`main`) |
| push to `main` | `staging` | `wrangler deploy --env staging` (`trystero-staging`) | `staging` branch alias |
| manual dispatch | either | — | — |

Each run fast-gates (typecheck — engine, UI, e2e, worker — lint, build, bundle budget; the commit
already passed CI), builds the UI with that environment's `VITE_LOBBY_URL`
baked in — so "Create match" works without anyone typing a server
address — deploys the Worker with `--var ALLOWED_ORIGINS:<APP_ORIGIN>`,
deploys `dist/` to Pages, and polls `/healthz` (at that address or the Worker's
`workers.dev` one) until it answers with the commit just deployed. Staging is its own Worker with
its own Durable Object namespace (`[env.staging]` in `wrangler.toml`), so
test rooms never touch production ones. PR CI builds both Worker
environments with `wrangler deploy --dry-run`.

One-time setup, all in the repository's settings (nothing secret lives in
the tree):

1. Create the Pages project once: `cd worker && npx wrangler pages project
   create <name> --production-branch main`.
2. Repository **secrets**: `CLOUDFLARE_API_TOKEN` (scopes: Workers Scripts
   Edit, Cloudflare Pages Edit, Account Settings Read) and
   `CLOUDFLARE_ACCOUNT_ID`.
3. Repository **variables**: `PAGES_PROJECT` (the name from step 1) and
   `DEPLOY_ENABLED = true`. Until the latter is set the workflow skips, so a
   fork or an unconfigured repo never shows a red deploy.
4. GitHub **environments** `production` and `staging`, each with variables
   `VITE_LOBBY_URL` (that environment's Worker, e.g.
   `https://trystero.<account>.workers.dev`) and `APP_ORIGIN` (that
   environment's UI origin, e.g. `https://<project>.pages.dev` or
   `https://staging.<project>.pages.dev`). A missing value fails the run
   with a message naming it. An optional `REPORT_TO` (`host` by default,
   an email address, or `github`) becomes the UI's `VITE_REPORT_TO`, where
   **report a problem** goes (`docs/RUNBOOK.md` step 5).

By hand (the same two targets):

```sh
cd worker
npm ci
npx wrangler login                      # one-time
# Pass the vars the workflow passes: without ALLOWED_ORIGINS the Worker
# refuses every origin, and /healthz reads dev / unknown.
npx wrangler deploy --var ALLOWED_ORIGINS:https://<project>.pages.dev --var APP_VERSION:5.3.1 --var GIT_SHA:<sha>
npx wrangler deploy --env staging --var ALLOWED_ORIGINS:https://staging.<project>.pages.dev --var APP_VERSION:5.3.1 --var GIT_SHA:<sha>
```

The one-time account setup, in order, is `docs/RUNBOOK.md` "Before the first
deploy"; the list above is what it configures.

Local development:

```sh
cd worker && npm ci
npm run dev                   # wrangler dev with DEV_MODE=1, http://127.0.0.1:8787
# In another terminal, from the repository root:
npm run dev                   # UI on http://localhost:5173
# Settings → Network: lobby server = http://127.0.0.1:8787 → "create match"
# (bot seats fill server-side; share the invite link to seat friends), or
# paste a room URL by hand: ws://127.0.0.1:8787/match/whist/test123/ws
```

The worker re-uses the engine + wire layer verbatim — no parallel
implementation. CI typechecks the worker via `npm run worker:typecheck`.

The lazy boot (restore or fresh) runs under `blockConcurrencyWhile`, so two
first connections cannot both boot the room. If a record write fails, the
room is dropped: every socket closes `1011 storage unavailable`, and the next
connection restores from the last good record, so a failed write is never
silently acknowledged. The Workers `WebSocket` exposes no `bufferedAmount`,
so the Node `WsServer`'s backpressure guard has no Durable Object
counterpart. A client that stops reading is closed by the runtime instead.

State persistence: the match lives in DO memory while the room is
active and is snapshotted to `DurableObjectStorage` on every committed
change (`InProcessServer.snapshot()` via its `onCommit` hook — match,
hand, stateVersion, seat bindings, display names, seq cursors, the PRNG
state word, a hand-summary hold in progress, and who abandoned), plus the
room's fill-bot ids, stand-ins and last activity, under a single `room`
key; the issued marker is a second key. Mid-match
reconnects (`rejoin`) hit the live instance; after a hard restart
(deploy, runtime eviction, the idle sweep) the first connection restores
the server from the record before serving, the server-side bots re-seat
under their original ids, and a returning client's `rejoin` (or a `join`
from a bound id) resumes the same hand, same cards, same turn. The PRNG
state travels with the snapshot, so a restored room deals the cards it
would have dealt — never ones players already saw. The record survives
idle eviction (which now only releases sockets, bots and timers) and is
purged after 24 hours of silence. A concluded match — played out or
abandoned — deletes the record at once and releases the live room
`POST_MATCH_RELEASE_MS` (60 s) later, closing its sockets with
`1000 match over`; the browser does not reconnect after a `matchOver`, and
the room URL hosts a fresh match from then on. "Play again" in the browser
creates a new room on the same lobby with the same game and bot count.

### Hibernation

Sockets are accepted with `state.acceptWebSocket` and their events arrive
at `webSocketMessage` / `webSocketClose` / `webSocketError`. A room with
nothing pending — a human thinking, a table of open tabs over dinner — is
evicted from memory and billed for none of that time, while its sockets
stay connected.

- **Attachments.** Each socket carries `SocketAttachment`
  (`serializeAttachment`): its `playerId`, whether it came in as a
  spectator, whether it holds a `spectate` subscription, when it last sent a
  message, and whether its match has ended. That, plus the room record, is
  everything a wake needs.
- **Wake.** The next event on any socket, a new upgrade, or the alarm lands
  on a fresh instance. `wake()` (under `blockConcurrencyWhile`) restores the
  room from its record exactly as a restart does, then re-attaches every
  open socket as that id's sink and re-subscribes the watchers. Nothing is
  sent: no client sees a wake. Without a record (only watchers, or a socket
  that never joined) it boots the room fresh from the attachment.
- **Timers.** Paced bot moves (650 ms), the hand-summary hold (6.5 s), a
  take-back request's answer window (15 s), the away grace (90 s) and the
  post-match release (60 s) stay `setTimeout`s. A
  pending timer keeps the object from hibernating, and all of them are
  short. If the runtime evicts it anyway, the wake re-derives them: the
  restore re-arms a pending hold, a take-back request is dropped (the asker
  can ask again), the bots resume on their rejoin, a human
  with no open socket gets a fresh grace, and a socket whose match had ended
  (`over` in its attachment) is closed `1000 match over`.
- **Keepalive.** The constant pair above, answered by the runtime.
- **Idle sweep.** The alarm closes any socket silent for 10 minutes — no
  message, and no keepalive by the runtime's
  `getWebSocketAutoResponseTimestamp` — with `1001 idle timeout`. Once no
  socket is left and the room has been quiet that long, the live room is
  released and the record kept, as before. A room of open tabs is no longer
  evicted just for being quiet: while it hibernates it costs nothing.
- **A release's own close.** Sockets the room closes itself (idle, match
  over, purge) are marked `released` first, so the close event that answers
  them does not wake the room it just released.

## What's not specified here

- **Authentication.** `playerId` is opaque here. Real implementations
  need an auth layer (JWT, session cookie, OAuth) that maps a real
  identity to a `playerId`.
- **Lobby / matchmaking.** Today a client is issued a room by
  `/api/lobby/create-match` and shares its link; a real matchmaker would
  pair players based on game preference, skill, and presence.
- **State diffs.** `state` currently re-sends the full projection. A
  future revision could ship JSON Patch deltas against the prior
  `stateVersion` (a `view` field would still appear in the initial
  `welcome` for resynchronization).

## Future work

- **Compression** via state-delta pushes (see above).
- **Chat / emotes**: a `ClientChat` / `ServerChat` pair, orthogonal to
  game-state messages.
