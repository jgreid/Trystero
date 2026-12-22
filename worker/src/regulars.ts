// The Claude-powered regulars' two routes (src/wire/regulars.ts has the shapes,
// the prompts and the prices):
//
//   POST /api/regulars/match  → 200 MatchReply (a closing line, the notebook, two greetings)
//   POST /api/regulars/move   → 200 { card } (the Claude seat's card)
//
// Either answers 204 when there is nothing to say: the day's ceiling is
// reached, the model declined or was slow, the reply did not parse. The
// browser treats anything but a 200 as silence and plays on.
//
// The routes do not exist (404) unless the deployment has both an
// ANTHROPIC_API_KEY secret and the SPEND_METER binding: no key, no calls; no
// meter, no way to keep the ceiling. The key is read here and nowhere else,
// and nothing a request carries is stored.

import { NothingBilled, anthropicTalk, type Talk, type TalkCall, type TalkResult } from '../../src/server/claudeTalk.js';
import {
  DEFAULT_DAILY_USD,
  DEFAULT_REGULARS_MODEL,
  DEFAULT_SEAT_MODEL,
  MATCH_REPLY_SCHEMA,
  MAX_REGULARS_BODY_BYTES,
  MODEL_PRICES,
  SEAT_SYSTEM,
  characterSheet,
  costMicros,
  matchPrompt,
  parseMatchReply,
  parseMatchRequest,
  parseSeatReply,
  parseSeatRequest,
  seatPrompt,
  seatReplySchema,
  worstCaseMicros,
} from '../../src/wire/regulars.js';
import { SPEND_METER_NAME, type ReserveBody, type SettleBody } from './SpendMeter.js';
import { logEvent } from './log.js';

export interface RegularsEnv {
  /** The Anthropic API key, a secret (`wrangler secret put ANTHROPIC_API_KEY`). Unset, the routes 404. */
  readonly ANTHROPIC_API_KEY?: string;
  /** The day's spend (SpendMeter.ts). Unbound, the routes 404. */
  readonly SPEND_METER?: DurableObjectNamespace;
  /** The model that writes the regulars' lines; one of MODEL_PRICES. */
  readonly REGULARS_MODEL?: string;
  /** The model that plays the Claude seat; one of MODEL_PRICES. */
  readonly CLAUDE_SEAT_MODEL?: string;
  /** The deployment's ceiling in US dollars a day (default 1). */
  readonly REGULARS_DAILY_USD?: string;
}

export type RegularsKind = 'match' | 'move';

/** The call the routes make; a test swaps in its own. */
export const regularsDeps: { talk: Talk } = { talk: anthropicTalk };

/** Room for the answer, and for the thinking a model that cannot switch it off does first. */
const maxTokensFor = (model: string, kind: RegularsKind): number =>
  model.startsWith('claude-haiku') ? (kind === 'match' ? 700 : 60) : kind === 'match' ? 2500 : 1200;

export const regularsEnabled = (env: RegularsEnv): boolean => (env.ANTHROPIC_API_KEY ?? '') !== '' && env.SPEND_METER !== undefined;

export function dailyCapMicros(env: RegularsEnv): number {
  const usd = Number(env.REGULARS_DAILY_USD ?? DEFAULT_DAILY_USD);
  return Number.isFinite(usd) && usd > 0 ? Math.round(usd * 1_000_000) : 0;
}

const utcDay = (now: number): string => new Date(now).toISOString().slice(0, 10);

export interface RegularsContext {
  readonly originAllowed: boolean;
  /** False when this address is over its per-minute limit. */
  readonly withinRate: boolean;
  readonly client: string;
  readonly cors: Record<string, string>;
  readonly now?: number;
}

export async function handleRegulars(request: Request, env: RegularsEnv, kind: RegularsKind, ctx: RegularsContext): Promise<Response> {
  const { cors } = ctx;
  const apiKey = env.ANTHROPIC_API_KEY ?? '';
  const meterNs = env.SPEND_METER;
  if (apiKey === '' || meterNs === undefined) return new Response('not found', { status: 404, headers: cors });
  if (request.method !== 'POST') return new Response('method not allowed', { status: 405, headers: cors });
  if (!ctx.originAllowed) return new Response('forbidden origin', { status: 403, headers: cors });
  if (!ctx.withinRate) return new Response('rate limited', { status: 429, headers: { ...cors, 'Retry-After': '60' } });
  const declared = Number(request.headers.get('Content-Length') ?? 0);
  if (declared > MAX_REGULARS_BODY_BYTES) return new Response('too large', { status: 413, headers: cors });
  const text = await request.text();
  if (text.length > MAX_REGULARS_BODY_BYTES) return new Response('too large', { status: 413, headers: cors });
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return new Response('bad json', { status: 400, headers: cors });
  }

  const model = kind === 'match' ? (env.REGULARS_MODEL ?? DEFAULT_REGULARS_MODEL) : (env.CLAUDE_SEAT_MODEL ?? DEFAULT_SEAT_MODEL);
  if (MODEL_PRICES[model] === undefined) return new Response('model has no price', { status: 500, headers: cors });

  let call: TalkCall;
  let finish: (output: unknown) => unknown;
  if (kind === 'match') {
    const parsed = parseMatchRequest(body);
    if (!parsed.ok) return new Response(parsed.error, { status: 400, headers: cors });
    call = {
      model,
      system: characterSheet(parsed.value.regular, parsed.value.coach === true),
      user: matchPrompt(parsed.value),
      schema: MATCH_REPLY_SCHEMA,
      maxTokens: maxTokensFor(model, kind),
      timeoutMs: 25_000,
    };
    finish = parseMatchReply;
  } else {
    const parsed = parseSeatRequest(body);
    if (!parsed.ok) return new Response(parsed.error, { status: 400, headers: cors });
    const legal = parsed.value.legal;
    call = {
      model,
      system: SEAT_SYSTEM,
      user: seatPrompt(parsed.value),
      schema: seatReplySchema(legal),
      maxTokens: maxTokensFor(model, kind),
      timeoutMs: 8_000,
    };
    finish = (output) => {
      const card = parseSeatReply(output, legal);
      return card === null ? null : { card };
    };
  }

  const day = utcDay(ctx.now ?? Date.now());
  const reserved = worstCaseMicros(model, call.system.length + call.user.length + JSON.stringify(call.schema).length + 2000, call.maxTokens) ?? 0;
  const meter = meterNs.get(meterNs.idFromName(SPEND_METER_NAME));
  const post = (path: string, payload: ReserveBody | SettleBody) =>
    meter.fetch(new Request(`https://meter${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }));
  const granted = (await (await post('/reserve', { day, micros: reserved, capMicros: dailyCapMicros(env), client: ctx.client })).json()) as { ok: boolean; why?: string };
  const silent = (why: string, micros: number | null): Response => {
    logEvent('regulars', { kind, model, why, micros });
    return new Response(null, { status: 204, headers: cors });
  };
  if (!granted.ok) return silent(`ceiling:${granted.why ?? ''}`, null);

  let result: TalkResult;
  try {
    result = await regularsDeps.talk(apiKey, call);
  } catch (err) {
    // An error status means nothing was billed: give the reservation back. Anything else
    // (a timeout, a dropped connection, a reply that did not parse) may have been: keep it.
    if (err instanceof NothingBilled) await post('/settle', { day, reserved, actual: 0, client: ctx.client });
    return silent(err instanceof NothingBilled ? err.message : 'failed', null);
  }
  const actual = costMicros(model, result.inputTokens, result.outputTokens) ?? reserved;
  await post('/settle', { day, reserved, actual, client: ctx.client });
  const reply = finish(result.output);
  if (reply === null) return silent('no reply', actual);
  logEvent('regulars', { kind, model, why: 'ok', micros: actual });
  return new Response(JSON.stringify(reply), { status: 200, headers: { ...cors, 'Content-Type': 'application/json' } });
}
