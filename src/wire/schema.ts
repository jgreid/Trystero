// Runtime schema validation for the wire format.
//
// `decodeClient` / `decodeServer` (in serialize.ts) parse JSON; this module
// turns the parsed `unknown` into a typed `ClientMessage` / `ServerMessage`
// or returns a structured rejection.
//
// Why zod here:
//   - ClientMessages come from untrusted clients. The current ad-hoc shape
//     check only validates `kind`; a malformed `move` field would propagate
//     into the engine and surface as an InvalidMoveError or worse.
//   - Discriminated unions over `kind` give us per-message-shape narrowing
//     for free, so the server reducer never has to defensively type-check.
//
// Validation policy:
//   - ClientMessage schemas are **strict**: every field is validated.
//   - ServerMessage shape is checked (kind discrimination, top-level fields)
//     but PlayerView / SpectatorView contents pass through. Servers can
//     trust their own output; the wire boundary only needs to reject
//     malformed *incoming* messages from clients.
//   - Both are total functions: any input → ok | structured error. No throws.

import { z } from 'zod';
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
import { WIRE_VERSION } from './types.js';

// ─── Primitives ─────────────────────────────────────────────────────────────

// `z.union` of integer literals already produces the literal-union type
// 0|1|2|3, which equals SeatIndex — no transform needed.
const seatIndexSchema = z.union([
  z.literal(0),
  z.literal(1),
  z.literal(2),
  z.literal(3),
]);

const suitSchema = z.enum(['clubs', 'diamonds', 'hearts', 'spades', 'wizard', 'jester']);

const cardSchema = z.object({
  suit: suitSchema,
  rank: z.number().int(),
  id: z.string().min(1),
});

const bidSchema = z.number().int().min(0);

// Length-4 tuple helper. `z.tuple` is exact-length in v3.
const seatTuple = <T extends z.ZodTypeAny>(item: T) =>
  z.tuple([item, item, item, item]);

// (BidsState would be `seatTuple(bidSchema.nullable())`, but we pass
// bids through `z.unknown()` inside the server view — see header.)

// ─── Move ───────────────────────────────────────────────────────────────────

const moveBidSchema = z.object({
  kind: z.literal('bid'),
  seat: seatIndexSchema,
  bid: bidSchema,
});
const movePlaySchema = z.object({
  kind: z.literal('play'),
  seat: seatIndexSchema,
  card: cardSchema,
});
const movePassSelectSchema = z.object({
  kind: z.literal('passSelect'),
  seat: seatIndexSchema,
  cards: z.array(cardSchema),
});

// Bridge auction call. A bid names a level (1–7) and a strain; pass/double/
// redouble are bare. Validated strictly since calls arrive from untrusted clients.
const strainSchema = z.enum(['clubs', 'diamonds', 'hearts', 'spades', 'notrump']);
const levelSchema = z.union([
  z.literal(1), z.literal(2), z.literal(3), z.literal(4),
  z.literal(5), z.literal(6), z.literal(7),
]);
const callSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('bid'), level: levelSchema, strain: strainSchema }),
  z.object({ kind: z.literal('pass') }),
  z.object({ kind: z.literal('double') }),
  z.object({ kind: z.literal('redouble') }),
]);
const moveCallSchema = z.object({
  kind: z.literal('call'),
  seat: seatIndexSchema,
  call: callSchema,
});

const moveSchema = z.discriminatedUnion('kind', [
  moveBidSchema,
  moveCallSchema,
  movePlaySchema,
  movePassSelectSchema,
]);

// ─── ClientMessage ──────────────────────────────────────────────────────────

const clientJoinSchema = z.object({
  kind: z.literal('join'),
  wireVersion: z.number().int(),
  playerId: z.string().min(1),
  displayName: z.string().optional(),
});

const clientRejoinSchema = z.object({
  kind: z.literal('rejoin'),
  wireVersion: z.number().int(),
  playerId: z.string().min(1),
  lastStateVersion: z.number().int().nonnegative(),
});

const clientSpectateSchema = z.object({
  kind: z.literal('spectate'),
  wireVersion: z.number().int(),
  playerId: z.string().min(1),
  displayName: z.string().optional(),
});

const clientLeaveSchema = z.object({
  kind: z.literal('leave'),
  playerId: z.string().min(1),
});

const clientMoveSchema = z.object({
  kind: z.literal('move'),
  playerId: z.string().min(1),
  seq: z.number().int().nonnegative(),
  basedOnStateVersion: z.number().int().nonnegative(),
  move: moveSchema,
});

const clientPingSchema = z.object({
  kind: z.literal('ping'),
  playerId: z.string().min(1),
  timestamp: z.number().int(),
});

const clientMessageSchema = z.discriminatedUnion('kind', [
  clientJoinSchema,
  clientRejoinSchema,
  clientSpectateSchema,
  clientLeaveSchema,
  clientMoveSchema,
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
  handNumber: z.number().int(),
  dealer: seatIndexSchema,
  winners: z.array(seatIndexSchema).nullable(),
  // Cross-hand accumulator (Spades bags); passed through without deep validation.
  aux: z.record(z.string(), z.unknown()).optional(),
});

const serverWelcomeSchema = z.object({
  kind: z.literal('welcome'),
  wireVersion: z.number().int(),
  seat: seatIndexSchema.nullable(),
  playerId: z.string(),
  stateVersion: z.number().int().nonnegative(),
  resumed: z.boolean(),
  match: matchViewSchema,
  view: z.unknown().nullable(),
});

const serverStateSchema = z.object({
  kind: z.literal('state'),
  stateVersion: z.number().int().nonnegative(),
  match: matchViewSchema,
  view: z.unknown().nullable(),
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
  ]),
  message: z.string(),
  seq: z.number().int().optional(),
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

function firstIssue(err: z.ZodError): string {
  const issue = err.issues[0];
  if (!issue) return 'schema rejection';
  const path = issue.path.length > 0 ? issue.path.join('.') : '<root>';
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
