// What facing a bidding style is worth at the player's own table.
//
// At a table the opponents may bid in a style of their own (bridgePersona.ts:
// Standard, Dasher, Anchor; `BiddingAgreements.styles`), disclosed through the
// explanations. This bench asks what that does to the player's side: every
// deal is bid twice with the same North-South (Standard, on the Forcing 1♣ the
// app seats there), once against Standard East-West and once against the
// styled pair, and both contracts are scored at double dummy. The difference,
// in IMPs from North-South's side, is what that pair of opponents costs or
// gives away in the bidding alone (card play is the same bot either way, bar
// the opening-lead disposition, which double dummy does not see).
//
// Usage:
//   tsx bench/bridge-table-styles.ts [N=1500] [--seed=1]
//   DD results are cached by seed in $DD_CACHE (default /tmp/bridge-dd-cache.json),
//   the cache bench/bridge-dd-eval.ts keeps; an uncached board takes ~0.6 s.

import '../src/bots/allBotKits.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { bridge } from '../src/games/bridge.js';
import { bridgeBidder } from '../src/bots/bridgeBidder.js';
import { mulberry32 } from '../src/modules/prng.js';
import { encodeCard } from '../src/modules/doubleDummy.js';
import { ddsTable, loadDdsSolver } from '../src/modules/ddsSolver.js';
import { bridgeContractScore, impsFromDiff, vulnerabilityForBoard } from '../src/modules/scoring.js';
import { teamOf, CROSS_TABLE } from '../src/core/types.js';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { BiddingAgreements, BiddingStyleId, SeatIndex, Strain } from '../src/core/types.js';

const STRAINS: readonly Strain[] = ['clubs', 'diamonds', 'hearts', 'spades', 'notrump'];
const arg = (name: string, dflt: string): string => {
  const a = process.argv.find((x) => x.startsWith(`--${name}=`));
  return a ? a.slice(name.length + 3) : dflt;
};
const N = Number(process.argv.slice(2).find((a) => /^\d+$/.test(a)) ?? 1500);
const baseSeed = Number(arg('seed', '1'));
const CACHE = process.env.DD_CACHE ?? '/tmp/bridge-dd-cache.json';
const cache: Record<string, { table: number[][] }> = existsSync(CACHE) ? (JSON.parse(readFileSync(CACHE, 'utf8')) as Record<string, { table: number[][] }>) : {};

/** North-South's score on one deal, bid with West and East in the given styles, at double-dummy tricks. */
function nsScore(seed: number, board: number, dealerPrev: SeatIndex, west: BiddingStyleId, east: BiddingStyleId): number {
  const agreements: BiddingAgreements = { systems: ['forcingClub', 'sa'], styles: ['standard', west, 'standard', east] };
  const match = { ...makeMatch(bridge), handNumber: board - 1, dealer: dealerPrev };
  let state = dealHand(bridge, match, mulberry32(seed));
  const hands = state.hands.map((h) => h.map(encodeCard));
  for (let guard = 0; state.phase.kind === 'auction' && guard < 80; guard++) {
    const seat = state.phase.toCall;
    state = applyMove(bridge, state, { kind: 'call', seat, call: bridgeBidder({ state, def: bridge, seat, rng: mulberry32(seed + seat), agreements }) });
  }
  const c = state.contract;
  if (!c) return 0;
  const table = (cache[String(seed)] ?? (cache[String(seed)] = { table: ddsTable(hands) })).table;
  const vul = vulnerabilityForBoard(board);
  const nsDeclares = teamOf(CROSS_TABLE, c.declarer) === 0;
  const res = bridgeContractScore(c, table[STRAINS.indexOf(c.strain)]![c.declarer]!, nsDeclares ? vul.ns : vul.ew);
  const forDeclarer = res.side - res.defenders;
  return nsDeclares ? forDeclarer : -forDeclarer;
}

async function main(): Promise<void> {
  await loadDdsSolver();
  const pairs: readonly (readonly [BiddingStyleId, BiddingStyleId])[] = [
    ['dasher', 'dasher'], ['anchor', 'anchor'], ['dasher', 'anchor'], ['dasher', 'standard'], ['anchor', 'standard'],
  ];
  const imps = pairs.map(() => [] as number[]);
  const differ = pairs.map(() => 0);
  for (let i = 0; i < N; i++) {
    const seed = baseSeed * 100_003 + i;
    const board = (i % 16) + 1;
    const dealerPrev = (((i % 4) - 1 + 4) % 4) as SeatIndex;
    const plain = nsScore(seed, board, dealerPrev, 'standard', 'standard');
    pairs.forEach(([w, e], k) => {
      // Each pair sits both ways round (West-East and East-West), half a board each way.
      const styled = i % 2 === 0 ? nsScore(seed, board, dealerPrev, w, e) : nsScore(seed, board, dealerPrev, e, w);
      const d = styled - plain;
      if (d !== 0) differ[k]!++;
      imps[k]!.push(Math.sign(d) * impsFromDiff(d));
    });
  }
  writeFileSync(CACHE, JSON.stringify(cache));
  console.log(`North-South (Standard) against styled East-West, versus against Standard East-West: ${N} boards, seed ${baseSeed}, bidding scored at double dummy`);
  pairs.forEach(([w, e], k) => {
    const xs = imps[k]!;
    const mean = xs.reduce((a, b) => a + b, 0) / N;
    const sd = Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (N - 1));
    console.log(`  ${`${w} + ${e}`.padEnd(20)} North-South ${mean >= 0 ? '+' : ''}${mean.toFixed(2)} ± ${((1.96 * sd) / Math.sqrt(N)).toFixed(2)} IMPs/board (95% CI); result differs on ${((100 * differ[k]!) / N).toFixed(0)}% of boards`);
  });
}

void main();
