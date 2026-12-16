// Error reports, the browser side: when the page breaks, tell the Worker what
// broke (src/wire/errorReport.ts says exactly what is sent, and that nothing
// in it names a person; `scrub` takes addresses and player ids out of the text). Loaded on the first break, not before: main.tsx and
// the ErrorBoundary import this module from their handlers.
//
// Reports go to the same Worker as feedback: the lobby this build was
// deployed with, or the player's own Settings → Network address. A local
// build with no lobby has nowhere to send and sends nothing. Settings →
// Network → "Send error reports" turns it off.
//
// A page sends at most MAX_PER_PAGE reports and never the same break twice,
// so a render loop cannot flood the store. Left out: breaks this site did
// not cause or cannot read (a browser extension's script, a cross-origin
// "Script error."), a browser's layout chatter, a cancelled request, and a
// chunk that would not load (a deploy or a dropped connection; main.tsx
// reloads for it).

import { errorKey, MAX_ERROR_MESSAGE, MAX_ERROR_STACK, MAX_ERROR_UA, type ErrorKind, type ErrorReport, type ErrorWhere } from '../../wire/errorReport.js';
import { effectiveLobbyUrl } from './buildConfig.js';
import { BUILD } from './diagnostics.js';
import { feedbackEndpoint } from './feedback.js';
import { loadState } from './persistence.js';

export const MAX_PER_PAGE = 5;
const STACK_LINES = 10;

const NOISE = [
  /^Script error\.?$/i,
  /ResizeObserver loop/i,
  /dynamically imported module|Importing a module script failed|error loading dynamically imported|Unable to preload CSS/i,
  /^AbortError|The operation was aborted|The user aborted a request/i,
];
const NOT_OURS = /(chrome|moz|safari-web|safari)-extension:\/\//i;

/** The error-report endpoint for a lobby address, or null when there is none. */
export function errorsEndpoint(lobby: string): string | null {
  const fb = feedbackEndpoint(lobby);
  return fb === null ? null : fb.replace(/\/api\/feedback$/, '/api/errors');
}

const URL_RE = /\b(?:https?|wss?):\/\/[^\s'"()<>]+/g;
// A player id (data/identity.ts `p-` + a UUID or hex) is the seat's only credential.
const PLAYER_ID_RE = /\bp-[0-9a-f][0-9a-f-]{15,}\b/gi;

/**
 * Take out of a line of text what could say where or who: a URL of this site
 * keeps its path alone (`/assets/index-abc.js:1:2345`: the frame is the
 * point), any other URL keeps its host alone (a room's address is an
 * invitation, and its query can carry a player id), and a player id anywhere
 * is blanked.
 */
export function scrub(text: string, origin: string): string {
  return text
    .replace(URL_RE, (url) => {
      if (origin !== '' && url.startsWith(origin)) return url.slice(origin.length).replace(/[?#][^\s:)]*/, '') || '/';
      // The trailing `:line:col` of a frame, if any, is not part of a foreign URL worth keeping.
      const m = /^([a-z]+:\/\/[^/?#:]+(?::\d+)?)/i.exec(url);
      return m ? m[1]! : '(url)';
    })
    .replace(PLAYER_ID_RE, 'p-(id)');
}

/** The top of a stack, scrubbed: `at play (/assets/index-abc.js:1:2345)`. */
export function cleanStack(stack: string, origin: string): string {
  return stack
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .slice(0, STACK_LINES)
    .map((line) => scrub(line, origin))
    .join('\n')
    .slice(0, MAX_ERROR_STACK);
}

export interface ReportContext {
  readonly where: ErrorWhere;
  readonly game?: string;
  readonly origin: string;
  readonly ua?: string;
  readonly screen?: string;
  readonly build: string;
}

/** A report for something thrown, or null for what is not worth sending (see the header). */
export function buildReport(kind: ErrorKind, thrown: unknown, ctx: ReportContext): ErrorReport | null {
  const error = thrown instanceof Error ? thrown : null;
  const raw = error ? `${error.name}: ${error.message}` : typeof thrown === 'string' ? thrown : '';
  const message = scrub(raw.trim(), ctx.origin).slice(0, MAX_ERROR_MESSAGE);
  const stack = error?.stack ?? '';
  if (message === '' || NOISE.some((re) => re.test(message)) || NOT_OURS.test(stack)) return null;
  const cleaned = cleanStack(stack, ctx.origin);
  return {
    kind,
    message,
    build: ctx.build,
    where: ctx.where,
    ...(cleaned !== '' ? { stack: cleaned } : {}),
    ...(ctx.game !== undefined ? { game: ctx.game } : {}),
    ...(ctx.ua ? { ua: ctx.ua.slice(0, MAX_ERROR_UA) } : {}),
    ...(ctx.screen !== undefined ? { screen: ctx.screen } : {}),
  };
}

export interface ReporterEnv {
  /** Where to send, or null for nowhere; read at each report (the setting can change). */
  readonly endpoint: () => string | null;
  readonly enabled: () => boolean;
  readonly context: () => ReportContext;
  readonly fetchImpl?: typeof fetch;
}

/** A reporter with its own count and memory of what it has sent. */
export function createReporter(env: ReporterEnv): (kind: ErrorKind, thrown: unknown) => Promise<boolean> {
  const sent = new Set<string>();
  return async (kind, thrown) => {
    try {
      if (sent.size >= MAX_PER_PAGE || !env.enabled()) return false;
      const endpoint = env.endpoint();
      if (endpoint === null) return false;
      const report = buildReport(kind, thrown, env.context());
      if (report === null) return false;
      const key = errorKey(report);
      if (sent.has(key)) return false;
      sent.add(key);
      const res = await (env.fetchImpl ?? fetch)(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(report),
        keepalive: true,
      });
      return res.ok;
    } catch {
      // Reporting a break must never be a second one.
      return false;
    }
  };
}

function browserContext(): ReportContext {
  const settings = loadState()?.settings;
  const search = window.location.search;
  const where: ErrorWhere = /[?&](daily)\b/.test(search) ? 'daily' : /[?&](feedback)\b/.test(search) ? 'other' : settings?.mode === 'remote' && settings.remoteUrl.trim() !== '' ? 'remote' : 'local';
  return {
    where,
    ...(settings?.gameId !== undefined ? { game: settings.gameId } : {}),
    origin: window.location.origin,
    ua: navigator.userAgent,
    screen: `${window.innerWidth}x${window.innerHeight}`,
    build: `${BUILD.version} (${BUILD.sha})`,
  };
}

let page: ReturnType<typeof createReporter> | null = null;

/** Report a break from this page (the one reporter every caller shares). */
export function reportError(kind: ErrorKind, thrown: unknown): Promise<boolean> {
  page ??= createReporter({
    endpoint: () => errorsEndpoint(effectiveLobbyUrl(loadState()?.settings.lobbyUrl ?? '')),
    enabled: () => loadState()?.settings.errorReports !== false,
    context: browserContext,
  });
  return page(kind, thrown);
}
