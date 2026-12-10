// Bridge bidding graded against double dummy (DDS).
//
// bench/bridge-eval.ts grades auctions against an HCP yardstick because it was
// written before the repo had a full-deal solver. With DDS (modules/ddsSolver.ts)
// we can ask the real question a player asks after the hand: "could we have
// made game?" For every deal the production bidder runs the auction; DDS gives
// the full trick table and par. Per side we count:
//
//   • game makeable (DD, best strain/declarer) vs the contract the side reached:
//     bid game · stopped in a partscore · let the opponents buy it · passed out
//   • the same for small and grand slams
//   • the side's own contracts that fail double dummy (overbids)
//   • IMPs vs par per board (the declaring side's contract at DD tricks, against
//     DDS par), split into boards lost by bidding too low and too high.
//
// Double dummy is a yardstick, not truth: real declarers make a little less and
// real defenders give a little away; experts bid roughly 80–90 % of DD-makeable
// games. The interesting number is the gap between the bots and that.
//
// Usage:
//   tsx bench/bridge-dd-eval.ts [N=500] [--seed=1] [--persona=standard]
//       [--system=sa|forcingClub] [--examples=8] [--kind=imps|part|slam|slam33] [--bidder=<path>]
//   --kind=slam lists slam-makeable boards stopped short; slam33 only those with 30+ HCP between the pair.
//   It also splits the IMPs lost against par by kind (missed slam / game, went down, …) and
//   counts the slams bid and how many make.
//   tsx bench/bridge-dd-eval.ts 1200 --seed=2 --baseline=<path to main's bridgeBidder.ts>   # duplicate A/B
//       [--simulate]   the candidate bids like the Strategist: final placements reviewed by simulation
//       [--baseline-persona=anchor]   # the baseline bids in another persona (persona vs persona: --baseline=src/bots/bridgeBidder.ts)
//   DUPLIST=1 prints every board where the two tables' contracts differ.
//       [--only=strong2c]   # duplicate only: N boards on which some hand holds 22+ HCP
//   DD results are cached by seed in $DD_CACHE (default /tmp/bridge-dd-cache.json).

import '../src/bots/allBotKits.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { bridge } from '../src/games/bridge.js';
import { highCardPoints, makeBridgeBidder } from '../src/bots/bridgeBidder.js';
import { BRIDGE_PERSONAS } from '../src/bots/bridgePersona.js';
import { mulberry32 } from '../src/modules/prng.js';
import { encodeCard } from '../src/modules/doubleDummy.js';
import { ddsPar, ddsTable, loadDdsSolver } from '../src/modules/ddsSolver.js';
import { bridgeContractScore, impsFromDiff, vulnerabilityForBoard } from '../src/modules/scoring.js';
import { teamOf, CROSS_TABLE } from '../src/core/types.js';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { BiddingAgreements, Call, Card, Contract, SeatIndex, StandardSuit, Strain } from '../src/core/types.js';

const STRAINS: readonly Strain[] = ['clubs', 'diamonds', 'hearts', 'spades', 'notrump'];
const GLYPH: Record<Strain, string> = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠', notrump: 'NT' };
const gameLevel = (s: Strain): number => (s === 'notrump' ? 3 : s === 'hearts' || s === 'spades' ? 4 : 5);
const SEAT = ['S', 'W', 'N', 'E'];

function arg(name: string, dflt: string): string {
  const a = process.argv.find((x) => x.startsWith(`--${name}=`));
  return a ? a.slice(name.length + 3) : dflt;
}

const N = Number(process.argv.slice(2).find((a) => /^\d+$/.test(a)) ?? 500);
const baseSeed = Number(arg('seed', '1'));
const persona = BRIDGE_PERSONAS[arg('persona', 'standard')]!;
const system = arg('system', 'sa') as 'sa' | 'forcingClub';
const numExamples = Number(arg('examples', '8'));
const kind = arg('kind', 'imps'); // imps: worst stop-short boards · part: game makeable, stopped in a partscore · slam: slam makeable, stopped short
const agreements: BiddingAgreements | undefined = system === 'sa' ? undefined : { systems: [system, system] };
// --bidder=<path to another bridgeBidder.ts>: grade that bidder instead (e.g. main's).
// --simulate: the Strategist's bidder (final placements reviewed by simulation, bridgeSimulate.ts).
const simulate = process.argv.includes('--simulate');
let bidder = makeBridgeBidder(persona, { simulate });
// --baseline=<path to another bridgeBidder.ts> (e.g. a worktree of main): duplicate
// match, this bidder vs that one, both tables scored at double dummy.
const baselinePath = arg('baseline', '');

const callStr = (c: Call): string =>
  c.kind === 'pass' ? 'P' : c.kind === 'double' ? 'X' : c.kind === 'redouble' ? 'XX' : `${c.level}${GLYPH[c.strain]}`;
function handStr(hand: readonly Card[]): string {
  const ch = (r: number) => (r === 14 ? 'A' : r === 13 ? 'K' : r === 12 ? 'Q' : r === 11 ? 'J' : r === 10 ? 'T' : String(r));
  return (['spades', 'hearts', 'diamonds', 'clubs'] as StandardSuit[])
    .map((s) => GLYPH[s] + (hand.filter((c) => c.suit === s).map((c) => c.rank).sort((a, b) => b - a).map(ch).join('') || '-'))
    .join(' ');
}

interface Tally {
  gameable: number; bidGame: number; partscore: number; oppsBought: number; passedOut: number;
  slamable: number; bidSlam: number; grandable: number; bidGrand: number;
  declared: number; failed: number; failedGameOrMore: number;
}
const tally: Tally = {
  gameable: 0, bidGame: 0, partscore: 0, oppsBought: 0, passedOut: 0,
  slamable: 0, bidSlam: 0, grandable: 0, bidGrand: 0, declared: 0, failed: 0, failedGameOrMore: 0,
};
let slamsBid = 0, slamsMade = 0;
let impsLow = 0, impsHigh = 0, impsAbs = 0, boardsLow = 0, boardsHigh = 0;
const examples: string[] = [];
const byCat: Record<string, number> = {};
const slamBuckets: Record<string, number> = {};

const CACHE = process.env.DD_CACHE ?? '/tmp/bridge-dd-cache.json';
const cache: Record<string, { table: number[][]; par: { nsScore: number; contracts: readonly string[] } }> =
  existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};

async function main(): Promise<void> {
  if (!(await loadDdsSolver())) throw new Error('DDS failed to load');
  if (baselinePath) return duplicate();
  const other = arg('bidder', '');
  if (other) bidder = ((await import(other)) as { makeBridgeBidder: typeof makeBridgeBidder }).makeBridgeBidder(persona as never);
  const t0 = Date.now();
  for (let i = 0; i < N; i++) {
    const seed = baseSeed * 100_003 + i;
    const boardNumber = (i % 16) + 1;
    const base = makeMatch(bridge);
    const match = { ...base, handNumber: boardNumber - 1, dealer: (((i % 4) - 1 + 4) % 4) as SeatIndex };
    let state = dealHand(bridge, match, mulberry32(seed));
    const hands = state.hands.map((h) => [...h]);
    const dealer = state.phase.kind === 'auction' ? state.phase.toCall : (0 as SeatIndex);
    const auction: Call[] = [];
    for (let guard = 0; state.phase.kind === 'auction' && guard < 80; guard++) {
      const seat = state.phase.toCall;
      const call = bidder({ state, def: bridge, seat, rng: mulberry32(seed + seat), ...(agreements ? { agreements } : {}) });
      auction.push(call);
      state = applyMove(bridge, state, { kind: 'call', seat, call });
    }
    const contract: Contract | null = state.contract ?? null;
    const enc = hands.map((h) => h.map(encodeCard));
    const vul = vulnerabilityForBoard(boardNumber);
    // The deal stream is fixed by the seed, so DD results are cached across runs.
    const key = String(seed);
    const cached = cache[key] ?? (cache[key] = { table: ddsTable(enc), par: ddsPar(enc, dealer, vul) });
    const table = cached.table; // [strain][seat]
    const par = cached.par;

    const sideOf = (s: SeatIndex) => teamOf(CROSS_TABLE, s);
    const best = (side: 0 | 1, strain: number) =>
      Math.max(...([0, 1, 2, 3] as SeatIndex[]).filter((s) => sideOf(s) === side).map((s) => table[strain]![s]!));

    let partNote = false;
    let forceExample = false;
    let ddTricks = 0;
    let nsScore = 0;
    if (contract) {
      ddTricks = table[STRAINS.indexOf(contract.strain)]![contract.declarer]!;
      const dSide = sideOf(contract.declarer);
      const res = bridgeContractScore(contract, ddTricks, dSide === 0 ? vul.ns : vul.ew);
      const forDecl = res.side - res.defenders;
      nsScore = dSide === 0 ? forDecl : -forDecl;
    }
    // ddsPar is N-S's score; DDS's North-South are our seats 2 and 0 = side 0.
    const diff = nsScore - par.nsScore;

    for (const side of [0, 1] as const) {
      const canGame = STRAINS.some((st, k) => best(side, k) >= 6 + gameLevel(st));
      const canSlam = STRAINS.some((_, k) => best(side, k) >= 12);
      const canGrand = STRAINS.some((_, k) => best(side, k) >= 13);
      const ours = contract !== null && sideOf(contract.declarer) === side;
      const reachedGame = ours && contract!.level >= gameLevel(contract!.strain);
      if (ours) {
        tally.declared++;
        if (contract!.level >= 6) { slamsBid++; if (ddTricks >= 6 + contract!.level) slamsMade++; }
        if (ddTricks < 6 + contract!.level) {
          tally.failed++;
          if (reachedGame) tally.failedGameOrMore++;
        }
      }
      if (canGame) {
        tally.gameable++;
        if (reachedGame) tally.bidGame++;
        else if (ours) { tally.partscore++; if (kind === 'part') partNote = true; }
        else if (contract) tally.oppsBought++;
        else tally.passedOut++;
      }
      if (canSlam) {
        tally.slamable++;
        if (ours && contract!.level >= 6) tally.bidSlam++;
        else if (kind === 'slam') partNote = true;
      }
      if (canGrand) { tally.grandable++; if (ours && contract!.level === 7) tally.bidGrand++; }
    }

    const imps = impsFromDiff(diff);
    {
      // Where the IMPs went, by the par contract's kind.
      const pc = par.contracts[0] ?? '';
      const lvl = Number(pc[0] ?? 0);
      const madeTable = contract ? ddTricks >= 6 + contract.level : true;
      const cat = !contract ? 'passed out'
        : !madeTable ? 'went down'
        : pc.includes('*') ? 'par is a doubled sacrifice'
        : lvl >= 6 ? 'missed slam'
        : lvl >= 3 && (pc[1] === 'N' ? lvl >= 3 : 'HS'.includes(pc[1] ?? '') ? lvl >= 4 : lvl >= 5) ? 'missed game'
        : 'partscore battle';
      if (imps > 0) byCat[cat] = (byCat[cat] ?? 0) + imps;
      if (cat === 'missed slam' && imps > 0) {
        const ps = pc.includes('-NS') ? [0, 2] : [1, 3];
        const hc = (h: readonly Card[]) => h.reduce((a, c) => a + (c.rank > 10 ? c.rank - 10 : 0), 0);
        const comb = hc(hands[ps[0]!]!) + hc(hands[ps[1]!]!);
        const fitLen = Math.max(...(['clubs', 'diamonds', 'hearts', 'spades'] as const).map((st) => hands[ps[0]!]!.filter((c) => c.suit === st).length + hands[ps[1]!]!.filter((c) => c.suit === st).length));
        const b = comb >= 33 ? '33+' : comb >= 30 ? '30-32' : comb >= 27 ? '27-29' : '<27';
        slamBuckets[b] = (slamBuckets[b] ?? 0) + imps;
        if (kind === 'slam33' && comb >= 30 && examples.length < numExamples)
          examples.push(`seed ${seed} comb ${comb} fit ${fitLen} par ${pc} contract ${contract ? `${contract.level}${GLYPH[contract.strain]} ${SEAT[contract.declarer]}` : '-'}\n  auction: ${auction.map(callStr).join(' ')}\n` + ([0, 1, 2, 3] as SeatIndex[]).map((x) => `  ${SEAT[x]}: ${handStr(hands[x]!)}`).join('\n'));
      }
    }
    if ((kind === 'part' || kind === 'slam') && partNote) forceExample = true;
    impsAbs += imps;
    // "Too low": the side that should have scored more stopped short (its contract made, or it never declared).
    const declSide = contract ? sideOf(contract.declarer) : -1;
    const declMade = contract ? ddTricks >= 6 + contract.level : true;
    if (imps > 0) {
      if (contract && !declMade) { impsHigh += imps; boardsHigh++; }
      else { impsLow += imps; boardsLow++; }
    }
    if (kind !== 'slam33' && (kind === 'part' || kind === 'slam' ? forceExample : imps >= 6 && declMade) && examples.length < numExamples) {
      const side = diff < 0 ? 0 : 1; // the side par favours over the table result
      void declSide;
      examples.push(
        `seed ${seed} board ${boardNumber} dealer ${SEAT[dealer]}  contract ${contract ? `${contract.level}${GLYPH[contract.strain]} ${SEAT[contract.declarer]} (${ddTricks} DD tricks)` : 'passed out'}  par ${par.contracts.join(',')} ${par.nsScore}  loses ${imps} IMPs (side ${side === 0 ? 'NS' : 'EW'})\n` +
        `  auction: ${auction.map(callStr).join(' ')}\n` +
        ([0, 1, 2, 3] as SeatIndex[]).map((s) => `  ${SEAT[s]}: ${handStr(hands[s]!)}`).join('\n'),
      );
    }
  }
  writeFileSync(CACHE, JSON.stringify(cache));
  const pct = (a: number, b: number) => (b ? `${((100 * a) / b).toFixed(1)}%` : 'n/a');
  const t = tally;
  console.log(`Bridge bidding vs double dummy — N=${N} deals, seed=${baseSeed}, persona=${persona.name}, system=${system} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  console.log(`Game makeable (DD) for a side: ${t.gameable} times`);
  console.log(`  bid game+       ${pct(t.bidGame, t.gameable)}`);
  console.log(`  partscore       ${pct(t.partscore, t.gameable)}`);
  console.log(`  opps bought it  ${pct(t.oppsBought, t.gameable)}`);
  console.log(`  passed out      ${pct(t.passedOut, t.gameable)}`);
  console.log(`Small slam makeable: ${t.slamable} — bid slam ${pct(t.bidSlam, t.slamable)}`);
  console.log(`Grand makeable: ${t.grandable} — bid grand ${pct(t.bidGrand, t.grandable)}`);
  console.log(`Slams bid: ${slamsBid}, making double dummy ${pct(slamsMade, slamsBid)}`);
  console.log(`Contracts that fail DD: ${pct(t.failed, t.declared)} of ${t.declared} (games+ failing: ${t.failedGameOrMore})`);
  console.log(`IMPs vs par: mean ${(impsAbs / N).toFixed(2)}/board; too low ${(impsLow / N).toFixed(2)} (${boardsLow} boards), too high ${(impsHigh / N).toFixed(2)} (${boardsHigh} boards)`);
  console.log('IMPs lost vs par by kind (per board): ' + Object.entries(byCat).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(v / N).toFixed(2)}`).join(' · '));
  console.log('Missed-slam IMPs by the par side\'s combined HCP (per board): ' + Object.entries(slamBuckets).map(([k, v]) => `${k} ${(v / N).toFixed(2)}`).join(' · '));
  if (examples.length) console.log('\nWorst stop-short examples:\n' + examples.join('\n\n'));
}

type Bidder = typeof bidder;
function auctionResult(seed: number, boardNumber: number, dealerPrev: SeatIndex, bidders: readonly Bidder[]) {
  const match = { ...makeMatch(bridge), handNumber: boardNumber - 1, dealer: dealerPrev };
  let state = dealHand(bridge, match, mulberry32(seed));
  const hands = state.hands.map((h) => [...h]);
  const dealer = state.phase.kind === 'auction' ? state.phase.toCall : (0 as SeatIndex);
  for (let guard = 0; state.phase.kind === 'auction' && guard < 80; guard++) {
    const seat = state.phase.toCall;
    const call = bidders[seat]!({ state, def: bridge, seat, rng: mulberry32(seed + seat), ...(agreements ? { agreements } : {}) });
    state = applyMove(bridge, state, { kind: 'call', seat, call });
  }
  return { hands, dealer, contract: state.contract ?? null };
}

async function duplicate(): Promise<void> {
  const mod = (await import(baselinePath)) as { makeBridgeBidder: typeof makeBridgeBidder };
  const base = mod.makeBridgeBidder((BRIDGE_PERSONAS[arg('baseline-persona', persona.id)] ?? persona) as never);
  const t0 = Date.now();
  const imps: number[] = [];
  let differ = 0;
  // --only=strong2c: skip deals with no 22+ HCP hand, so N counts the boards
  // where a strong 2♣ can be opened (about one deal in sixty).
  const onlyStrong = arg('only', '') === 'strong2c';
  for (let i = 0, n = 0; n < N; i++) {
    const seed = baseSeed * 100_003 + i;
    if (onlyStrong && !dealHand(bridge, makeMatch(bridge), mulberry32(seed)).hands.some((h) => highCardPoints(h) >= 22)) continue;
    n++;
    const boardNumber = (i % 16) + 1;
    const dealerPrev = (((i % 4) - 1 + 4) % 4) as SeatIndex;
    const vul = vulnerabilityForBoard(boardNumber);
    const nsAt = (bidders: readonly Bidder[]): { score: number; label: string } => {
      const r = auctionResult(seed, boardNumber, dealerPrev, bidders);
      const enc = r.hands.map((h) => h.map(encodeCard));
      const key = String(seed);
      const cached = cache[key] ?? (cache[key] = { table: ddsTable(enc), par: ddsPar(enc, r.dealer, vul) });
      if (!r.contract) return { score: 0, label: 'pass' };
      const c = r.contract;
      const tricks = cached.table[STRAINS.indexOf(c.strain)]![c.declarer]!;
      const nsDecl = teamOf(CROSS_TABLE, c.declarer) === 0;
      const res = bridgeContractScore(c, tricks, nsDecl ? vul.ns : vul.ew);
      const forDecl = res.side - res.defenders;
      return { score: nsDecl ? forDecl : -forDecl, label: `${c.level}${GLYPH[c.strain]}${SEAT[c.declarer]}` };
    };
    // Candidate sits N-S at table 1 and E-W at table 2 (seats 0/2 = side 0).
    const t1 = nsAt([bidder, base, bidder, base]);
    const t2 = nsAt([base, bidder, base, bidder]);
    if (t1.label !== t2.label) differ++;
    const d = t1.score - t2.score;
    if (process.env.DUPLIST && t1.label !== t2.label) console.log(`DUP seed ${seed} cand ${t1.label} ${t1.score} base ${t2.label} ${-t2.score === 0 ? 0 : t2.score} imps ${Math.sign(d) * impsFromDiff(d)}`);
    imps.push(Math.sign(d) * impsFromDiff(d));
  }
  writeFileSync(CACHE, JSON.stringify(cache));
  const mean = imps.reduce((a, b) => a + b, 0) / N;
  const sd = Math.sqrt(imps.reduce((a, b) => a + (b - mean) ** 2, 0) / (N - 1));
  const ci = (1.96 * sd) / Math.sqrt(N);
  console.log(`Duplicate at double dummy — candidate (this tree) vs ${baselinePath}: N=${N}, seed=${baseSeed}, persona=${persona.name}, system=${system} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  console.log(`  contracts differ on ${differ} boards; candidate ${mean >= 0 ? '+' : ''}${mean.toFixed(2)} ± ${ci.toFixed(2)} IMPs/board (95% CI)`);
}

void main();
