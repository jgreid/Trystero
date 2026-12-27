// Lobby client — create a match against the reference Worker.
//
// The Worker exposes GET /api/lobby/create-match?game=X&bots=N, which mints
// a matchId and returns the room's WebSocket URL (bot-fill config included).
// Everything here is pure URL work except `createRemoteMatch`, which takes a
// fetch implementation so tests can stub the network.

export interface CreatedMatch {
  readonly matchId: string;
  /** The room's WebSocket URL — becomes settings.remoteUrl / the invite link. */
  readonly wsUrl: string;
}

/**
 * Normalize a user-entered lobby address into an http(s) base with no
 * trailing slash. Accepts http(s)://, ws(s):// (scheme converted), or a bare
 * host[:port] — bare localhost/127.0.0.1 get http:// (wrangler dev serves
 * plain HTTP), anything else https://. Returns null for the unusable.
 */
export function normalizeLobbyBase(input: string): string | null {
  const trimmed = input.trim();
  if (trimmed === '') return null;
  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
    const host = candidate.split('/')[0]!;
    const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1');
    candidate = `${isLocal ? 'http' : 'https'}://${candidate}`;
  }
  let u: URL;
  try {
    u = new URL(candidate);
  } catch {
    return null;
  }
  if (u.protocol === 'ws:') u.protocol = 'http:';
  else if (u.protocol === 'wss:') u.protocol = 'https:';
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  // Keep a path prefix (a Worker can be mounted under one) but never a
  // trailing slash, so createMatchUrl can append cleanly.
  const path = u.pathname.replace(/\/+$/, '');
  return `${u.origin}${path}`;
}

/** The create-match endpoint URL for a normalized base. */
export function createMatchUrl(base: string, gameId: string, bots: number, seats?: number, rules?: string): string {
  return `${base}/api/lobby/create-match?game=${encodeURIComponent(gameId)}&bots=${bots}${seats !== undefined ? `&seats=${seats}` : ''}${rules !== undefined && rules !== '' ? `&rules=${encodeURIComponent(rules)}` : ''}`;
}

/**
 * Ask the lobby Worker for a fresh match. Throws with a human-readable
 * message on network failure, HTTP error, or a malformed response body.
 */
export async function createRemoteMatch(
  lobbyBase: string,
  gameId: string,
  bots: number,
  fetchImpl: typeof fetch = fetch,
  /** The table size, for a game played at more than one (absent: the game's own). */
  seats?: number,
  /** The table's house rules where they are not the game's own (`encodeHouseRules`); absent or empty: the game as shipped. */
  rules?: string,
): Promise<CreatedMatch> {
  const base = normalizeLobbyBase(lobbyBase);
  if (base === null) {
    throw new Error(`invalid lobby server address: "${lobbyBase}"`);
  }
  const res = await fetchImpl(createMatchUrl(base, gameId, bots, seats, rules));
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`create-match failed (${res.status}): ${body || res.statusText}`);
  }
  const data: unknown = await res.json();
  if (typeof data !== 'object' || data === null) {
    throw new Error('create-match: malformed response');
  }
  const { matchId, url } = data as { matchId?: unknown; url?: unknown };
  if (typeof matchId !== 'string' || typeof url !== 'string') {
    throw new Error('create-match: malformed response');
  }
  return { matchId, wsUrl: url };
}

/**
 * The lobby a room URL was minted by: the Worker that serves the room also
 * serves create-match, so its origin (ws → http) is the lobby base. Null for
 * an unparseable URL. Used by "Play again" when Settings has no lobby set.
 */
export function lobbyBaseForRoom(roomUrl: string): string | null {
  let u: URL;
  try {
    u = new URL(roomUrl.trim());
  } catch {
    return null;
  }
  if (u.protocol === 'ws:') u.protocol = 'http:';
  else if (u.protocol === 'wss:') u.protocol = 'https:';
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
  return u.origin;
}

/**
 * The bot-seat count a room was created with (the `bots` param create-match
 * echoes into the URL); 0 when absent or unreadable. Mirrors the Worker's
 * `parseBotCount` clamp to 0–5.
 */
export function botCountFromRoomUrl(roomUrl: string): number {
  let raw: string | null;
  try {
    raw = new URL(roomUrl.trim()).searchParams.get('bots');
  } catch {
    return 0;
  }
  if (raw === null || raw === '') return 0;
  const n = Number(raw);
  if (!Number.isInteger(n)) return 0;
  return Math.max(0, Math.min(5, n));
}

/**
 * The table size a room was created with (the `seats` param create-match
 * echoes into the URL), or undefined for the game's own size.
 */
export function seatsFromRoomUrl(roomUrl: string): number | undefined {
  try {
    const raw = new URL(roomUrl.trim()).searchParams.get('seats');
    const n = Number(raw);
    return raw !== null && Number.isInteger(n) && n >= 3 && n <= 6 ? n : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The house rules a room was created with (the `rules` param create-match
 * echoes into the URL), as `encodeHouseRules` writes them; undefined for the
 * game as shipped. What the table is waiting to play: once a hand is dealt
 * the match view says what the server holds.
 */
export function rulesFromRoomUrl(roomUrl: string): string | undefined {
  try {
    const raw = new URL(roomUrl.trim()).searchParams.get('rules');
    return raw !== null && raw !== '' ? raw : undefined;
  } catch {
    return undefined;
  }
}

// The text `rules` takes, for a caller that loads this module only when a table is made.
export { encodeHouseRules } from '../../core/houseRulesText.js';
