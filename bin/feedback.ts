// Read the playtest feedback from a shell: what the testers' thumbs and notes
// say, as one page of Markdown (feedbackDigest, src/wire/feedback.ts). The
// same read as the `?feedback` page, for when the answer should land in a
// file, a terminal or a conversation rather than a browser tab.
//
//   TRYSTERO_ADMIN_TOKEN=… npm run feedback -- --host=https://trystero.<account>.workers.dev
//   … npm run feedback -- --game=hearts --since=2026-12-10
//   … npm run feedback -- --out=feedback.md        write the page to a file
//   … npm run feedback -- --json                   the Worker's answer as it came
//
// The Worker's address comes from --host or TRYSTERO_WORKER_URL. The token
// comes from the environment only (TRYSTERO_ADMIN_TOKEN, or ADMIN_TOKEN):
// never from a flag, which a shell history keeps, and never from a file in
// the tree. It reads and nothing else; clearing the store stays on the page
// and in the runbook's curl (docs/RUNBOOK.md "Playtest feedback").

import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { betaQuestionText } from '../src/ui/data/beta.js';
import { feedbackDigest, type DigestOptions, type FeedbackEntry } from '../src/wire/feedback.js';

export interface FeedbackArgs {
  readonly host: string;
  readonly token: string;
  readonly game?: string;
  readonly since?: number;
  readonly out?: string;
  readonly json: boolean;
}

export type ArgsResult = { readonly ok: true; readonly args: FeedbackArgs } | { readonly ok: false; readonly error: string };

/** The command line and environment as a request, or what is missing from them. */
export function parseArgs(argv: readonly string[], env: Readonly<Record<string, string | undefined>>): ArgsResult {
  const flag = (name: string): string | undefined => argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const known = /^--(host|game|since|out)=|^--json$/;
  const unknown = argv.find((a) => !known.test(a));
  if (unknown !== undefined) {
    return { ok: false, error: /^--token/.test(unknown) ? 'the token goes in TRYSTERO_ADMIN_TOKEN, not in a flag' : `unknown argument ${unknown}` };
  }
  const rawHost = flag('host') ?? env['TRYSTERO_WORKER_URL'];
  if (rawHost === undefined || rawHost === '') return { ok: false, error: 'no Worker address: pass --host=https://… or set TRYSTERO_WORKER_URL' };
  let host: URL;
  try {
    host = new URL(/^[a-z]+:\/\//i.test(rawHost) ? rawHost : `https://${rawHost}`);
  } catch {
    return { ok: false, error: `${rawHost} is not an address` };
  }
  // The token is a bearer credential: it goes over TLS, or to this machine.
  const local = host.hostname === 'localhost' || host.hostname === '127.0.0.1';
  if (host.protocol !== 'https:' && !(host.protocol === 'http:' && local)) {
    return { ok: false, error: `${host.origin} is not https: the admin token would cross the network in the clear` };
  }
  const token = (env['TRYSTERO_ADMIN_TOKEN'] ?? env['ADMIN_TOKEN'] ?? '').trim();
  if (token === '') return { ok: false, error: 'no token: set TRYSTERO_ADMIN_TOKEN (the Worker\'s ADMIN_TOKEN secret) in the environment' };
  const sinceText = flag('since');
  const since = sinceText === undefined ? undefined : Date.parse(sinceText);
  if (since !== undefined && Number.isNaN(since)) return { ok: false, error: `--since=${sinceText} is not a date (2026-12-10)` };
  const game = flag('game');
  const out = flag('out');
  return {
    ok: true,
    args: {
      host: host.origin,
      token,
      json: argv.includes('--json'),
      ...(game !== undefined ? { game } : {}),
      ...(since !== undefined ? { since } : {}),
      ...(out !== undefined ? { out } : {}),
    },
  };
}

/** Why a read failed, in words that say what to do about it. */
export function explainStatus(status: number): string {
  if (status === 401) return 'the Worker refused the token (401): it is not this environment\'s ADMIN_TOKEN';
  if (status === 404) return 'the Worker has no feedback route (404): ADMIN_TOKEN is not set on it, or the address is not the Worker\'s';
  return `the Worker answered ${status}`;
}

type Fetch = (url: string, init: { headers: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** Fetch the entries and render them. Throws with explainStatus's words when the Worker says no. */
export async function readFeedback(args: FeedbackArgs, fetcher: Fetch): Promise<string> {
  const res = await fetcher(`${args.host}/admin/feedback`, { headers: { Authorization: `Bearer ${args.token}` } });
  if (!res.ok) throw new Error(explainStatus(res.status));
  const body = (await res.json()) as { entries?: readonly FeedbackEntry[] };
  if (!Array.isArray(body.entries)) throw new Error('the answer was not a feedback list: is that address the Worker?');
  if (args.json) return `${JSON.stringify(body, null, 2)}\n`;
  const options: DigestOptions = {
    question: betaQuestionText,
    ...(args.game !== undefined ? { game: args.game } : {}),
    ...(args.since !== undefined ? { since: args.since } : {}),
  };
  return feedbackDigest(body.entries, options);
}

async function main(): Promise<void> {
  const parsed = parseArgs(process.argv.slice(2), process.env);
  if (!parsed.ok) {
    console.error(`feedback: ${parsed.error}`);
    console.error('usage: TRYSTERO_ADMIN_TOKEN=… npm run feedback -- --host=https://<worker> [--game=<id>] [--since=YYYY-MM-DD] [--out=<file>] [--json]');
    process.exit(2);
  }
  try {
    const text = await readFeedback(parsed.args, (url, init) => fetch(url, init));
    if (parsed.args.out === undefined) process.stdout.write(text);
    else {
      writeFileSync(parsed.args.out, text);
      console.log(`feedback: wrote ${parsed.args.out}`);
    }
  } catch (e) {
    console.error(`feedback: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) void main();
