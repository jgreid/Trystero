// Trystero lobby Worker — routes /match/:gameId/:matchId/ws to a
// per-match Durable Object. The DO owns the engine + WebSocket state.
//
// Endpoints:
//   GET  /healthz                          → 200 ok
//   GET  /api/lobby/create-match?game=X    → { matchId, url } (server-suggested)
//   GET  /match/:gameId/:matchId/ws        → WebSocket upgrade
//
// CORS: same-origin in production (the static UI is served by Pages or a
// separate origin); we surface basic permissive CORS headers for the dev
// scenario where the UI runs on localhost:5173 talking to wrangler dev
// on 127.0.0.1:8787.

import { MatchRoom, gameDefForId } from './MatchRoom.js';

export { MatchRoom };

interface Env {
  readonly MATCH_ROOM: DurableObjectNamespace;
}

const corsHeaders: HeadersInit = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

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

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (path === '/healthz') {
      return jsonResponse({ ok: true, ts: Date.now() });
    }

    if (path === '/api/lobby/create-match') {
      return handleCreateMatch(url, request);
    }

    const match = path.match(/^\/match\/([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_-]+)\/ws$/);
    if (match !== null) {
      const [, gameId, matchId] = match as [string, string, string];
      return handleMatchUpgrade(request, env, gameId, matchId, url);
    }

    return new Response('not found', { status: 404, headers: corsHeaders });
  },
};

async function handleMatchUpgrade(
  request: Request,
  env: Env,
  gameId: string,
  matchId: string,
  url: URL,
): Promise<Response> {
  if (gameDefForId(gameId) === null) {
    return new Response(`unknown gameId: ${gameId}`, { status: 404, headers: corsHeaders });
  }
  if (request.headers.get('Upgrade') !== 'websocket') {
    return new Response('expected WebSocket upgrade', {
      status: 426,
      headers: corsHeaders,
    });
  }
  const playerId = url.searchParams.get('playerId') ?? '';
  if (!playerId) {
    return new Response('missing ?playerId=', { status: 400, headers: corsHeaders });
  }

  const id = env.MATCH_ROOM.idFromName(`${gameId}:${matchId}`);
  const stub = env.MATCH_ROOM.get(id);

  // Forward the upgrade. The DO's fetch() consumes gameId/matchId/playerId
  // from query params (Workers' DO API doesn't propagate path params).
  const forwarded = new Request(
    `https://do/match?gameId=${encodeURIComponent(gameId)}&matchId=${encodeURIComponent(
      matchId,
    )}&playerId=${encodeURIComponent(playerId)}`,
    request,
  );
  return stub.fetch(forwarded);
}

function handleCreateMatch(url: URL, request: Request): Response {
  const ip = clientIp(request);
  if (!checkCreateMatchLimit(ip)) {
    return new Response('rate limited: too many match-creation requests', {
      status: 429,
      headers: {
        ...corsHeaders,
        'Retry-After': String(Math.ceil(CREATE_MATCH_WINDOW_MS / 1000)),
      },
    });
  }
  const game = url.searchParams.get('game') ?? '';
  if (gameDefForId(game) === null) {
    return new Response(`unknown game: ${game}`, { status: 404, headers: corsHeaders });
  }
  // Random 12-char ID. crypto.randomUUID is available in Workers; we slice
  // it for a friendlier URL. Collisions over 48 bits are extraordinarily
  // unlikely for human-scale match counts.
  const matchId = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  const wsUrl = `${url.origin.replace(/^http/, 'ws')}/match/${game}/${matchId}/ws`;
  return jsonResponse({ matchId, url: wsUrl });
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders },
  });
}
