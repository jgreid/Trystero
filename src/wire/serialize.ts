// Wire-format serialization.
//
// JSON.stringify on the way out, JSON.parse + zod schema on the way in.
// Three gates before a message reaches the reducer:
//   1. Oversize: reject before allocating a parse buffer.
//   2. JSON parse: structural validity.
//   3. Zod schema: per-message-kind shape + handshake version negotiation.
//
// All paths return a `DecodeResult` — never throw. The fuzz suite
// (tests/wire/fuzz.test.ts) enforces this for arbitrary input.

import type { ClientMessage, ServerMessage } from './types.js';
import { parseClientMessage, parseServerMessage } from './schema.js';

// Hard cap on a single wire message. A full-hand PlayerView for the busiest
// games (Hearts, 52 cards × ~80B of JSON per card) sits comfortably under
// 64KB; a single ClientMessage is much smaller still. Anything larger than
// MAX_WIRE_BYTES is almost certainly malformed or hostile, and we reject
// before parsing so we never allocate the JSON.parse buffer.
export const MAX_WIRE_BYTES = 64 * 1024;

export function encodeClient(msg: ClientMessage): string {
  return JSON.stringify(msg);
}

export function encodeServer(msg: ServerMessage): string {
  return JSON.stringify(msg);
}

export interface DecodeError {
  readonly ok: false;
  readonly code: 'parse' | 'wire-version-mismatch' | 'shape' | 'oversize';
  readonly message: string;
}

export type DecodeResult<T> = { readonly ok: true; readonly value: T } | DecodeError;

export function decodeClient(raw: string): DecodeResult<ClientMessage> {
  const pre = preDecode(raw);
  if (!pre.ok) return pre;
  const result = parseClientMessage(pre.value);
  if (!result.ok) return result;
  return { ok: true, value: result.value };
}

export function decodeServer(raw: string): DecodeResult<ServerMessage> {
  const pre = preDecode(raw);
  if (!pre.ok) return pre;
  const result = parseServerMessage(pre.value);
  if (!result.ok) return result;
  return { ok: true, value: result.value };
}

// ─── Internal ──────────────────────────────────────────────────────────────

function preDecode(raw: string): DecodeResult<unknown> {
  if (raw.length > MAX_WIRE_BYTES) {
    return {
      ok: false,
      code: 'oversize',
      message: `message exceeds ${MAX_WIRE_BYTES}B (got ${raw.length}B)`,
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e: unknown) {
    return {
      ok: false,
      code: 'parse',
      message: e instanceof Error ? e.message : 'unknown parse error',
    };
  }
  return { ok: true, value: parsed };
}
