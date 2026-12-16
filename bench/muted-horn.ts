// The Muted Horn's clear rates: how often a table of bots clears each lot.
//
//   npx tsx bench/muted-horn.ts [--bot=tactician|forecaster|strategist|random]
//       [--seats=3|4|5] [--deals=200] [--lots=1-21] [--postcards=tag|count|card|none]
//       [--partner=novice|random|tactician] [--hard] [--easy] [--seed=1] [--json]
//
// Each lot is dealt `deals` times and played once by a table of `bot`; the
// row gives the lots cleared and a 95 % Wilson interval. `--postcards` forces
// one postcard rule on every lot (the rule comparison in lab/muted-horn.md).
// `--partner` seats that bot in every chair but the first: the stand-in check
// for a search bot that plans as if its partners played its own rules.
import '../src/bots/allBotKits.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { chooseMoveForPhase } from '../src/core/botMove.js';
import { mulberry32 } from '../src/modules/prng.js';
import { MH_EASY, MH_HARD, mutedHornStart, mutedHornWith, type ForcedPostcards } from '../src/games/mutedHorn.js';
import { LAST_LOT, lotAt } from '../src/games/mutedHornLots.js';
import { actorOf } from '../src/sim/runner.js';
import { BOTS } from '../src/bots/index.js';
import type { BotStrategy } from '../src/bots/types.js';
import type { SeatCount } from '../src/core/types.js';

const arg = (name: string): string | undefined => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const flag = (name: string): boolean => process.argv.includes(`--${name}`);

const botNamed = (id: string): BotStrategy => {
  const bot = (BOTS as Readonly<Record<string, BotStrategy | undefined>>)[id];
  if (!bot) throw new Error(`no bot '${id}'`);
  return bot;
};

/** A 95 % Wilson score interval for `k` of `n`. */
export function wilson(k: number, n: number): readonly [number, number] {
  if (n === 0) return [0, 1];
  const z = 1.96;
  const p = k / n;
  const d = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}

const seats = Number(arg('seats') ?? 4) as SeatCount;
const deals = Number(arg('deals') ?? 200);
const seed0 = Number(arg('seed') ?? 1);
const [from, to] = (arg('lots') ?? `1-${LAST_LOT}`).split('-').map(Number) as [number, number | undefined];
/** Failed deals of the lot before this one (--attempts=3 measures the lot with its extra postcards). */
const attempts = Number(arg('attempts') ?? 0);
const forced = arg('postcards') as ForcedPostcards | undefined;
const bot = botNamed(arg('bot') ?? 'tactician');
const partner = arg('partner') ? botNamed(arg('partner')!) : bot;
const houseRules = { ...(flag('hard') ? { [MH_HARD]: true } : {}), ...(flag('easy') ? { [MH_EASY]: true } : {}) };
const def = mutedHornWith(seats, forced);

const rows: { lot: number; name: string; cleared: number; deals: number; lo: number; hi: number; tricks: number }[] = [];
const pct = (x: number): string => `${(100 * x).toFixed(0).padStart(3)}%`;
for (let lot = from; lot <= (to ?? from); lot++) {
  let cleared = 0;
  let tricks = 0;
  for (let d = 0; d < deals; d++) {
    const match = makeMatch(def, { targetScore: 1, aux: { ...mutedHornStart(lot), attempts }, houseRules });
    let hand = dealHand(def, match, mulberry32(seed0 * 100_003 + lot * 1009 + d));
    const rng = mulberry32(seed0 * 7919 + lot * 31 + d);
    const first = actorOf(hand).seat;
    for (let guard = 0; hand.phase.kind !== 'scoring'; guard++) {
      if (guard > 600) throw new Error(`lot ${lot} deal ${d}: the hand did not end`);
      const { seat } = actorOf(hand);
      const move = chooseMoveForPhase(seat === first ? bot : partner, { state: hand, def, seat, rng });
      if (!move) throw new Error(`lot ${lot} deal ${d}: no move`);
      hand = applyMove(def, hand, move);
    }
    if (hand.coop?.result === 'won') cleared++;
    tricks += hand.completedTricks.length;
  }
  const [lo, hi] = wilson(cleared, deals);
  rows.push({ lot, name: lotAt(lot).name, cleared, deals, lo, hi, tricks: tricks / deals });
  if (!flag('json')) console.log(`${String(lot).padStart(2)}  ${lotAt(lot).name.padEnd(22)} ${pct(cleared / deals)}  [${pct(lo)}, ${pct(hi)}]  ${cleared}/${deals}  ${(tricks / deals).toFixed(1)} tricks`);
}
const all = rows.reduce((a, r) => a + r.cleared, 0);
const n = rows.reduce((a, r) => a + r.deals, 0);
const [lo, hi] = wilson(all, n);
if (flag('json')) console.log(JSON.stringify({ seats, bot: bot.id, partner: partner.id, postcards: forced ?? 'lot', houseRules, rows, all, deals: n }));
else console.log(`all ${pct(all / n)}  [${pct(lo)}, ${pct(hi)}]  ${all}/${n}   (${seats} players, ${bot.id}${partner === bot ? '' : ` with ${partner.id} partners`}, postcards ${forced ?? 'as the lot says'})`);
