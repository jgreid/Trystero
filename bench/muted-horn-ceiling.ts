// The Muted Horn's ceiling: what a table that could see every hand would clear.
//
//   npx tsx bench/muted-horn-ceiling.ts [--seats=3|4|5] [--deals=100] [--lots=1-49]
//       [--bot=forecaster|tactician|none] [--budget=2000000] [--blunders] [--seed=1] [--json]
//
// Each deal of a lot (the same deals as bench/muted-horn.ts for a seed) is
// solved with all hands open: an exhaustive search over the claims and the
// cards for ANY line that clears the lot. A deal the search proves has no such
// line is IMPOSSIBLE as dealt; one it could not settle inside `budget` nodes is
// counted apart. The share of deals with a line is the ceiling: no table,
// however it signals, clears more.
//
// With `--bot`, the same deal is then played by a table of that bot and the
// row sets its clear rate beside the ceiling. With `--blunders`, every bot
// move is checked against the solver too: a move from a position that still
// had a clearing line to one that has none is counted by the phase it was
// made in (claim, lead, follow). A bot cannot see the other hands, so some of
// these are honest guesses; the count is where to look, not a verdict.
import '../src/bots/allBotKits.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { chooseMoveForPhase } from '../src/core/botMove.js';
import { mulberry32 } from '../src/modules/prng.js';
import { MH_EASY, MH_HARD, mutedHornStart, mutedHornWith } from '../src/games/mutedHorn.js';
import { LAST_LOT, lotAt } from '../src/games/mutedHornLots.js';
import { OutOfBudget, solveDeal } from '../src/bots/mutedHornSolver.js';
import { actorOf } from '../src/sim/runner.js';
import { BOTS } from '../src/bots/index.js';
import type { BotStrategy } from '../src/bots/types.js';
import type { Move, SeatCount } from '../src/core/types.js';

/** A 95 % Wilson score interval for `k` of `n`. */
function wilson(k: number, n: number): readonly [number, number] {
  if (n === 0) return [0, 1];
  const z = 1.96;
  const p = k / n;
  const d = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / d;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}

const isMain = process.argv[1]?.endsWith('muted-horn-ceiling.ts') ?? false;
if (isMain) {
  const arg = (name: string): string | undefined => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
  const flag = (name: string): boolean => process.argv.includes(`--${name}`);
  const seats = Number(arg('seats') ?? 4) as SeatCount;
  const deals = Number(arg('deals') ?? 100);
  const seed0 = Number(arg('seed') ?? 1);
  const budget = Number(arg('budget') ?? 2_000_000);
  const [from, to] = (arg('lots') ?? `1-${LAST_LOT}`).split('-').map(Number) as [number, number | undefined];
  const botId = arg('bot') ?? 'forecaster';
  const bot = botId === 'none' ? null : ((BOTS as Readonly<Record<string, BotStrategy | undefined>>)[botId] ?? null);
  const houseRules = { ...(flag('hard') ? { [MH_HARD]: true } : {}), ...(flag('easy') ? { [MH_EASY]: true } : {}) };
  const def = mutedHornWith(seats);
  const pct = (x: number): string => `${(100 * x).toFixed(0).padStart(3)}%`;
  const rows: unknown[] = [];
  const total = { can: 0, cannot: 0, unknown: 0, cleared: 0, deals: 0, claim: 0, lead: 0, follow: 0 };

  for (let lot = from; lot <= (to ?? from); lot++) {
    const row = { lot, name: lotAt(lot).name, can: 0, cannot: 0, unknown: 0, cleared: 0, deals, claim: 0, lead: 0, follow: 0, examples: [] as string[] };
    for (let d = 0; d < deals; d++) {
      const match = makeMatch(def, { targetScore: 1, aux: mutedHornStart(lot), houseRules });
      let hand = dealHand(def, match, mulberry32(seed0 * 100_003 + lot * 1009 + d));
      let possible: boolean | null;
      try {
        const solved = solveDeal(def, hand, budget);
        possible = solved.clears;
        if (possible) {
          // The line is replayed on the engine: a ceiling the rules themselves agree with.
          let s = hand;
          for (const m of solved.moves) {
            while (s.phase.kind === 'briefing' && s.phase.step === 'signal') s = applyMove(def, s, { kind: 'signal', seat: s.phase.toAct, card: null });
            s = applyMove(def, s, m);
          }
          if (s.phase.kind !== 'scoring' || s.coop?.result !== 'won') throw new Error(`lot ${lot} deal ${d}: the solver's line does not clear the lot on the engine`);
        }
      } catch (e) {
        if (!(e instanceof OutOfBudget)) throw e;
        possible = null;
      }
      if (possible === true) row.can++;
      else if (possible === false) row.cannot++;
      else row.unknown++;
      if (!bot) continue;
      const rng = mulberry32(seed0 * 7919 + lot * 31 + d);
      let alive = possible === true;
      for (let guard = 0; hand.phase.kind !== 'scoring'; guard++) {
        if (guard > 600) throw new Error(`lot ${lot} deal ${d}: the hand did not end`);
        const { seat } = actorOf(hand);
        const move: Move | null = chooseMoveForPhase(bot, { state: hand, def, seat, rng });
        if (!move) throw new Error(`lot ${lot} deal ${d}: no move`);
        const before = hand;
        hand = applyMove(def, hand, move);
        if (flag('blunders') && alive && (move.kind === 'claim' || move.kind === 'play')) {
          let still: boolean;
          try {
            still = solveDeal(def, hand, budget).clears;
          } catch (e) {
            if (!(e instanceof OutOfBudget)) throw e;
            alive = false; // Unsettled: stop judging this deal.
            continue;
          }
          if (!still) {
            alive = false;
            const phase = move.kind === 'claim' ? 'claim' : before.phase.kind === 'playing' && before.phase.trick.plays.length === 0 ? 'lead' : 'follow';
            row[phase]++;
            if (row.examples.length < 3) row.examples.push(`deal ${d} trick ${before.completedTricks.length + 1} seat ${seat} ${phase} ${move.kind === 'play' ? move.card.id : `task ${move.task}${move.value !== undefined ? `=${move.value}` : ''}`}`);
          }
        }
      }
      if (hand.coop?.result === 'won') row.cleared++;
    }
    rows.push(row);
    for (const k of ['can', 'cannot', 'unknown', 'cleared', 'deals', 'claim', 'lead', 'follow'] as const) total[k] += row[k];
    if (!flag('json')) {
      const [lo, hi] = wilson(row.can, deals);
      console.log(
        `${String(lot).padStart(2)}  ${row.name.padEnd(22)} ceiling ${pct(row.can / deals)} [${pct(lo)}, ${pct(Math.min(1, hi + row.unknown / deals))}]  impossible ${row.cannot}  unsettled ${row.unknown}` +
          (bot ? `  ${bot.id} ${pct(row.cleared / deals)}` : '') +
          (flag('blunders') ? `  lost at claim ${row.claim} lead ${row.lead} follow ${row.follow}` : ''),
      );
      if (flag('examples')) for (const e of row.examples) console.log(`      ${e}`);
    }
  }
  if (flag('json')) console.log(JSON.stringify({ seats, bot: bot?.id ?? null, budget, houseRules, rows, total }));
  else
    console.log(
      `all ceiling ${pct(total.can / total.deals)}  impossible ${total.cannot}  unsettled ${total.unknown}` +
        (bot ? `  ${bot.id} ${pct(total.cleared / total.deals)}` : '') +
        (flag('blunders') ? `  lost at claim ${total.claim} lead ${total.lead} follow ${total.follow}` : '') +
        `  (${seats} players, ${total.deals} deals)`,
    );
}
