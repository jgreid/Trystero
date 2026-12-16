// Error reports: what a browser sends when the page breaks (an uncaught
// error, a rejected promise nobody handled, a render that threw), so that a
// break in someone's kitchen is known about without them writing in.
//
// One module for both ends, like feedback.ts: the UI builds an `ErrorReport`
// (src/ui/data/errorReports.ts), the Worker validates it with
// `parseErrorReport`, and its store keeps one `ErrorGroup` per distinct break
// (`errorKey`: the kind, the message with its numbers flattened, the first
// stack frame, the build) with a count, so a break that happens a thousand
// times is one row and the store stays small.
//
// Anonymous by construction: there is no field for a person. No id of any
// kind, no name, no address of a room, no card, no score; the Worker stores
// no IP. What it carries is what broke (message and the top of the stack,
// with this site's address taken out), the build, which part of the app was
// up, the game, the browser's user-agent string and the window's size. A
// player turns it off in Settings → Network.

import type { ParseResult } from './feedback.js';

export const ERROR_KINDS = ['error', 'rejection', 'render'] as const;
export type ErrorKind = (typeof ERROR_KINDS)[number];

export const ERROR_WHERE = ['local', 'remote', 'daily', 'other'] as const;
export type ErrorWhere = (typeof ERROR_WHERE)[number];

export const MAX_ERROR_MESSAGE = 300;
export const MAX_ERROR_STACK = 1500;
export const MAX_ERROR_UA = 200;
/** The largest request body the Worker reads. */
export const MAX_ERROR_BODY_BYTES = 4096;
/** Distinct breaks the store keeps; past it a new one is refused and the old ones still count. */
export const MAX_ERROR_GROUPS = 500;

export interface ErrorReport {
  readonly kind: ErrorKind;
  readonly message: string;
  /** The top frames, this site's origin removed. */
  readonly stack?: string;
  /** The build: version and short sha. */
  readonly build: string;
  readonly where: ErrorWhere;
  readonly game?: string;
  readonly ua?: string;
  /** The window, `390x664`. */
  readonly screen?: string;
}

/** What the store keeps for one distinct break. */
export interface ErrorGroup {
  readonly key: string;
  readonly count: number;
  readonly first: number;
  readonly last: number;
  /** The latest report of it. */
  readonly report: ErrorReport;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);

/** Validate an untrusted body into a report. Unknown fields are dropped; a bad optional field is dropped, a bad required one refuses the report. */
export function parseErrorReport(body: unknown): ParseResult<ErrorReport> {
  if (!isRecord(body)) return { ok: false, error: 'not an object' };
  if (!oneOf(ERROR_KINDS, body['kind'])) return { ok: false, error: 'bad kind' };
  if (!text(body['message'], MAX_ERROR_MESSAGE)) return { ok: false, error: 'bad message' };
  if (!text(body['build'], 64)) return { ok: false, error: 'bad build' };
  if (!oneOf(ERROR_WHERE, body['where'])) return { ok: false, error: 'bad where' };
  return {
    ok: true,
    value: {
      kind: body['kind'],
      message: body['message'],
      build: body['build'],
      where: body['where'],
      ...(text(body['stack'], MAX_ERROR_STACK) ? { stack: body['stack'] } : {}),
      ...(text(body['game'], 64) && /^[A-Za-z0-9]+$/.test(body['game']) ? { game: body['game'] } : {}),
      ...(text(body['ua'], MAX_ERROR_UA) ? { ua: body['ua'] } : {}),
      ...(text(body['screen'], 16) && /^\d{2,5}x\d{2,5}$/.test(body['screen']) ? { screen: body['screen'] } : {}),
    },
  };
}

/** FNV-1a, as eight hex digits. */
function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * Which break a report is: the same kind, message and first frame on the same
 * build. Numbers in the message are flattened ("seat 2" and "seat 3" are one
 * break); the build is part of it, so a break that survives a release shows
 * up again under the new one.
 */
export function errorKey(report: ErrorReport): string {
  const frame = (report.stack ?? '').split('\n').find((line) => line.trim() !== '') ?? '';
  return hash([report.kind, report.message.replace(/\d+/g, '#'), frame.trim(), report.build].join('\n'));
}
