// Per-room player identity (V3_HARDENING_PLAN B7).
//
// The server knows a seated player only by `playerId`, so the id decides
// whether reopening an invite reclaims the seat or bounces `table-full`. It
// used to live in sessionStorage — one id per tab — so an invite reopened from
// a messaging app (a new tab) was a stranger while the old seat stayed bound.
// Now it is keyed per room in localStorage (`trystero:identity:<room>`): any tab
// of this browser that opens the same room is the same player and `rejoin`s
// its seat, while a different room still gets a fresh id. Two tabs on one room
// are one player (the second socket supersedes the first); a second player on
// the same machine needs another browser profile or a private window.
//
// Ids are minted with `crypto.randomUUID()` (122 random bits; the old
// `Math.random` ids had ~41), within the wire's MAX_IDENTITY_LENGTH. A tab that
// still holds a pre-3.0 sessionStorage id adopts it for its room, so a page
// reloaded across the upgrade keeps its seat. Storage that throws (private
// modes, blocked site data) degrades to an in-memory id for this page.

import { MAX_IDENTITY_LENGTH } from '../../wire/types.js';

export const IDENTITY_KEY_PREFIX = 'trystero:identity:';
/** The pre-3.0 per-tab key, adopted once per room when present. */
export const LEGACY_SESSION_KEY = 'trystero:playerId';

/**
 * The storage key for a room: its URL without query or fragment, so the
 * `?bots=N` the lobby echoes into the URL (or a playerId a caller appended)
 * never splits one room into two identities.
 */
export function roomIdentityKey(roomUrl: string): string {
  const trimmed = roomUrl.trim();
  try {
    const u = new URL(trimmed);
    return `${IDENTITY_KEY_PREFIX}${u.origin}${u.pathname}`;
  } catch {
    return `${IDENTITY_KEY_PREFIX}${trimmed}`;
  }
}

/** A fresh player id: `p-` + a UUID where the platform has one. */
export function mintPlayerId(): string {
  const c = (globalThis as { crypto?: typeof globalThis.crypto }).crypto;
  if (c && typeof c.randomUUID === 'function') return `p-${c.randomUUID()}`;
  if (c && typeof c.getRandomValues === 'function') {
    const words = c.getRandomValues(new Uint32Array(4));
    return `p-${Array.from(words, (w) => w.toString(16).padStart(8, '0')).join('')}`;
  }
  // No Web Crypto at all (very old runtimes): still unique enough per room.
  return `p-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

const isUsable = (id: string | null): id is string =>
  id !== null && id.length > 0 && id.length <= MAX_IDENTITY_LENGTH;

const memory = new Map<string, string>();

interface IdentityStores {
  readonly local?: Pick<Storage, 'getItem' | 'setItem'> | null;
  readonly session?: Pick<Storage, 'getItem'> | null;
  readonly mint?: () => string;
}

function defaultStores(): IdentityStores {
  if (typeof window === 'undefined') return {};
  let local: Storage | null = null;
  let session: Storage | null = null;
  try {
    local = window.localStorage;
  } catch {
    /* blocked */
  }
  try {
    session = window.sessionStorage;
  } catch {
    /* blocked */
  }
  return { local, session };
}

/**
 * This browser's player id for `roomUrl`: the stored one, else the tab's
 * pre-3.0 session id, else a freshly minted one — written back so every later
 * tab on this room reads the same.
 */
export function playerIdForRoom(roomUrl: string, stores: IdentityStores = defaultStores()): string {
  const key = roomIdentityKey(roomUrl);
  const read = (s: Pick<Storage, 'getItem'> | null | undefined, k: string): string | null => {
    try {
      return s?.getItem(k) ?? null;
    } catch {
      return null;
    }
  };
  const stored = read(stores.local, key);
  if (isUsable(stored)) return stored;
  const cached = memory.get(key);
  if (cached !== undefined) return cached;
  const legacy = read(stores.session, LEGACY_SESSION_KEY);
  const id = isUsable(legacy) ? legacy : (stores.mint ?? mintPlayerId)();
  memory.set(key, id);
  try {
    stores.local?.setItem(key, id);
  } catch {
    /* quota / blocked: the in-memory copy serves this page */
  }
  return id;
}
