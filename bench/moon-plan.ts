// The planned moon (Hearts; Black Maria with its house rule): what is it worth
// to the seat that plans one, and how often does it come off?
//
// One chair, rotating, seats the bot with a given nerve (`--nerve`, default 0)
// against a table of `--opp`; the same deals are played again with the same
// bot in that chair and the plan switched off (or at `--against=<nerve>`).
// Reports the moons the chair made, the hands it was left holding most of the
// points without one (18 or more: an attempt that failed, or a bad hand), and
// the chair's edge over the table, plan minus control, paired by deal.
//
//   npx tsx bench/moon-plan.ts hearts --hands=400 [--nerve=0] [--against=off] [--opp=tactician] [--bot=forecaster] [--seed=1] [--seats=4]
//   npx tsx bench/moon-plan.ts blackMaria --rule=shootTheMoon --hands=400
//   npx tsx bench/moon-plan.ts hearts --table --hands=400 [--nerve=1]   every chair plans: moons a hundred hands

import { GAMES } from '../src/games/index.js';
import { BOTS } from '../src/bots/index.js';
import { prepareBots, withTemperament, type BotStrategy } from '../src/bots/types.js';
import { atSeats, playingSeats, type HandState, type SeatIndex } from '../src/core/types.js';
import { finalizeHand, makeMatch } from '../src/core/engine.js';
import { houseRuleArgs, playHand, withHouseRules } from '../src/sim/runner.js';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string): string => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const bot = BOTS[opt('bot', 'forecaster')];
const opp = BOTS[opt('opp', 'tactician')];
const game = GAMES[args[0] as keyof typeof GAMES];
if (!bot || !opp || !game) {
  console.error('Usage: tsx bench/moon-plan.ts <game> [--hands=400] [--nerve=0] [--against=off] [--opp=tactician] [--bot=forecaster] [--seed=1] [--seats=4] [--rule=<house rule>]');
  process.exit(2);
}
const hands = Number(opt('hands', '400'));
const seed = Number(opt('seed', '1'));
const nerveOf = (v: string): number => (v === 'off' ? -Infinity : Number(v));
const nerve = nerveOf(opt('nerve', '0'));
const against = nerveOf(opt('against', 'off'));
const sized = args.some((a) => a.startsWith('--seats=')) ? atSeats(game, Number(opt('seats', '4'))) : game;
const def = withHouseRules(sized, houseRuleArgs(args));
await prepareBots([bot, opp, BOTS.tactician!], def);

const seats = playingSeats(def);
const plan = withTemperament(bot, { nerve });
const control = withTemperament(bot, { nerve: against });
const tactician = BOTS.tactician!;
const HANDS_PER_MATCH = 4;
const BUST = 18;
const all = <T>(f: (s: number) => T): T[] => [0, 1, 2, 3, 4, 5].map(f);
const edge = (final: HandState, chair: SeatIndex): number => {
  if (final.phase.kind !== 'scoring') return 0;
  const s = final.phase.result.handScores;
  const others = seats.filter((x) => x !== chair);
  return others.reduce<number>((t, x) => t + (s[x] ?? 0), 0) / others.length - (s[chair] ?? 0);
};
const tally = { plan: { moons: 0, busts: 0, suffered: 0 }, control: { moons: 0, busts: 0, suffered: 0 } };
const note = (final: HandState, chair: SeatIndex, t: { moons: number; busts: number; suffered: number }): void => {
  if (final.phase.kind !== 'scoring') return;
  const shooter = final.phase.result.shotTheMoon;
  if (shooter === chair) t.moons++;
  else if (shooter !== undefined) t.suffered++;
  else if ((final.phase.result.handScores[chair] ?? 0) >= BUST) t.busts++;
};
if (args.includes('--table')) {
  // Every chair plans (at `--nerve`): how often does the table see a moon?
  const table = all(() => plan);
  let moons = 0;
  let busts = 0;
  let played = 0;
  for (let m = 0; played < hands; m++) {
    let match = makeMatch(def, { targetScore: 100_000 });
    for (let h = 0; h < HANDS_PER_MATCH && played < hands; h++) {
      const dealSeed = (seed * 100_003 + m * 1009) * 31 + h * 7919;
      const final = playHand(def, table, match, dealSeed);
      played++;
      if (final.phase.kind === 'scoring') {
        if (final.phase.result.shotTheMoon !== undefined) moons++;
        else if (final.phase.result.handScores.some((x) => x >= BUST)) busts++;
      }
      match = finalizeHand(def, playHand(def, all(() => tactician), match, dealSeed), match);
    }
  }
  console.log(`${def.id} (${seats.length} seats), a table of ${bot.id} at ${nerve === -Infinity ? 'plan off' : `nerve ${nerve}`}, ${played} hands, seed ${seed}`);
  console.log(`  a moon in ${moons} hands (${((100 * moons) / played).toFixed(1)} %), a seat left with ${BUST}+ points in ${busts} (${((100 * busts) / played).toFixed(1)} %)`);
  console.log(`TABLE ${JSON.stringify({ n: played, moons, busts })}`);
  process.exit(0);
}

const diffs: number[] = [];
let n = 0;
for (let m = 0; n < hands; m++) {
  const chair = seats[m % seats.length]!;
  // The match around the hands (dealer, pass direction) is advanced by a quick Tactician table.
  let match = makeMatch(def, { targetScore: 100_000 });
  for (let h = 0; h < HANDS_PER_MATCH && n < hands; h++) {
    const dealSeed = (seed * 100_003 + m * 1009) * 31 + h * 7919;
    const lineup = (mine: BotStrategy): BotStrategy[] => all((s) => (s === chair ? mine : opp));
    const a = playHand(def, lineup(plan), match, dealSeed);
    const b = playHand(def, lineup(control), match, dealSeed);
    note(a, chair, tally.plan);
    note(b, chair, tally.control);
    diffs.push(edge(a, chair) - edge(b, chair));
    n++;
    match = finalizeHand(def, playHand(def, all(() => tactician), match, dealSeed), match);
  }
}
const mean = diffs.reduce((x, y) => x + y, 0) / diffs.length;
const sd = Math.sqrt(diffs.reduce((x, y) => x + (y - mean) ** 2, 0) / (diffs.length - 1));
const half = (1.96 * sd) / Math.sqrt(diffs.length);
const label = (v: number): string => (v === -Infinity ? 'off' : `nerve ${v}`);
const row = (name: string, t: { moons: number; busts: number; suffered: number }): string =>
  `  ${name.padEnd(10)} moons made ${t.moons} (${((100 * t.moons) / n).toFixed(1)} %), left with ${BUST}+ points ${t.busts} (${((100 * t.busts) / n).toFixed(1)} %), moons suffered ${t.suffered}`;
console.log(`${def.id} (${seats.length} seats), ${bot.id} planning a moon against ${seats.length - 1} × ${opp.id}, ${n} hands, seed ${seed}`);
console.log(row(label(nerve), tally.plan));
console.log(row(label(against), tally.control));
console.log(`  the chair's edge over the table, ${label(nerve)} minus ${label(against)} on the same deals: ${mean >= 0 ? '+' : ''}${mean.toFixed(2)} ± ${half.toFixed(2)} points a hand`);
console.log(`RAW ${JSON.stringify({ n, mean, sd, plan: tally.plan, control: tally.control })}`);
