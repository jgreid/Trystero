// Wire-format serialization.
//
// Plain JSON.stringify / JSON.parse, wrapped with version checking and basic
// shape validation. We don't (yet) ship a schema validator (zod / typebox)
// because the wire types are small and stable; if/when this grows we can
// drop a real validator in here without touching call sites.

import { WIRE_VERSION } from './types.js';
import type { ClientMessage, ServerMessage } from './types.js';

export function encodeClient(msg: ClientMessage): string {
  return JSON.stringify(msg);
}

export function encodeServer(msg: ServerMessage): string {
  return JSON.stringify(msg);
}

export interface DecodeError {
  readonly ok: false;
  readonly code: 'parse' | 'wire-version-mismatch' | 'shape';
  readonly message: string;
}

export type DecodeResult<T> = { readonly ok: true; readonly value: T } | DecodeError;

export function decodeClient(raw: string): DecodeResult<ClientMessage> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e: unknown) {
    return { ok: false, code: 'parse', message: e instanceof Error ? e.message : 'unknown parse error' };
  }
  if (!isObject(parsed) || typeof (parsed as { kind?: unknown }).kind !== 'string') {
    return { ok: false, code: 'shape', message: 'missing or invalid "kind"' };
  }
  const m = parsed as { kind: string; wireVersion?: unknown };
  // `join` messages carry the version negotiation. Other client messages
  // assume the version was checked at handshake time.
  if (m.kind === 'join') {
    if (m.wireVersion !== WIRE_VERSION) {
      return {
        ok: false,
        code: 'wire-version-mismatch',
        message: `expected wireVersion=${WIRE_VERSION}, got ${String(m.wireVersion)}`,
      };
    }
  }
  return { ok: true, value: parsed as unknown as ClientMessage };
}

export function decodeServer(raw: string): DecodeResult<ServerMessage> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (e: unknown) {
    return { ok: false, code: 'parse', message: e instanceof Error ? e.message : 'unknown parse error' };
  }
  if (!isObject(parsed) || typeof (parsed as { kind?: unknown }).kind !== 'string') {
    return { ok: false, code: 'shape', message: 'missing or invalid "kind"' };
  }
  const m = parsed as { kind: string; wireVersion?: unknown };
  if (m.kind === 'welcome') {
    if (m.wireVersion !== WIRE_VERSION) {
      return {
        ok: false,
        code: 'wire-version-mismatch',
        message: `expected wireVersion=${WIRE_VERSION}, got ${String(m.wireVersion)}`,
      };
    }
  }
  return { ok: true, value: parsed as unknown as ServerMessage };
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
