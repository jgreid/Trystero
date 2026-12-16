// The daily dispatch's picks: which deal of each date's lot is the day's.
//
//   npx tsx bench/horn-daily.ts [--from=2026-12-14] [--days=730] [--plays=8] [--lots=3,5,9] [--verbose]
//   npx tsx bench/horn-daily.ts --verify [--skip=0] [--days=736] [--budget=2000000]
//
// For each date, the lot's deals are played in turn (`dispatchAt(key, 0..9)`)
// by a table of four Forecasters, `plays` times each with different streams,
// and the pick is the first deal the table cleared at least as often as the
// date's weekday asks (`NEED`, of eight: Monday 6 down to Sunday 2); when none
// of the ten does, the one cleared most. Prints the picks as one string of
// digits, a digit a day, for `PICKS` in src/ui/data/hornDaily.ts (`PICKS_FROM`
// is `--from`). Recorded picks are never re-run: extend the string, do not
// replace the days already played. `--lots` plays only the dates of those lots and
// copies the record for the rest: for when a lot's orders change (start `--from`
// after the last day already played). About 2 s a date; run a few ranges side by
// side and join them. `--verify` checks the record against the open-hands
// solver: every pick should have a line that clears it (exit 1 when one has none).
import '../src/bots/allBotKits.js';
import { applyMove } from '../src/core/engine.js';
import { chooseMoveForPhase } from '../src/core/botMove.js';
import { mulberry32 } from '../src/modules/prng.js';
import { mutedHorn } from '../src/games/mutedHorn.js';
import { actorOf } from '../src/sim/runner.js';
import { BOTS } from '../src/bots/index.js';
import { OutOfBudget, solveDeal } from '../src/bots/mutedHornSolver.js';
import { PICKS, PICKS_FROM, dailyDispatch, dispatchAt } from '../src/ui/data/hornDaily.js';
import { addDays, dayNumber } from '../src/wire/dayKeys.js';

const arg = (name: string): string | undefined => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const from = arg('from') ?? '2026-12-14';
const days = Number(arg('days') ?? 730);
const plays = Number(arg('plays') ?? 8);
const verbose = process.argv.includes('--verbose');
const onlyLots = arg('lots')?.split(',').map(Number);

/** Clears asked of eight plays, Monday to Sunday. */
const NEED = [6, 5, 4, 4, 3, 3, 2] as const;
const DEALS = 10;
const bot = BOTS.forecaster!;

function cleared(key: string, pick: number): number {
  const deal = dispatchAt(key, pick);
  let won = 0;
  for (let k = 0; k < plays; k++) {
    const rng = mulberry32((deal.seed + 1000 * (k + 1)) >>> 0);
    let hand = deal.hand;
    for (let guard = 0; hand.phase.kind !== 'scoring'; guard++) {
      if (guard > 600) throw new Error(`${key} deal ${pick}: the hand did not end`);
      const { seat } = actorOf(hand);
      const move = chooseMoveForPhase(bot, { state: hand, def: mutedHorn, seat, rng });
      if (!move) throw new Error(`${key} deal ${pick}: no move`);
      hand = applyMove(mutedHorn, hand, move);
    }
    if (hand.coop?.result === 'won') won++;
  }
  return won;
}

// --verify: solve every recorded pick with all hands open (bots/mutedHornSolver.ts) and
// name each date whose deal has no clearing line at all, or that the search could not settle.
if (process.argv.includes('--verify')) {
  let lines = 0;
  const bad: string[] = [];
  const unsettled: string[] = [];
  const first = Number(arg('skip') ?? 0);
  const count = Math.min(PICKS.length, first + Number(arg('days') ?? PICKS.length));
  for (let d = first; d < count; d++) {
    const key = addDays(PICKS_FROM, d);
    const deal = dailyDispatch(key);
    try {
      if (solveDeal(mutedHorn, deal.hand, Number(arg('budget') ?? 2_000_000)).clears) lines++;
      else bad.push(`${key} (lot ${deal.lot.lot})`);
    } catch (e) {
      if (!(e instanceof OutOfBudget)) throw e;
      unsettled.push(`${key} (lot ${deal.lot.lot})`);
    }
  }
  console.log(`${count - first} recorded picks: ${lines} have a clearing line, ${bad.length} have none, ${unsettled.length} unsettled`);
  if (bad.length > 0) console.log(`no line: ${bad.join(', ')}`);
  if (unsettled.length > 0) console.log(`unsettled: ${unsettled.join(', ')}`);
  process.exit(bad.length > 0 ? 1 : 0);
}

let out = '';
let total = 0;
for (let d = 0; d < days; d++) {
  const key = addDays(from, d);
  const weekday = (((dayNumber(key) - 4) % 7) + 7) % 7;
  const need = Math.ceil((NEED[weekday]! * plays) / 8);
  if (onlyLots && !onlyLots.includes(dispatchAt(key, 0).lot.lot)) {
    out += PICKS[dayNumber(key) - dayNumber(PICKS_FROM)] ?? '0';
    continue;
  }
  let best = 0;
  let bestWon = -1;
  for (let pick = 0; pick < DEALS; pick++) {
    const won = cleared(key, pick);
    if (won > bestWon) [best, bestWon] = [pick, won];
    if (won >= need) break;
  }
  out += String(best);
  total += bestWon;
  if (verbose) console.error(`${key} lot ${dispatchAt(key, 0).lot.lot} pick ${best}: ${bestWon}/${plays} (asked ${need})`);
}
console.log(out);
if (!onlyLots) console.error(`${days} days from ${from}: the picked deals were cleared ${total} of ${days * plays} times (${((100 * total) / (days * plays)).toFixed(0)}%)`);
