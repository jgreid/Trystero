// Runtime schema validation for the wire format.
//
// `decodeClient` / `decodeServer` (in serialize.ts) parse JSON; this module
// turns the parsed `unknown` into a typed `ClientMessage` / `ServerMessage`
// or returns a structured rejection.
//
// Why zod here:
//   - ClientMessages come from untrusted clients. A `kind`-only shape check
//     would let a malformed `move` field propagate into the engine and surface
//     as an InvalidMoveError or worse, so we validate every field with zod.
//   - Discriminated unions over `kind` give us per-message-shape narrowing
//     for free, so the server reducer never has to defensively type-check.
//   - `zod/mini`, not `zod`: the functional, tree-shakeable API. This module
//     ships in the browser's lazy remote chunk, and zod 4's classic API costs
//     ~26 KB gz there against mini's ~5 (zod 3 was ~13).
//
// Validation policy:
//   - ClientMessage schemas are **strict**: every field is validated.
//   - ServerMessage shape is checked (kind discrimination, top-level fields)
//     but PlayerView / SpectatorView contents pass through. Servers can
//     trust their own output; the wire boundary only needs to reject
//     malformed *incoming* messages from clients.
//   - Both are total functions: any input → ok | structured error. No throws.

import * as z from 'zod/mini';
import type {
  Bid,
  Card,
  CompletedTrick,
  HandScoreResult,
  Move,
  Play,
  SeatIndex,
  SeatTuple,
  Trump,
} from '../core/types.js';
import type {
  ActiveTrick,
  ClientMessage,
  PlayerView,
  ServerMessage,
  SpectatorView,
} from './types.js';
import { MAX_IDENTITY_LENGTH, WIRE_VERSION } from './types.js';

// ─── Primitives ─────────────────────────────────────────────────────────────

// A chair number: 0–3 at the standard table, 4 and 5 too at a table of five or
// six. Typed as `SeatIndex` (see its note in core/types.ts).
type FourSeats = z.ZodMiniUnion<[z.ZodMiniLiteral<0>, z.ZodMiniLiteral<1>, z.ZodMiniLiteral<2>, z.ZodMiniLiteral<3>]>;
const seatIndexSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
]) as unknown as FourSeats;

const suitSchema = z.enum(['clubs', 'diamonds', 'hearts', 'spades', 'wizard', 'jester', 'joker', 'horn']);

const nonEmptyString = () => z.string().check(z.minLength(1));
const nonNegativeInt = () => z.int().check(z.nonnegative());
// Identity strings are persisted (seat bindings, seq cursors) and echoed to
// logs; an uncapped id is a free storage/amplification lever (wire v3).
const playerIdSchema = () => z.string().check(z.minLength(1), z.maxLength(MAX_IDENTITY_LENGTH));
const displayNameSchema = () => z.optional(z.string().check(z.maxLength(MAX_IDENTITY_LENGTH)));

const cardSchema = z.object({
  suit: suitSchema,
  rank: z.int(),
  id: nonEmptyString(),
});

const bidSchema = nonNegativeInt();

// A per-seat tuple: one item per chair, four to six of them. Typed as the
// four-long `SeatTuple`.
type FourOf<T extends z.ZodMiniType> = z.ZodMiniTuple<[T, T, T, T], null>;
const seatTuple = <T extends z.ZodMiniType>(item: T) =>
  z.tuple([item, item, item, item], item).check(z.maxLength(6)) as unknown as FourOf<T>;

// ─── Move ───────────────────────────────────────────────────────────────────

const moveBidSchema = z.object({
  kind: z.literal('bid'),
  seat: seatIndexSchema,
  bid: bidSchema,
  // Blind bidding (Spades' blind nil): bid before looking, or look.
  blind: z.optional(z.union([z.literal('declare'), z.literal('look')])),
});
const movePlaySchema = z.object({
  kind: z.literal('play'),
  seat: seatIndexSchema,
  card: cardSchema,
  // A lead that names the suit to follow (Five Hundred's joker at no-trumps).
  named: z.optional(suitSchema),
});
const movePassSelectSchema = z.object({
  kind: z.literal('passSelect'),
  seat: seatIndexSchema,
  cards: z.array(cardSchema),
  // Ninety-Nine (wire v6): a premium bid made with the discard.
  premium: z.optional(z.enum(['declare', 'reveal'])),
});

// Auction call. A bid names a level (Bridge 1–7, Five Hundred 6–10) and a
// strain; pass/double/redouble are bare. Validated strictly since calls arrive
// from untrusted clients; the game's AuctionProtocol then rules on legality.
const strainSchema = z.enum(['clubs', 'diamonds', 'hearts', 'spades', 'notrump']);
// Bid Whist (wire v9): a trump bid says uptown or downtown and names no suit.
const directionSchema = z.enum(['up', 'down']);
// Pinochle (wire v13) bids points, 250 to 1000; the protocol rules on the rest.
const levelSchema = z.int().check(z.minimum(1), z.maximum(1000));
const callSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('bid'),
    level: levelSchema,
    strain: strainSchema,
    // Bid Whist's uptown / downtown.
    direction: z.optional(directionSchema),
    // Five Hundred's misère bids.
    misere: z.optional(z.union([z.literal('closed'), z.literal('open')])),
  }),
  z.object({ kind: z.literal('pass') }),
  z.object({ kind: z.literal('double') }),
  z.object({ kind: z.literal('redouble') }),
]);
const moveCallSchema = z.object({
  kind: z.literal('call'),
  seat: seatIndexSchema,
  call: callSchema,
});

// Euchre trump-selection call (wire v4). `name` is a standard suit; `discard`
// carries the card (the engine re-canonicalizes it by id like a play).
const standardSuitSchema = z.enum(['clubs', 'diamonds', 'hearts', 'spades']);
const trumpCallSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('pass') }),
  // `alone` (wire v18): Euchre's lone hand.
  z.object({ kind: z.literal('orderUp'), alone: z.optional(z.literal(true)) }),
  z.object({ kind: z.literal('name'), suit: standardSuitSchema, alone: z.optional(z.literal(true)) }),
  z.object({ kind: z.literal('discard'), card: cardSchema }),
  z.object({ kind: z.literal('direction'), direction: directionSchema }),
  // Skat (wire v16): pick up the skat, or announce the game; Kontra and Re.
  z.object({ kind: z.literal('takeKitty') }),
  z.object({ kind: z.literal('double') }),
  z.object({ kind: z.literal('redouble') }),
  z.object({
    kind: z.literal('declare'),
    declaration: z.object({
      game: z.enum(['clubs', 'diamonds', 'hearts', 'spades', 'grand', 'null']),
      hand: z.optional(z.literal(true)),
      schneider: z.optional(z.literal(true)),
      schwarz: z.optional(z.literal(true)),
      ouvert: z.optional(z.literal(true)),
    }),
  }),
]);
const moveTrumpCallSchema = z.object({
  kind: z.literal('trumpCall'),
  seat: seatIndexSchema,
  call: trumpCallSchema,
});

// Co-operative play (wire v17): take a task in the briefing, and show a card
// as a signal (null holds the signal in the briefing's signal round).
const moveClaimSchema = z.object({
  kind: z.literal('claim'),
  seat: seatIndexSchema,
  task: z.int().check(z.nonnegative(), z.maximum(63)),
  value: z.optional(z.int().check(z.nonnegative(), z.maximum(63))),
});
const moveSignalSchema = z.object({
  kind: z.literal('signal'),
  seat: seatIndexSchema,
  card: z.nullable(cardSchema),
});

// Under the Rose (wire v19): the seat about to lead names another seat's sealed bid.
const moveChallengeSchema = z.object({
  kind: z.literal('challenge'),
  seat: seatIndexSchema,
  target: seatIndexSchema,
  bid: z.int().check(z.nonnegative(), z.maximum(63)),
});

const moveSchema = z.discriminatedUnion('kind', [
  moveBidSchema,
  moveCallSchema,
  moveTrumpCallSchema,
  movePlaySchema,
  movePassSelectSchema,
  moveClaimSchema,
  moveSignalSchema,
  moveChallengeSchema,
]);

// ─── ClientMessage ──────────────────────────────────────────────────────────

const clientJoinSchema = z.object({
  kind: z.literal('join'),
  wireVersion: z.int(),
  playerId: playerIdSchema(),
  displayName: displayNameSchema(),
});

const clientRejoinSchema = z.object({
  kind: z.literal('rejoin'),
  wireVersion: z.int(),
  playerId: playerIdSchema(),
  lastStateVersion: nonNegativeInt(),
  displayName: displayNameSchema(),
});

const clientSpectateSchema = z.object({
  kind: z.literal('spectate'),
  wireVersion: z.int(),
  playerId: playerIdSchema(),
  displayName: displayNameSchema(),
});

const clientLeaveSchema = z.object({
  kind: z.literal('leave'),
  playerId: playerIdSchema(),
});

const clientAbandonSchema = z.object({
  kind: z.literal('abandon'),
  playerId: playerIdSchema(),
});

const clientMoveSchema = z.object({
  kind: z.literal('move'),
  playerId: playerIdSchema(),
  seq: nonNegativeInt(),
  basedOnStateVersion: nonNegativeInt(),
  move: moveSchema,
});

const clientTakeBackRequestSchema = z.object({
  kind: z.literal('takeBackRequest'),
  playerId: playerIdSchema(),
});

const clientTakeBackAnswerSchema = z.object({
  kind: z.literal('takeBackAnswer'),
  playerId: playerIdSchema(),
  accept: z.boolean(),
});

const clientSitSchema = z.object({
  kind: z.literal('sit'),
  playerId: playerIdSchema(),
  seat: seatIndexSchema,
});

const clientStartSchema = z.object({
  kind: z.literal('start'),
  playerId: playerIdSchema(),
});

const clientPingSchema = z.object({
  kind: z.literal('ping'),
  playerId: playerIdSchema(),
  timestamp: z.int(),
});

const clientMessageSchema = z.discriminatedUnion('kind', [
  clientJoinSchema,
  clientRejoinSchema,
  clientSpectateSchema,
  clientLeaveSchema,
  clientAbandonSchema,
  clientMoveSchema,
  clientTakeBackRequestSchema,
  clientTakeBackAnswerSchema,
  clientSitSchema,
  clientStartSchema,
  clientPingSchema,
]);

// ─── ServerMessage (shape-only — see header comment) ────────────────────────

// We pass through nested PlayerView / SpectatorView / HandScoreResult fields
// without deep validation. Clients trust their own server, and tests pin down
// the exact projection shape upstream.
const matchViewSchema = z.object({
  defId: z.string(),
  targetScore: z.number(),
  cumulativeScores: seatTuple(z.number()),
  handNumber: z.int(),
  dealer: seatIndexSchema,
  winners: z.nullable(z.array(seatIndexSchema)),
  // Cross-hand accumulator (Spades bags); passed through without deep validation.
  aux: z.optional(z.record(z.string(), z.unknown())),
  // House rules (public, additive in v7): rule id → on/off.
  houseRules: z.optional(z.record(z.string(), z.boolean())),
});

// Per-seat display names (public, additive): a sanitized name or null.
const seatNameSchema = z.nullable(z.string().check(z.maxLength(MAX_IDENTITY_LENGTH)));

// Per-seat presence (public). Optional on the wire (it arrived additively in
// wire v2); the reference server always sends it.
const seatPresenceSchema = z.enum(['connected', 'away', 'bot', 'empty']);

// The table before its first deal (public, wire v14).
const seatingStatusSchema = z.object({ full: z.boolean(), fill: z.boolean() });

// Take-back status (public, wire v8).
const takeBackStatusSchema = z.object({
  canRequest: seatTuple(z.boolean()),
  left: seatTuple(nonNegativeInt()),
  pending: z.nullable(
    z.object({
      from: seatIndexSchema,
      awaiting: z.array(seatIndexSchema),
      timeoutMs: z.number(),
    }),
  ),
});

const serverWelcomeSchema = z.object({
  kind: z.literal('welcome'),
  wireVersion: z.int(),
  seat: z.nullable(seatIndexSchema),
  playerId: z.string(),
  stateVersion: nonNegativeInt(),
  resumed: z.boolean(),
  match: matchViewSchema,
  view: z.nullable(z.unknown()),
  presence: z.optional(seatTuple(seatPresenceSchema)),
  seatNames: z.optional(seatTuple(seatNameSchema)),
  takeBack: z.optional(takeBackStatusSchema),
  seating: z.optional(seatingStatusSchema),
});

const serverStateSchema = z.object({
  kind: z.literal('state'),
  stateVersion: nonNegativeInt(),
  match: matchViewSchema,
  view: z.nullable(z.unknown()),
  presence: z.optional(seatTuple(seatPresenceSchema)),
  seatNames: z.optional(seatTuple(seatNameSchema)),
  takeBack: z.optional(takeBackStatusSchema),
  seating: z.optional(seatingStatusSchema),
});

const serverErrorSchema = z.object({
  kind: z.literal('error'),
  code: z.enum([
    'wire-version-mismatch',
    'not-your-turn',
    'illegal-move',
    'stale-state',
    'out-of-order-seq',
    'unknown-player',
    'match-not-started',
    'match-over',
    'rejoin-failed',
    'spectate-failed',
    'table-full',
    'role-conflict',
    'take-back-unavailable',
    'seating-closed',
    'table-not-full',
  ]),
  message: z.string(),
  seq: z.optional(z.int()),
});

const serverPongSchema = z.object({
  kind: z.literal('pong'),
  clientTimestamp: z.number(),
  serverTimestamp: z.number(),
});

const serverMatchOverSchema = z.object({
  kind: z.literal('matchOver'),
  winners: z.array(seatIndexSchema),
  finalScores: seatTuple(z.number()),
  reason: z.enum(['complete', 'abandoned']),
  abandonedBy: z.optional(seatIndexSchema),
});

const serverMessageSchema = z.discriminatedUnion('kind', [
  serverWelcomeSchema,
  serverStateSchema,
  serverErrorSchema,
  serverPongSchema,
  serverMatchOverSchema,
]);

// ─── Parse results ──────────────────────────────────────────────────────────

export interface SchemaError {
  readonly ok: false;
  readonly code: 'shape' | 'wire-version-mismatch';
  readonly message: string;
}

export type SchemaResult<T> =
  | { readonly ok: true; readonly value: T }
  | SchemaError;

export function parseClientMessage(parsed: unknown): SchemaResult<ClientMessage> {
  const result = clientMessageSchema.safeParse(parsed);
  if (!result.success) {
    return { ok: false, code: 'shape', message: firstIssue(result.error) };
  }
  const msg = result.data as ClientMessage;
  // Handshake messages negotiate version; non-handshake assumes negotiation
  // already happened (the transport binds the connection to the agreed
  // version, and the server runs only one wire-version at a time).
  if (
    (msg.kind === 'join' || msg.kind === 'rejoin' || msg.kind === 'spectate') &&
    msg.wireVersion !== WIRE_VERSION
  ) {
    return {
      ok: false,
      code: 'wire-version-mismatch',
      message: `expected wireVersion=${WIRE_VERSION}, got ${String(msg.wireVersion)}`,
    };
  }
  return { ok: true, value: msg };
}

export function parseServerMessage(parsed: unknown): SchemaResult<ServerMessage> {
  const result = serverMessageSchema.safeParse(parsed);
  if (!result.success) {
    return { ok: false, code: 'shape', message: firstIssue(result.error) };
  }
  const msg = result.data as ServerMessage;
  if (msg.kind === 'welcome' && msg.wireVersion !== WIRE_VERSION) {
    return {
      ok: false,
      code: 'wire-version-mismatch',
      message: `expected wireVersion=${WIRE_VERSION}, got ${String(msg.wireVersion)}`,
    };
  }
  return { ok: true, value: msg };
}

function firstIssue(err: z.core.$ZodError): string {
  const issue = err.issues[0];
  if (!issue) return 'schema rejection';
  const path = issue.path.length > 0 ? issue.path.map(String).join('.') : '<root>';
  return `${path}: ${issue.message}`;
}

// ─── Re-exports for tests / introspection ──────────────────────────────────

export {
  clientMessageSchema,
  serverMessageSchema,
  cardSchema,
  moveSchema,
  matchViewSchema,
};

// Type re-exports so consumers don't have to import the engine module just
// to talk about wire-payload shapes.
export type {
  Bid,
  Card,
  CompletedTrick,
  HandScoreResult,
  Move,
  Play,
  SeatIndex,
  SeatTuple,
  Trump,
  ActiveTrick,
  PlayerView,
  SpectatorView,
};
