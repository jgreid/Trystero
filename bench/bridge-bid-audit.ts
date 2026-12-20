// Bridge bidding audit: do the bots bid what their explanations say?
//
// tests/bridgeExplain.test.ts holds the explanations' machine-readable bounds
// to the bots' hands in auctions the bots bid among themselves. A human at the
// table does not stay on the bots' map: they bid a new suit over an overcall,
// raise on three, double for penalty. This audit seats a "human" who bids
// plausible natural calls of their own some of the time (--probe), lets the
// bots carry on around them, and looks at every call for:
//
//   bounds     a bot's call outside the HCP / length bounds of its explanation
//   text       a bot's call outside a figure its explanation's WORDS state
//              ("5+ spades", "8–9 HCP") even where no bound was attached
//   mislabel   any call explained from the wrong side of the auction (an
//              "overcall" or "takeout double" by the side that opened; a
//              "response" by the side that did not)
//   forcing    a bot passing a call its own explanation calls forcing or
//              artificial, below game, with no bid in between
//   artificial the auction ending in a call explained as artificial
//   offmap     a bot's own bid explained only by the fallback ("Natural: …")
//   overtaken  a bot passing because the call its rules chose was no longer legal
//   human      (--only=human) how the off-book human calls were explained, for reading
//   misfit     a bot passing partner's suit holding a void or singleton there
//              and a five-card suit of its own, below game
//
// Usage: tsx bench/bridge-bid-audit.ts [N=2000] [--seed=1] [--system=mixed|sa|fc]
//        [--probe] [--examples=6] [--only=<kind>] [--json=path]

import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { bridge } from '../src/games/bridge.js';
import { bridgeBidder, highCardPoints, setOvertakenHook } from '../src/bots/bridgeBidder.js';
import { describeCall, partnerForces } from '../src/bots/bridgeExplain.js';
import { auctionView } from '../src/bots/bridgeAuctionView.js';
import { legalCalls } from '../src/modules/auction.js';
import { mulberry32 } from '../src/modules/prng.js';
import { CROSS_TABLE, STANDARD_SUITS, teamOf } from '../src/core/types.js';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { BiddingAgreements, BiddingStyleId, Call, Card, HandState, SeatedCall, SeatIndex, StandardSuit, Strain } from '../src/core/types.js';

const GLYPH: Record<Strain, string> = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠', notrump: 'NT' };
const SEAT = ['S', 'W', 'N', 'E'];
export interface AuditOptions {
  readonly boards: number;
  readonly seed: number;
  /** Seat a human who bids plausible calls of their own about half the time. */
  readonly probe: boolean;
  readonly system: 'mixed' | 'sa' | 'fc';
  /** The human's seat (0 = South, the player's own chair at a local table). */
  readonly human?: SeatIndex;
  /** Each seat's bidding style (`BiddingAgreements.styles`); absent, all Standard. `'mixed'` draws one per seat per board. */
  readonly styles?: readonly BiddingStyleId[] | 'mixed';
}
export interface Finding { kind: string; key: string; line: string }
export interface AuditResult { boards: number; botCalls: number; offBook: number; findings: Finding[] }

const callStr = (c: Call): string =>
  c.kind === 'pass' ? 'P' : c.kind === 'double' ? 'X' : c.kind === 'redouble' ? 'XX' : `${c.level}${GLYPH[c.strain]}`;
const len = (hand: readonly Card[], s: StandardSuit): number => hand.filter((c) => c.suit === s).length;
function handStr(hand: readonly Card[]): string {
  const ch = (r: number) => (r === 14 ? 'A' : r === 13 ? 'K' : r === 12 ? 'Q' : r === 11 ? 'J' : r === 10 ? 'T' : String(r));
  return (['spades', 'hearts', 'diamonds', 'clubs'] as StandardSuit[])
    .map((s) => GLYPH[s] + (hand.filter((c) => c.suit === s).map((c) => c.rank).sort((a, b) => b - a).map(ch).join('') || '-'))
    .join(' ');
}
const gameLevel = (s: Strain): number => (s === 'notrump' ? 3 : s === 'hearts' || s === 'spades' ? 4 : 5);

/** A plausible natural call a human might make instead of the bot's: a suit, a raise, notrump, a double. */
function humanCall(state: HandState, botCall: Call, rng: () => number, HUMAN: SeatIndex): Call {
  if (state.phase.kind !== 'auction') return botCall;
  const phase = state.phase;
  const hand = state.hands[HUMAN]!;
  const hcp = highCardPoints(hand);
  const legal = legalCalls(phase, teamOf(CROSS_TABLE, HUMAN), CROSS_TABLE);
  const v = auctionView(phase.calls, HUMAN);
  const options: Call[] = [];
  type Bid = Extract<Call, { kind: 'bid' }>;
  const cheapest = (strain: Strain): Bid | undefined =>
    legal.filter((c): c is Bid => c.kind === 'bid' && c.strain === strain).sort((a, b) => a.level - b.level)[0];
  const room = (c: { level: number } | undefined, max: number): boolean => !!c && c.level <= max;
  const up = (c: Bid): Bid => ({ kind: 'bid', level: (c.level + 1) as Bid['level'], strain: c.strain });
  for (const s of STANDARD_SUITS) {
    const n = len(hand, s);
    const c = cheapest(s);
    if (!c) continue;
    if (n >= 5 && hcp >= 6 && room(c, hcp >= 12 ? 4 : 3)) options.push(c);
    if (n === 4 && hcp >= 8 && room(c, 2)) options.push(c);
    if (n >= 6 && hcp >= 9 && c.level < 4) options.push(up(c));
    // Raises of partner's last suit.
    const P = v.partnerBids.at(-1);
    if (P && P.strain === s && n >= 3 && room(c, 4)) {
      options.push(c);
      if (hcp >= 10 && c.level < 4) options.push(up(c));
    }
  }
  const nt = cheapest('notrump');
  if (nt && hcp >= 8 && room(nt, 3) && STANDARD_SUITS.every((s) => len(hand, s) >= 2)) options.push(nt);
  if (hcp >= 11 && legal.some((c) => c.kind === 'double')) options.push({ kind: 'double' });
  if (v.sb) options.push({ kind: 'pass' });
  const ok = options.filter((c) => legal.some((l) => callStr(l) === callStr(c)));
  if (ok.length === 0) return botCall;
  return ok[Math.floor(rng() * ok.length)]!;
}

const FALLBACK = /^Natural: (clubs|diamonds|hearts|spades|\dNT)$/;

/** Figures the WORDS of an explanation state about the caller's own hand. */
function textClaims(text: string): { hcp?: [number, number]; lens: [StandardSuit, number, number][] } {
  // Drop clauses about partner or the range faced.
  const own = text
    .replace(/\([^)]*\)/g, ' ')
    .split(/[.;:]/)
    .filter((part) => !/partner|opposite|asks|invites 6NT with|with 15–16 and two|usually| or /i.test(part))
    .join(';');
  const out: { hcp?: [number, number]; lens: [StandardSuit, number, number][] } = { lens: [] };
  /** Lengths only: the HCP figure carries a stated exception. */
  const out0 = (t: string): typeof out => {
    const r = /(\d)\+ (clubs|diamonds|hearts|spades)/g;
    let x: RegExpExecArray | null;
    while ((x = r.exec(t))) out.lens.push([x[2] as StandardSuit, Number(x[1]), 13]);
    return out;
  };
  if (/\((or |\d+–\d+ by the Rule of)/.test(text)) return out0(own);
  let mm = /(\d+)[–-](\d+) HCP/.exec(own) ?? /[Bb]alanced (\d+)[–-](\d+)/.exec(own);
  if (mm) out.hcp = [Number(mm[1]), Number(mm[2])];
  else if ((mm = /(\d+)\+ HCP/.exec(own) ?? /[Bb]alanced (\d+)\+/.exec(own))) out.hcp = [Number(mm[1]), 40];
  else if ((mm = /under (\d+) HCP/.exec(own))) out.hcp = [0, Number(mm[1]) - 1];
  const re = /(\d)\+ (clubs|diamonds|hearts|spades)/g;
  let lm: RegExpExecArray | null;
  while ((lm = re.exec(own))) out.lens.push([lm[2] as StandardSuit, Number(lm[1]), 13]);
  const fewer = /fewer than (three|four) (clubs|diamonds|hearts|spades)/.exec(own);
  if (fewer) out.lens.push([fewer[2] as StandardSuit, 0, fewer[1] === 'three' ? 2 : 3]);
  return out;
}

/** Bid `boards` deals and collect every finding (see the header for the kinds). */
export function runAudit(opts: AuditOptions): AuditResult {
  const { boards: N, seed: seed0, probe } = opts;
  const HUMAN: SeatIndex = opts.human ?? 0;
  const systems: BiddingAgreements['systems'] =
    opts.system === 'sa' ? ['sa', 'sa'] : opts.system === 'fc' ? ['forcingClub', 'forcingClub'] : ['forcingClub', 'sa'];
  const STYLES: readonly BiddingStyleId[] = ['standard', 'dasher', 'anchor'];
  const findings: Finding[] = [];
  let boards = 0;
  let botCalls = 0;
  let offBook = 0;
  const pending: { call: Call | null } = { call: null };
  setOvertakenHook((c) => { pending.call = c; });

  for (let d = 0; d < N; d++) {
    const seed = seed0 + d;
    let state: HandState = dealHand(bridge, makeMatch(bridge), mulberry32(seed));
    const hands = state.hands.map((h) => [...h]);
    const prng = mulberry32(seed * 7919 + 13);
    const rng = (): number => prng.next();
    const styleRng = mulberry32(seed * 104729 + 7);
    const styles = opts.styles === 'mixed' ? [0, 1, 2, 3].map(() => STYLES[Math.floor(styleRng.next() * 3)]!) : opts.styles;
    const agreements: BiddingAgreements = styles ? { systems, styles } : { systems };
    const human = new Set<number>();
    const overtaken = new Map<number, Call>();
    /** Index of the human's first off-book call: from there their hand no longer matches their calls. */
    let offFrom = Infinity;
    let offs = 0;
    for (let guard = 0; state.phase.kind === 'auction' && guard < 100; guard++) {
      const seat = state.phase.toCall;
      pending.call = null;
      let call = bridgeBidder({ state, def: bridge, seat, rng: mulberry32(seed + guard), agreements });
      if (pending.call && call.kind === 'pass') overtaken.set(state.phase.calls.length, pending.call);
      if (probe && seat === HUMAN && offs < 2 && rng() < 0.5) {
        const h = humanCall(state, call, rng, HUMAN);
        if (callStr(h) !== callStr(call)) { offs++; offBook++; human.add(state.phase.calls.length); offFrom = Math.min(offFrom, state.phase.calls.length); call = h; }
      }
      state = applyMove(bridge, state, { kind: 'call', seat, call });
    }
    boards++;
    const calls: readonly SeatedCall[] = state.phase.kind === 'auction' ? state.phase.calls : (state.auctionRecord ?? []);
    const auction = (upTo: number): string => calls.slice(0, upTo + 1).map((c, i) => (human.has(i) ? `[${callStr(c.call)}]` : callStr(c.call))).join(' ');
    const meanings = calls.map((_, i) => describeCall(calls, i, agreements));
    const add = (kind: string, key: string, i: number, extra = ''): void => {
      const sc = calls[i]!;
      findings.push({
        kind,
        key,
        line: `#${seed} ${SEAT[calls[0]!.seat]} deals: ${auction(i)}  | ${SEAT[sc.seat]} ${handStr(hands[sc.seat]!)} (${highCardPoints(hands[sc.seat]!)})  "${meanings[i]!.text}"${extra ? '  ' + extra : ''}`,
      });
    };
    calls.forEach((sc, i) => {
      const mng = meanings[i]!;
      const hand = hands[sc.seat]!;
      const hcp = highCardPoints(hand);
      const v = auctionView(calls.slice(0, i), sc.seat);
      const isBot = !(sc.seat === HUMAN && i >= offFrom);
      const text = mng.text;
      // mislabel (any caller: the human reads these about their own calls too)
      if (v.weOpened && /overcall|takeout|No raise of partner's suit|Has already described/i.test(text) && !/the overcall|Answers|Reopening|penalty/.test(text)) add('mislabel', text.replace(/\d+\+?|clubs|diamonds|hearts|spades/g, '·').slice(0, 40), i);
      if (!text) add('mislabel', 'no explanation', i);
      if (human.has(i)) {
        const role = !v.weOpened ? (v.opening ? 'overcaller side' : 'they opened') : v.openerSeat === sc.seat ? 'opener' : 'responder';
        add('human', `${role}${v.uncontested ? '' : ' (contested)'}: ${text.replace(/clubs|diamonds|hearts|spades/g, 'S').slice(0, 60)}`, i);
      }
      if (!isBot) return;
      botCalls++;
      const ot = overtaken.get(i);
      if (ot && !human.has(i)) {
        const role = !v.weOpened ? 'they opened' : v.openerSeat === sc.seat ? 'opener' : 'responder';
        add('overtaken', `${role}, turn ${v.prior.filter((c) => c.seat === sc.seat).length + 1}, hcp ${hcp >= 13 ? '13+' : hcp >= 10 ? '10-12' : hcp >= 6 ? '6-9' : '0-5'}`, i, `meant ${callStr(ot)}`);
      }
      if (mng.hcp && (hcp < mng.hcp[0] || hcp > mng.hcp[1])) add('bounds', text.slice(0, 40), i);
      for (const s of STANDARD_SUITS) {
        const mn = mng.minLength?.[s];
        const mx = mng.maxLength?.[s];
        if ((mn !== undefined && len(hand, s) < mn) || (mx !== undefined && len(hand, s) > mx)) add('bounds', text.slice(0, 40), i);
      }
      const claims = textClaims(text);
      if (claims.hcp && (hcp < claims.hcp[0] || hcp > claims.hcp[1])) add('text', text.slice(0, 40), i, `words say ${claims.hcp[0]}–${claims.hcp[1]}`);
      for (const [s, mn, mx] of claims.lens) if (len(hand, s) < mn || len(hand, s) > mx) add('text', text.slice(0, 40), i, `words say ${mn}–${mx} ${s}`);
      if (sc.call.kind === 'bid' && FALLBACK.test(text)) add('offmap', `${v.weOpened ? 'we opened' : 'they opened'}`, i);
      // The partner's last call, with only a pass (or nothing) from the opponent between.
      if (sc.call.kind === 'pass' && i >= 2 && calls[i - 2]!.seat === v.partner && calls[i - 1]!.call.kind === 'pass') {
        const pc = calls[i - 2]!.call;
        const pm = meanings[i - 2]!;
        const theirTrumps = v.sb && v.sb.strain !== 'notrump' ? len(hand, v.sb.strain) : 0;
        if (partnerForces(calls.slice(0, i), sc.seat, agreements) && !(pc.kind === 'double' && theirTrumps >= 4)) add('forcing', pm.text.slice(0, 40), i, `partner's ${callStr(pc)}: "${pm.text}"`);
        if (pc.kind === 'bid' && pc.level < gameLevel(pc.strain)) {
          if (pc.strain !== 'notrump' && !pm.alert && !/Weak two|Preempt|jump overcall/.test(pm.text) && len(hand, pc.strain) <= (v.weOpened ? 1 : 0) && STANDARD_SUITS.some((s) => s !== pc.strain && len(hand, s) >= 5))
            add('misfit', `${v.weOpened ? 'we opened' : 'they opened'}: ${len(hand, pc.strain)} in partner's suit at the ${pc.level} level`, i, `partner's ${callStr(pc)}: "${pm.text}"`);
        }
      }
    });
    // The final contract's last bid was artificial.
    let lastBid = -1;
    calls.forEach((c, i) => { if (c.call.kind === 'bid') lastBid = i; });
    const passer = calls[lastBid + 2];
    if (lastBid >= 0 && meanings[lastBid]!.alert && passer && !(passer.seat === HUMAN && lastBid + 2 >= offFrom)) add('artificial', meanings[lastBid]!.text.slice(0, 40), lastBid);
  }

  setOvertakenHook(null);
  return { boards, botCalls, offBook, findings };
}

/** The kinds that are defects wherever they appear (the others are for reading). */
export const DEFECT_KINDS = ['bounds', 'text', 'mislabel', 'forcing', 'artificial'] as const;

function main(): void {
  const arg = (name: string, dflt: string): string => {
    const a = process.argv.find((x) => x.startsWith(`--${name}=`));
    return a ? a.slice(name.length + 3) : dflt;
  };
  const N = Number(process.argv.slice(2).find((a) => /^\d+$/.test(a)) ?? 2000);
  const probe = process.argv.includes('--probe');
  const nExamples = Number(arg('examples', '6'));
  const only = arg('only', '');
  const sys = arg('system', 'mixed') as AuditOptions['system'];
  const style = arg('style', '') as BiddingStyleId | 'mixed' | '';
  const { boards, botCalls, offBook, findings } = runAudit({ boards: N, seed: Number(arg('seed', '1')), probe, system: sys, human: Number(arg('human', '0')) as SeatIndex, ...(style ? { styles: style === 'mixed' ? 'mixed' : [style, style, style, style] as BiddingStyleId[] } : {}) });
  const kinds = [...(only === 'human' ? ['human'] : []), 'overtaken', 'bounds', 'text', 'mislabel', 'forcing', 'artificial', 'misfit', 'offmap'];
  console.log(`${boards} boards, ${botCalls} bot calls${probe ? `, ${offBook} off-book human calls` : ''}, system ${sys}${style ? `, style ${style}` : ''}${probe ? ', probe' : ''}`);
  for (const k of kinds) {
    if (only && only !== k) continue;
    const fs = findings.filter((f) => f.kind === k);
    console.log(`\n${k}: ${fs.length} (${((100 * fs.length) / boards).toFixed(2)} per 100 boards)`);
    const byKey = new Map<string, Finding[]>();
    for (const f of fs) byKey.set(f.key, [...(byKey.get(f.key) ?? []), f]);
    for (const [key, list] of [...byKey.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, only ? 60 : 14)) {
      console.log(`  ${String(list.length).padStart(5)}  ${key}`);
      for (const f of list.slice(0, nExamples > 0 ? (only ? nExamples : 1) : 0)) console.log(`           ${f.line}`);
    }
  }
  const jsonPath = arg('json', '');
  if (jsonPath) writeFileSync(jsonPath, JSON.stringify({ boards, botCalls, counts: Object.fromEntries(kinds.map((k) => [k, findings.filter((f) => f.kind === k).length])) }));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
