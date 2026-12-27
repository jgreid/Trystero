// Trystero lobby Worker — routes /match/:gameId/:matchId/ws to a
// per-match Durable Object. The DO owns the engine + WebSocket state.
// index.ts, the entry module, re-exports only the handler and the DO classes.
//
// Endpoints:
//   GET  /healthz                                  → 200 { ok, version, sha, ts }
//   GET  /api/lobby/create-match?game=X&bots=N[&seats=S][&rules=R] → { matchId, url, game, bots }
//   GET  /match/:gameId/:matchId/ws?playerId=…     → WebSocket upgrade
//   POST /admin/purge?game=X&match=Y               → 204 (Bearer ADMIN_TOKEN; absent without it)
//   POST /api/feedback                             → 204 (a tester's thumbs up/down, src/wire/feedback.ts)
//   GET  /admin/feedback[?format=csv][&game=X]     → summary + entries, or CSV (Bearer ADMIN_TOKEN)
//   DELETE /admin/feedback                         → 204, every entry gone (Bearer ADMIN_TOKEN)
//   POST /api/errors                               → 204 (a browser's anonymous error report, src/wire/errorReport.ts)
//   GET  /admin/errors                             → the distinct breaks, most recent first (Bearer ADMIN_TOKEN)
//   DELETE /admin/errors                           → 204, every report gone (Bearer ADMIN_TOKEN)
//   POST /api/daily/leagues                        → { code } (start a friends board, src/wire/dailyLeague.ts)
//   POST /api/daily/leagues/:code/results          → 204 (a day's first, scored result; also for a repeat: the first stands)
//   GET  /api/daily/leagues/:code?day=D&me=T[&game=G] → LeagueStandings (names only until T has played D; G: a daily hand's table)
//   POST /api/regulars/match                       → a regular's closing line, notebook and greetings (regulars.ts; needs ANTHROPIC_API_KEY)
//   POST /api/regulars/move                        → { card }, the Claude seat's card (regulars.ts)
//
// `bots` (0–5, default 0; at most the other seats) reserves seats for server-side bot fill: the DO
// seats that many bots after the first human joins, so a lone browser can
// play. It rides in the returned room URL (`?bots=N`), which is what invite
// links share — every participant carries the same room config.
// `rules` names the house rules the table plays where they are not the
// game's own (`rules=madeFive`, a rule switched off with a minus; ids the
// game does not declare are dropped). It rides in the room URL the same way,
// and every seat sees the rules in force on its match view.
//
// Origins (D2): the Worker serves only the UI origins in ALLOWED_ORIGINS —
// CORS echoes an allowlisted Origin and the WebSocket upgrade refuses any
// other with 403. With no allowlist it FAILS CLOSED (no CORS grant, every
// upgrade 403) unless DEV_MODE=1, which `npm run worker:dev` sets for
// `wrangler dev`: then CORS is '*' and any origin may connect.
//
// Issued rooms (D3): a room exists only once create-match has issued it —
// the Worker asks the room's Durable Object to write an `issued` marker, and
// a DO without a marker or a saved match refuses to boot (404). So a typo'd
// or scripted /match/…/ws URL cannot spawn a Durable Object, an alarm and a
// 24-hour record. DEV_MODE also admits ad-hoc rooms (a room URL typed by
// hand against `wrangler dev`). create-match and the upgrade route are both
// rate-limited per IP.
//
// Feedback: the hand summary's "how was that hand?" thumbs post here from an
// allowlisted origin (rate-limited per IP, body capped, validated by
// parseFeedback), and the FeedbackLog Durable Object keeps them. Reading them
// back needs ADMIN_TOKEN, like purge; the UI's `?feedback` page does that
// read for Jeff (docs/RUNBOOK.md "Playtest feedback").
//
// Friends boards: the daily Bridge board's private leaderboards, one
// DailyLeague Durable Object per board code. Same origin allowlist, a per-IP
// rate limit and a body cap; the shapes and their validation are shared with
// the UI in src/wire/dailyLeague.ts.
//
// Logs (D6): one structured line per create-match and per upgrade (see
// log.ts); the room logs sockets and handshakes. docs/RUNBOOK.md reads them.

import { MatchRoom, parseBotCount, parseRules, parseSeats } from './MatchRoom.js';
import { FeedbackLog } from './FeedbackLog.js';
import { DailyLeague } from './DailyLeague.js';
import {
  LEAGUE_CODE_RE,
  MAX_LEAGUE_BODY_BYTES,
  dayAcceptable,
  isLeagueGame,
  leagueCode,
  parseLeagueCreate,
  parseLeagueResult,
} from '../../src/wire/dailyLeague.js';
import {
  MAX_FEEDBACK_BODY_BYTES,
  feedbackCsv,
  parseFeedback,
  summarizeFeedback,
  type FeedbackEntry,
} from '../../src/wire/feedback.js';
import { MAX_ERROR_BODY_BYTES, parseErrorReport, type ErrorGroup } from '../../src/wire/errorReport.js';
import { gameById } from '../../src/games/index.js';
import { MAX_IDENTITY_LENGTH } from '../../src/wire/types.js';
import { logEvent, playerTag } from './log.js';
import { SpendMeter } from './SpendMeter.js';
import { handleRegulars, type RegularsEnv } from './regulars.js';

export { MatchRoom, FeedbackLog, DailyLeague, SpendMeter };

export interface Env extends RegularsEnv {
  readonly MATCH_ROOM: DurableObjectNamespace;
  /** The playtest feedback store (FeedbackLog.ts). Unbound, the feedback routes 404. */
  readonly FEEDBACK_LOG?: DurableObjectNamespace;
  /** Friends boards for the daily Bridge board (DailyLeague.ts). Unbound, the league routes 404. */
  readonly DAILY_LEAGUE?: DurableObjectNamespace;
  /**
   * Comma-separated origin allowlist (e.g. "https://app.example,https://staging.example").
   * CORS echoes only allowlisted origins and the WS upgrade rejects others
   * with 403. Unset means NOTHING is allowed, unless DEV_MODE is on.
   */
  readonly ALLOWED_ORIGINS?: string;
  /**
   * "1" for local development (`npm run worker:dev`): any origin, and ad-hoc
   * rooms that create-match never issued. Never set on a deployment.
   */
  readonly DEV_MODE?: string;
  /**
   * "0" seats the rule-based Tactician at every game. Unset, a room seats
   * the bot its game recommends to a player alone (src/server/serverBots.ts):
   * the Forecaster (1–17 ms of CPU a decision at the median, up to ~300), and
   * at Bridge the Strategist over the DDS solver (20–250 ms a card). Either
   * is more than a Workers Free invocation is allowed.
   */
  readonly BOT_SEARCH?: string;
  /** Build identity for /healthz, passed by deploy.yml with `--var`. */
  readonly APP_VERSION?: string;
  readonly GIT_SHA?: string;
  /** Bearer token for /admin/purge and reading /admin/feedback. Unset (the default) disables both. */
  readonly ADMIN_TOKEN?: string;
}

export const isDevMode = (env: { readonly DEV_MODE?: string }): boolean => env.DEV_MODE === '1';

const CORS_METHODS = 'GET, POST, DELETE, OPTIONS';
// Authorization: the `?feedback` page reads /admin/feedback with the admin token.
const CORS_ALLOW_HEADERS = 'Content-Type, Authorization';

/**
 * The origin policy: a list of allowed origins, '*' (DEV_MODE with no list),
 * or an empty list — unconfigured, fail closed. An explicit list wins over
 * DEV_MODE, so a dev Worker can still be scoped.
 */
function allowedOrigins(env: Env): readonly string[] | '*' {
  const raw = env.ALLOWED_ORIGINS?.trim();
  if (raw) return raw.split(',').map((s) => s.trim()).filter(Boolean);
  return isDevMode(env) ? '*' : [];
}

/** Is `origin` permitted? */
export function isOriginAllowed(origin: string | null, env: Env): boolean {
  const list = allowedOrigins(env);
  if (list === '*') return true;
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
  if (list === '*') {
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

// Per-Worker-instance, per-IP rate limits for create-match and the upgrade.
//
// Workers' V8 isolates persist for the lifetime of an instance (typically
// minutes to hours), so a module-scoped Map provides meaningful flood
// protection against a single IP without external state. Cross-instance
// leakage is acceptable degradation for a reference deployment; production
// traffic that warrants tighter guarantees should swap this for the
// Cloudflare Rate Limiting binding or a dedicated RateLimiter DO.
export class RateLimiter {
  private readonly history = new Map<string, number[]>();
  constructor(
    readonly limit: number,
    readonly windowMs: number,
  ) {}

  /** Record a hit for `key`; false when it is over the limit (the hit is not counted). */
  hit(key: string, now: number = Date.now()): boolean {
    const cutoff = now - this.windowMs;
    const recent = (this.history.get(key) ?? []).filter((t) => t > cutoff);
    if (recent.length >= this.limit) {
      this.history.set(key, recent);
      return false;
    }
    recent.push(now);
    this.history.set(key, recent);
    // Opportunistic eviction so the Map doesn't grow without bound.
    if (this.history.size > 1024) {
      for (const [k, v] of this.history) {
        if (v[v.length - 1]! <= cutoff) this.history.delete(k);
      }
    }
    return true;
  }

  reset(): void {
    this.history.clear();
  }
}

const CREATE_MATCH_WINDOW_MS = 60_000;
export const CREATE_MATCH_LIMIT = 10;
/**
 * Upgrades per IP and room per minute. Generous: a table behind one NAT (four
 * players, a few spectators, reconnect loops capped at one try per 15 s)
 * stays far below it; a script hammering one room URL does not.
 */
export const UPGRADE_LIMIT = 60;
const UPGRADE_WINDOW_MS = 60_000;
export const createMatchLimiter = new RateLimiter(CREATE_MATCH_LIMIT, CREATE_MATCH_WINDOW_MS);
export const upgradeLimiter = new RateLimiter(UPGRADE_LIMIT, UPGRADE_WINDOW_MS);
/** Feedback posts per IP per minute: a thumb and a note per hand is two; a household is a few. */
export const FEEDBACK_LIMIT = 20;
export const feedbackLimiter = new RateLimiter(FEEDBACK_LIMIT, 60_000);
/** Friends-board requests per IP per minute: a page load reads one board, a play posts one result. */
export const LEAGUE_LIMIT = 30;
export const leagueLimiter = new RateLimiter(LEAGUE_LIMIT, 60_000);
/**
 * Regulars' calls per IP per minute. A match ends with one; the Claude seat
 * plays a card every few seconds, about 13 a hand.
 */
export const REGULARS_LIMIT = 40;
export const regularsLimiter = new RateLimiter(REGULARS_LIMIT, 60_000);
/** The /api/daily/leagues[/:code[/results]] route pattern. */
export const LEAGUE_PATH_RE = /^\/api\/daily\/leagues(?:\/([^/]+)(\/results)?)?$/;

/** The one FeedbackLog instance's name. */
export const FEEDBACK_LOG_NAME = 'feedback';
/** The FeedbackLog instance that keeps the error reports (its own storage). */
export const ERROR_LOG_NAME = 'errors';
/**
 * Error reports per IP per minute. A page sends at most five in its life
 * (src/ui/data/errorReports.ts); a household behind one address is a few pages.
 */
export const ERROR_REPORT_LIMIT = 20;
export const errorReportLimiter = new RateLimiter(ERROR_REPORT_LIMIT, 60_000);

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
      return jsonResponse(
        { ok: true, version: env.APP_VERSION ?? 'dev', sha: env.GIT_SHA ?? 'unknown', ts: Date.now() },
        200,
        cors,
      );
    }

    if (path === '/api/lobby/create-match') {
      return handleCreateMatch(url, request, env, cors);
    }

    if (path === '/admin/purge') {
      return handlePurge(url, request, env);
    }

    if (path === '/api/feedback') {
      return handleFeedback(request, env, cors);
    }

    if (path === '/admin/feedback') {
      return handleFeedbackAdmin(url, request, env, cors);
    }

    if (path === '/api/errors') {
      return handleErrorReport(request, env, cors);
    }

    if (path === '/admin/errors') {
      return handleErrorAdmin(request, env, cors);
    }

    if (path === '/api/regulars/match' || path === '/api/regulars/move') {
      const client = clientIp(request);
      return handleRegulars(request, env, path.endsWith('/match') ? 'match' : 'move', {
        originAllowed: isOriginAllowed(request.headers.get('Origin'), env),
        // Only a request that could go on to a call counts against the limit.
        withinRate: request.method !== 'POST' || regularsLimiter.hit(client),
        client,
        cors,
      });
    }

    const league = LEAGUE_PATH_RE.exec(path);
    if (league !== null) {
      return handleLeague(request, env, cors, league[1], league[2] !== undefined, url);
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
  const response = await upgradeOutcome(request, env, gameId, matchId, url, cors);
  // One line per upgrade attempt, whatever happened: the first thing to read
  // when "a friend couldn't join" (docs/RUNBOOK.md).
  const playerId = url.searchParams.get('playerId') ?? '';
  logEvent('upgrade', {
    ray: request.headers.get('CF-Ray'),
    room: `${gameId}:${matchId}`,
    player: playerId === '' ? null : playerTag(playerId),
    origin: request.headers.get('Origin'),
    status: response.status,
  });
  return response;
}

async function upgradeOutcome(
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
  // Per IP *and* room: a reconnect storm on one table (the two-tab loop the
  // browser now refuses to run, R1) must not lock a household out of every
  // other table for the rest of the minute.
  if (!upgradeLimiter.hit(`${clientIp(request)} ${gameId}:${matchId}`)) {
    return new Response('rate limited: too many connection attempts', {
      status: 429,
      headers: { ...cors, 'Retry-After': String(Math.ceil(UPGRADE_WINDOW_MS / 1000)) },
    });
  }
  if (gameById(gameId) === null) {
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
  const seats = parseSeats(gameId, url.searchParams.get('seats'));
  const rules = parseRules(gameId, url.searchParams.get('rules'));
  const seatsParam = `${seats !== undefined ? `&seats=${seats}` : ''}${rules !== undefined ? `&rules=${encodeURIComponent(rules)}` : ''}`;
  // `role=spectator` puts the socket on the room's spectator allowance (D5).
  const role = url.searchParams.get('role') === 'spectator' ? '&role=spectator' : '';
  const forwarded = new Request(
    `https://do/match?gameId=${encodeURIComponent(gameId)}&matchId=${encodeURIComponent(
      matchId,
    )}&playerId=${encodeURIComponent(playerId)}&bots=${bots}${seatsParam}${role}`,
    request,
  );
  return stub.fetch(forwarded);
}

async function handleCreateMatch(
  url: URL,
  request: Request,
  env: Env,
  cors: Record<string, string>,
): Promise<Response> {
  const ip = clientIp(request);
  if (!createMatchLimiter.hit(ip)) {
    logEvent('create-match', { ray: request.headers.get('CF-Ray'), status: 429 });
    return new Response('rate limited: too many match-creation requests', {
      status: 429,
      headers: {
        ...cors,
        'Retry-After': String(Math.ceil(CREATE_MATCH_WINDOW_MS / 1000)),
      },
    });
  }
  const game = url.searchParams.get('game') ?? '';
  if (gameById(game) === null) {
    return new Response(`unknown game: ${game}`, { status: 404, headers: cors });
  }
  // `seats`: the table size, for a game that offers others (Oh Hell at six). The bots fill what the friends leave.
  const seats = parseSeats(game, url.searchParams.get('seats'));
  const players = seats ?? gameById(game)?.seatCount ?? 4;
  // `rules`: the house rules the table plays, where they are not the game's own. Every seat is told them (the match view).
  const rules = parseRules(game, url.searchParams.get('rules'));
  const bots = Math.min(parseBotCount(url.searchParams.get('bots')), players - 1);
  // Random 12-char ID. crypto.randomUUID is available in Workers; we slice
  // it for a friendlier URL. Collisions over 48 bits are extraordinarily
  // unlikely for human-scale match counts.
  const matchId = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  // Issue the room (D3): its Durable Object records that it exists, with the
  // bot count, before anyone can connect to it.
  const stub = env.MATCH_ROOM.get(env.MATCH_ROOM.idFromName(`${game}:${matchId}`));
  const issued = await stub.fetch(
    new Request(
      `https://do/issue?gameId=${encodeURIComponent(game)}&matchId=${encodeURIComponent(matchId)}&bots=${bots}${seats !== undefined ? `&seats=${seats}` : ''}${rules !== undefined ? `&rules=${encodeURIComponent(rules)}` : ''}`,
      { method: 'POST' },
    ),
  );
  if (!issued.ok) {
    logEvent('create-match', { ray: request.headers.get('CF-Ray'), room: `${game}:${matchId}`, status: 500 });
    return new Response('could not create the room', { status: 500, headers: cors });
  }
  logEvent('create-match', {
    ray: request.headers.get('CF-Ray'),
    room: `${game}:${matchId}`,
    bots,
    origin: request.headers.get('Origin'),
    status: 200,
  });
  // Bot fill rides in the room URL so every client that shares the invite
  // carries the same config (the issued marker is what the DO trusts).
  const query = [
    ...(bots > 0 ? [`bots=${bots}`] : []),
    ...(seats !== undefined ? [`seats=${seats}`] : []),
    ...(rules !== undefined ? [`rules=${encodeURIComponent(rules)}`] : []),
  ];
  const wsUrl = `${url.origin.replace(/^http/, 'ws')}/match/${game}/${matchId}/ws${
    query.length > 0 ? `?${query.join('&')}` : ''
  }`;
  return jsonResponse({ matchId, url: wsUrl, game, bots, ...(seats !== undefined ? { seats } : {}), ...(rules !== undefined ? { rules } : {}) }, 200, cors);
}

/**
 * Forget a room now (docs/RUNBOOK.md): its Durable Object closes every socket,
 * drops the live match and deletes its record and issued marker, so its URL
 * is dead. Exists only when ADMIN_TOKEN is set, and needs it as a Bearer token.
 */
async function handlePurge(url: URL, request: Request, env: Env): Promise<Response> {
  const token = env.ADMIN_TOKEN;
  if (!token) return new Response('not found', { status: 404 });
  if (request.method !== 'POST') return new Response('method not allowed', { status: 405 });
  if (!timingSafeEqual(request.headers.get('Authorization') ?? '', `Bearer ${token}`)) {
    logEvent('purge', { ray: request.headers.get('CF-Ray'), status: 401 });
    return new Response('unauthorized', { status: 401 });
  }
  const game = url.searchParams.get('game') ?? '';
  const match = url.searchParams.get('match') ?? '';
  if (gameById(game) === null || !/^[a-zA-Z0-9_-]+$/.test(match)) {
    return new Response('bad room', { status: 400 });
  }
  const stub = env.MATCH_ROOM.get(env.MATCH_ROOM.idFromName(`${game}:${match}`));
  const res = await stub.fetch(new Request('https://do/purge', { method: 'POST' }));
  logEvent('purge', { ray: request.headers.get('CF-Ray'), room: `${game}:${match}`, status: res.status });
  return new Response(null, { status: res.ok ? 204 : 500 });
}

/** Store one tester's feedback (src/wire/feedback.ts) in the FeedbackLog. */
async function handleFeedback(request: Request, env: Env, cors: Record<string, string>): Promise<Response> {
  const store = env.FEEDBACK_LOG;
  if (store === undefined) return new Response('not found', { status: 404, headers: cors });
  if (request.method !== 'POST') return new Response('method not allowed', { status: 405, headers: cors });
  // A browser always sends Origin on a cross-origin POST; only the UI's may write.
  if (!isOriginAllowed(request.headers.get('Origin'), env)) {
    return new Response('forbidden origin', { status: 403, headers: cors });
  }
  if (!feedbackLimiter.hit(clientIp(request))) {
    return new Response('rate limited', { status: 429, headers: { ...cors, 'Retry-After': '60' } });
  }
  const declared = Number(request.headers.get('Content-Length') ?? 0);
  if (declared > MAX_FEEDBACK_BODY_BYTES) return new Response('too large', { status: 413, headers: cors });
  const text = await request.text();
  if (text.length > MAX_FEEDBACK_BODY_BYTES) return new Response('too large', { status: 413, headers: cors });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return new Response('bad json', { status: 400, headers: cors });
  }
  const parsed = parseFeedback(body);
  if (!parsed.ok) return new Response(parsed.error, { status: 400, headers: cors });
  if (gameById(parsed.value.game) === null) return new Response('unknown game', { status: 400, headers: cors });
  const stub = store.get(store.idFromName(FEEDBACK_LOG_NAME));
  const res = await stub.fetch(
    new Request('https://do/add', { method: 'POST', body: JSON.stringify(parsed.value) }),
  );
  logEvent('feedback', {
    ray: request.headers.get('CF-Ray'),
    game: parsed.value.game,
    kind: parsed.value.kind,
    verdict: parsed.value.verdict,
    note: parsed.value.comment !== undefined,
    status: res.status,
  });
  return new Response(null, { status: res.ok ? 204 : res.status, headers: cors });
}

/**
 * Store one browser's error report (src/wire/errorReport.ts). The same gates
 * as feedback: the UI's origin, a rate limit per address, a small body. The
 * address is used for the rate limit and goes no further: nothing about who
 * sent a report is stored or logged.
 */
async function handleErrorReport(request: Request, env: Env, cors: Record<string, string>): Promise<Response> {
  const store = env.FEEDBACK_LOG;
  if (store === undefined) return new Response('not found', { status: 404, headers: cors });
  if (request.method !== 'POST') return new Response('method not allowed', { status: 405, headers: cors });
  if (!isOriginAllowed(request.headers.get('Origin'), env)) {
    return new Response('forbidden origin', { status: 403, headers: cors });
  }
  if (!errorReportLimiter.hit(clientIp(request))) {
    return new Response('rate limited', { status: 429, headers: { ...cors, 'Retry-After': '60' } });
  }
  const declared = Number(request.headers.get('Content-Length') ?? 0);
  if (declared > MAX_ERROR_BODY_BYTES) return new Response('too large', { status: 413, headers: cors });
  const text = await request.text();
  if (text.length > MAX_ERROR_BODY_BYTES) return new Response('too large', { status: 413, headers: cors });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return new Response('bad json', { status: 400, headers: cors });
  }
  const parsed = parseErrorReport(body);
  if (!parsed.ok) return new Response(parsed.error, { status: 400, headers: cors });
  const stub = store.get(store.idFromName(ERROR_LOG_NAME));
  const res = await stub.fetch(new Request('https://do/error', { method: 'POST', body: JSON.stringify(parsed.value) }));
  logEvent('error-report', { kind: parsed.value.kind, build: parsed.value.build, where: parsed.value.where, status: res.status });
  return new Response(null, { status: res.ok ? 204 : res.status, headers: cors });
}

/** Read the error reports back (GET: the distinct breaks, most recent first) or clear them (DELETE). Bearer ADMIN_TOKEN, like feedback. */
async function handleErrorAdmin(request: Request, env: Env, cors: Record<string, string>): Promise<Response> {
  const token = env.ADMIN_TOKEN;
  const store = env.FEEDBACK_LOG;
  if (!token || store === undefined) return new Response('not found', { status: 404, headers: cors });
  if (request.method !== 'GET' && request.method !== 'DELETE') {
    return new Response('method not allowed', { status: 405, headers: cors });
  }
  if (!timingSafeEqual(request.headers.get('Authorization') ?? '', `Bearer ${token}`)) {
    logEvent('error-admin', { ray: request.headers.get('CF-Ray'), status: 401 });
    return new Response('unauthorized', { status: 401, headers: cors });
  }
  const stub = store.get(store.idFromName(ERROR_LOG_NAME));
  if (request.method === 'DELETE') {
    const res = await stub.fetch(new Request('https://do/clear', { method: 'POST' }));
    logEvent('error-admin', { ray: request.headers.get('CF-Ray'), action: 'clear', status: res.status });
    return new Response(null, { status: res.ok ? 204 : 500, headers: cors });
  }
  const res = await stub.fetch(new Request('https://do/errors'));
  if (!res.ok) return new Response('could not read the error reports', { status: 500, headers: cors });
  const groups = (await res.json()) as ErrorGroup[];
  return jsonResponse({ total: groups.reduce((n, g) => n + g.count, 0), groups }, 200, cors);
}

/**
 * Read the feedback back (GET: a summary per game and per table make-up plus
 * every entry, or `?format=csv`; `?game=X` narrows it) or clear it (DELETE).
 * Like purge, it exists only when ADMIN_TOKEN is set and needs it as a
 * Bearer token. CORS applies so the UI's `?feedback` page can read it.
 */
async function handleFeedbackAdmin(
  url: URL,
  request: Request,
  env: Env,
  cors: Record<string, string>,
): Promise<Response> {
  const token = env.ADMIN_TOKEN;
  const store = env.FEEDBACK_LOG;
  if (!token || store === undefined) return new Response('not found', { status: 404, headers: cors });
  if (request.method !== 'GET' && request.method !== 'DELETE') {
    return new Response('method not allowed', { status: 405, headers: cors });
  }
  if (!timingSafeEqual(request.headers.get('Authorization') ?? '', `Bearer ${token}`)) {
    logEvent('feedback-admin', { ray: request.headers.get('CF-Ray'), status: 401 });
    return new Response('unauthorized', { status: 401, headers: cors });
  }
  const stub = store.get(store.idFromName(FEEDBACK_LOG_NAME));
  if (request.method === 'DELETE') {
    const res = await stub.fetch(new Request('https://do/clear', { method: 'POST' }));
    logEvent('feedback-admin', { ray: request.headers.get('CF-Ray'), action: 'clear', status: res.status });
    return new Response(null, { status: res.ok ? 204 : 500, headers: cors });
  }
  const res = await stub.fetch(new Request('https://do/list'));
  if (!res.ok) return new Response('could not read feedback', { status: 500, headers: cors });
  const all = (await res.json()) as FeedbackEntry[];
  const game = url.searchParams.get('game');
  const entries = game ? all.filter((e) => e.game === game) : all;
  if (url.searchParams.get('format') === 'csv') {
    return new Response(feedbackCsv(entries), {
      headers: {
        ...cors,
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="trystero-feedback.csv"',
      },
    });
  }
  return jsonResponse({ summary: summarizeFeedback(entries), entries }, 200, cors);
}

/**
 * The friends-board routes: start a board (POST /api/daily/leagues), post a
 * day's result (POST …/:code/results), read the standings (GET …/:code).
 */
async function handleLeague(
  request: Request,
  env: Env,
  cors: Record<string, string>,
  code: string | undefined,
  results: boolean,
  url: URL,
): Promise<Response> {
  const store = env.DAILY_LEAGUE;
  if (store === undefined) return new Response('not found', { status: 404, headers: cors });
  if (code !== undefined && !LEAGUE_CODE_RE.test(code)) return new Response('bad code', { status: 404, headers: cors });
  const wantMethod = code === undefined || results ? 'POST' : 'GET';
  if (request.method !== wantMethod) return new Response('method not allowed', { status: 405, headers: cors });
  if (!isOriginAllowed(request.headers.get('Origin'), env)) {
    return new Response('forbidden origin', { status: 403, headers: cors });
  }
  if (!leagueLimiter.hit(clientIp(request))) {
    return new Response('rate limited', { status: 429, headers: { ...cors, 'Retry-After': '60' } });
  }
  const stubFor = (c: string) => store.get(store.idFromName(`league:${c}`));
  const ray = request.headers.get('CF-Ray');

  if (wantMethod === 'GET') {
    const day = url.searchParams.get('day') ?? '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return new Response('bad day', { status: 400, headers: cors });
    const me = url.searchParams.get('me');
    const game = url.searchParams.get('game');
    const q = new URLSearchParams({ code: code!, day, ...(me !== null && /^[A-Za-z0-9_-]{8,64}$/.test(me) ? { me } : {}), ...(isLeagueGame(game) ? { game } : {}) });
    const res = await stubFor(code!).fetch(new Request(`https://do/board?${q.toString()}`));
    return new Response(res.body, { status: res.status, headers: { ...cors, 'Content-Type': 'application/json' } });
  }

  const declared = Number(request.headers.get('Content-Length') ?? 0);
  if (declared > MAX_LEAGUE_BODY_BYTES) return new Response('too large', { status: 413, headers: cors });
  const text = await request.text();
  if (text.length > MAX_LEAGUE_BODY_BYTES) return new Response('too large', { status: 413, headers: cors });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return new Response('bad json', { status: 400, headers: cors });
  }

  if (code === undefined) {
    const parsed = parseLeagueCreate(body);
    if (!parsed.ok) return new Response(parsed.error, { status: 400, headers: cors });
    // A fresh code; a collision (1 in 2^40 per board) just draws again.
    for (let attempt = 0; attempt < 3; attempt++) {
      const fresh = leagueCode(crypto.getRandomValues(new Uint8Array(8)));
      const res = await stubFor(fresh).fetch(
        new Request('https://do/init', { method: 'POST', body: JSON.stringify(parsed.value) }),
      );
      if (res.status === 409) continue;
      logEvent('league-create', { ray, status: res.status });
      if (!res.ok) return new Response('could not start the board', { status: 500, headers: cors });
      return jsonResponse({ code: fresh, name: parsed.value.name }, 200, cors);
    }
    return new Response('could not start the board', { status: 500, headers: cors });
  }

  const parsed = parseLeagueResult(body);
  if (!parsed.ok) return new Response(parsed.error, { status: 400, headers: cors });
  if (!dayAcceptable(parsed.value.day, Date.now())) return new Response('day out of range', { status: 400, headers: cors });
  const res = await stubFor(code).fetch(
    new Request('https://do/result', { method: 'POST', body: JSON.stringify(parsed.value) }),
  );
  logEvent('league-result', { ray, status: res.status });
  return new Response(res.ok ? null : await res.text(), { status: res.ok ? 204 : res.status, headers: cors });
}

/** Constant-time string comparison (length leaks; content does not). */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function jsonResponse(body: unknown, status = 200, cors: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...cors },
  });
}
