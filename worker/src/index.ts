// Trystero lobby Worker — routes /match/:gameId/:matchId/ws to a
// per-match Durable Object. The DO owns the engine + WebSocket state.
//
// Endpoints:
//   GET  /healthz                                  → 200 ok
//   GET  /api/lobby/create-match?game=X&bots=N     → { matchId, url, game, bots }
//   GET  /match/:gameId/:matchId/ws?playerId=…     → WebSocket upgrade
//
// `bots` (0–3, default 0) reserves seats for server-side bot fill: the DO
// seats that many bots after the first human joins, so a lone browser can
// play. It rides in the returned room URL (`?bots=N`), which is what invite
// links share — every participant carries the same room config.
//
// CORS: same-origin in production (the static UI is served by Pages or a
// separate origin); we surface basic permissive CORS headers for the dev
// scenario where the UI runs on localhost:5173 talking to wrangler dev
// on 127.0.0.1:8787.

import { MatchRoom, gameDefForId, parseBotCount } from './MatchRoom.js';
import { MAX_IDENTITY_LENGTH } from '../../src/wire/types.js';

export { MatchRoom };

interface Env {
  readonly MATCH_ROOM: DurableObjectNamespace;
  /**
   * Comma-separated origin allowlist (e.g. "https://app.example,https://staging.example").
   * When set, CORS echoes only allowlisted origins and the WS upgrade rejects
   * others with 403. When UNSET, CORS is permissive ('*') and the WS path is
   * open — convenient for local `wrangler dev`, but production deployments
   * should set this to scope the service to the intended UI origin(s).
   */
  readonly ALLOWED_ORIGINS?: string;
}

const CORS_METHODS = 'GET, OPTIONS';
const CORS_ALLOW_HEADERS = 'Content-Type';

/** Parsed allowlist, or null when unconfigured (permissive dev mode). */
function allowedOrigins(env: Env): readonly string[] | null {
  const raw = env.ALLOWED_ORIGINS?.trim();
  if (!raw) return null;
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

/** Is `origin` permitted? Permissive (true) when no allowlist is configured. */
function isOriginAllowed(origin: string | null, env: Env): boolean {
  const list = allowedOrigins(env);
  if (list === null) return true;
  return origin !== null && list.includes(origin);
}

/**
 * Per-request CORS headers. With no allowlist, wildcard (dev). With an
 * allowlist, echo the request Origin only when allowlisted (plus `Vary: Origin`);
 * a disallowed origin gets no ACAO header, so the browser blocks the read.
 */
function corsHeadersFor(request: Request, env: Env): Record<string, string> {
  const base: Record<string, string> = {
    'Access-Control-Allow-Methods': CORS_METHODS,
    'Access-Control-Allow-Headers': CORS_ALLOW_HEADERS,
  };
  const list = allowedOrigins(env);
  if (list === null) {
    base['Access-Control-Allow-Origin'] = '*';
    return base;
  }
  const origin = request.headers.get('Origin');
  if (origin !== null && list.includes(origin)) {
    base['Access-Control-Allow-Origin'] = origin;
    base['Vary'] = 'Origin';
  }
  return base;
}

/** The /match/:gameId/:matchId/ws route pattern (exported so tests use one source). */
export const MATCH_PATH_RE = /^\/match\/([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_-]+)\/ws$/;

/** Parse a /match/... path into its ids, or null if it doesn't match. */
export function parseMatchPath(path: string): { gameId: string; matchId: string } | null {
  const m = path.match(MATCH_PATH_RE);
  if (m === null) return null;
  return { gameId: m[1]!, matchId: m[2]! };
}

// Per-Worker-instance rate limiter for /api/lobby/create-match.
//
// Workers' V8 isolates persist for the lifetime of an instance (typically
// minutes to hours), so a module-scoped Map provides meaningful flood
// protection against a single IP without external state. Cross-instance
// leakage is acceptable degradation for a reference deployment; production
// traffic that warrants tighter guarantees should swap this for the
// Cloudflare Rate Limiting binding (`wrangler.toml` → `[[unsafe.bindings]]`)
// or a dedicated RateLimiter DO.
const CREATE_MATCH_WINDOW_MS = 60_000;
const CREATE_MATCH_LIMIT = 10;
const createMatchHistory = new Map<string, number[]>();

function checkCreateMatchLimit(ip: string): boolean {
  const now = Date.now();
  const cutoff = now - CREATE_MATCH_WINDOW_MS;
  const history = createMatchHistory.get(ip) ?? [];
  const recent = history.filter((t) => t > cutoff);
  if (recent.length >= CREATE_MATCH_LIMIT) {
    createMatchHistory.set(ip, recent);
    return false;
  }
  recent.push(now);
  createMatchHistory.set(ip, recent);
  // Opportunistic eviction so the Map doesn't grow without bound.
  if (createMatchHistory.size > 1024) {
    for (const [k, v] of createMatchHistory) {
      if (v[v.length - 1]! <= cutoff) createMatchHistory.delete(k);
    }
  }
  return true;
}

function clientIp(request: Request): string {
  return (
    request.headers.get('CF-Connecting-IP') ??
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ??
    'unknown'
  );
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    const cors = corsHeadersFor(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    if (path === '/healthz') {
      return jsonResponse({ ok: true, ts: Date.now() }, 200, cors);
    }

    if (path === '/api/lobby/create-match') {
      return handleCreateMatch(url, request, cors);
    }

    const parsed = parseMatchPath(path);
    if (parsed !== null) {
      return handleMatchUpgrade(request, env, parsed.gameId, parsed.matchId, url, cors);
    }

    return new Response('not found', { status: 404, headers: cors });
  },
};

async function handleMatchUpgrade(
  request: Request,
  env: Env,
  gameId: string,
  matchId: string,
  url: URL,
  cors: Record<string, string>,
): Promise<Response> {
  // The WS upgrade bypasses CORS preflight, so gate the Origin here directly.
  if (!isOriginAllowed(request.headers.get('Origin'), env)) {
    return new Response('forbidden origin', { status: 403, headers: cors });
  }
  if (gameDefForId(gameId) === null) {
    return new Response(`unknown gameId: ${gameId}`, { status: 404, headers: cors });
  }
  if (request.headers.get('Upgrade') !== 'websocket') {
    return new Response('expected WebSocket upgrade', {
      status: 426,
      headers: cors,
    });
  }
  const playerId = url.searchParams.get('playerId') ?? '';
  if (!playerId) {
    return new Response('missing ?playerId=', { status: 400, headers: cors });
  }
  // The wire caps identities (v3); an id the schema would refuse can never
  // send a valid message, so don't spawn a room for it.
  if (playerId.length > MAX_IDENTITY_LENGTH) {
    return new Response('playerId too long', { status: 400, headers: cors });
  }

  const id = env.MATCH_ROOM.idFromName(`${gameId}:${matchId}`);
  const stub = env.MATCH_ROOM.get(id);

  // Forward the upgrade. The DO's fetch() consumes gameId/matchId/playerId
  // (and the bot-fill count) from query params (Workers' DO API doesn't
  // propagate path params).
  const bots = parseBotCount(url.searchParams.get('bots'));
  const forwarded = new Request(
    `https://do/match?gameId=${encodeURIComponent(gameId)}&matchId=${encodeURIComponent(
      matchId,
    )}&playerId=${encodeURIComponent(playerId)}&bots=${bots}`,
    request,
  );
  return stub.fetch(forwarded);
}

function handleCreateMatch(url: URL, request: Request, cors: Record<string, string>): Response {
  const ip = clientIp(request);
  if (!checkCreateMatchLimit(ip)) {
    return new Response('rate limited: too many match-creation requests', {
      status: 429,
      headers: {
        ...cors,
        'Retry-After': String(Math.ceil(CREATE_MATCH_WINDOW_MS / 1000)),
      },
    });
  }
  const game = url.searchParams.get('game') ?? '';
  if (gameDefForId(game) === null) {
    return new Response(`unknown game: ${game}`, { status: 404, headers: cors });
  }
  const bots = parseBotCount(url.searchParams.get('bots'));
  // Random 12-char ID. crypto.randomUUID is available in Workers; we slice
  // it for a friendlier URL. Collisions over 48 bits are extraordinarily
  // unlikely for human-scale match counts.
  const matchId = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  // Bot fill rides in the room URL so every client that shares the invite
  // carries the same config (the DO reads it once, at boot).
  const wsUrl = `${url.origin.replace(/^http/, 'ws')}/match/${game}/${matchId}/ws${
    bots > 0 ? `?bots=${bots}` : ''
  }`;
  return jsonResponse({ matchId, url: wsUrl, game, bots }, 200, cors);
}

function jsonResponse(body: unknown, status = 200, cors: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...cors },
  });
}
