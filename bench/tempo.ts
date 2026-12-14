// Tempo, the third temperament dial (bots/tempo.ts): what does it change at
// the table, and what does it cost the seat that has it?
//
// Chair mode: one chair, rotating, seats the bot at `--tempo` against a table
// of the same bot playing even; the same deals are played again with the chair
// even too. Reports the chair's edge over its rivals, tempo minus even, paired
// by deal (points a hand, positive is better for the chair in every game).
//
// Table mode (`--table`): every chair forces (+1), then every chair waits
// (−1), on the same deals. Reports what a player would see: the share of the
// first `EARLY` tricks led with a trump, or with the heaviest penalty card's suit
// under it while it is out (a low spade in Hearts), and the trick it fell on.
//
//   npx tsx bench/tempo.ts hearts --tempo=1 --hands=400 [--bot=forecaster] [--seed=1]
//   npx tsx bench/tempo.ts spades --table --hands=200

import { GAMES } from '../src/games/index.js';
import { BOTS } from '../src/bots/index.js';
import { prepareBots, withTemperament, type BotStrategy } from '../src/bots/types.js';
import { avoidancePenalty } from '../src/bots/tactician.js';
import { playingSeats, rankingOf, teamOf, type HandState, type SeatIndex } from '../src/core/types.js';
import { finalizeHand, makeMatch } from '../src/core/engine.js';
import { buildDeck } from '../src/modules/deck.js';
import { playHand } from '../src/sim/runner.js';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string): string => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const bot = BOTS[opt('bot', 'forecaster')];
const def = GAMES[args[0] as keyof typeof GAMES];
if (!bot || !def) {
  console.error('Usage: tsx bench/tempo.ts <game> [--tempo=1] [--table] [--hands=400] [--bot=forecaster] [--seed=1]');
  process.exit(2);
}
const hands = Number(opt('hands', '400'));
const seed = Number(opt('seed', '1'));
const tempo = Number(opt('tempo', '1'));
const tactician = BOTS.tactician!;
await prepareBots([bot, tactician], def);

const seats = playingSeats(def);
const avoid = def.botHints.tacticianStyle === 'pointAvoidance';
const HANDS_PER_MATCH = 4;
const EARLY = 4;
const all = <T>(f: (s: number) => T): T[] => [0, 1, 2, 3, 4, 5].map(f);
const edge = (final: HandState, chair: SeatIndex): number => {
  if (final.phase.kind !== 'scoring') return 0;
  const s = final.phase.result.handScores;
  const rivals = seats.filter((x) => (def.partnerships ? teamOf(def.partnerships, x) !== teamOf(def.partnerships, chair) : x !== chair));
  const d = (s[chair] ?? 0) - rivals.reduce<number>((t, x) => t + (s[x] ?? 0), 0) / rivals.length;
  return avoid ? -d : d;
};
const dealSeedOf = (m: number, h: number): number => (seed * 100_003 + m * 1009) * 31 + h * 7919;

if (args.includes('--table')) {
  const penalty = avoidancePenalty(def, makeMatch(def, { targetScore: 1 }) as unknown as HandState);
  const danger = avoid ? [...buildDeck(def.deck)].sort((a, b) => penalty(b) - penalty(a))[0]! : null;
  const read = (final: HandState, t: { trumpLeads: number; leads: number; fellOn: number; fell: number }): void => {
    const ranking = rankingOf(def, final);
    let out = danger !== null;
    final.completedTricks.forEach((trick, i) => {
      const led = trick.plays[0]?.card;
      if (led && i < EARLY) {
        t.leads++;
        if (trick.trumpSuit !== null && ranking.effectiveSuit(led, trick.trumpSuit) === trick.trumpSuit) t.trumpLeads++;
        // A flushing lead, as the table sees it: the penalty card's suit, under it, while it is out.
        if (danger && out && led.suit === danger.suit && led.rank < danger.rank) t.trumpLeads++;
      }
      if (danger && trick.plays.some((p) => p.card.id === danger.id)) out = false;
      if (danger && trick.plays.some((p) => p.card.id === danger.id)) {
        t.fell++;
        t.fellOn += i + 1;
      }
    });
  };
  const tally = { force: { trumpLeads: 0, leads: 0, fellOn: 0, fell: 0 }, wait: { trumpLeads: 0, leads: 0, fellOn: 0, fell: 0 } };
  let played = 0;
  for (let m = 0; played < hands; m++) {
    let match = makeMatch(def, { targetScore: 100_000 });
    for (let h = 0; h < HANDS_PER_MATCH && played < hands; h++) {
      const dealSeed = dealSeedOf(m, h);
      read(playHand(def, all(() => withTemperament(bot, { tempo: 1 })), match, dealSeed), tally.force);
      read(playHand(def, all(() => withTemperament(bot, { tempo: -1 })), match, dealSeed), tally.wait);
      played++;
      match = finalizeHand(def, playHand(def, all(() => tactician), match, dealSeed), match);
    }
  }
  console.log(`${def.id}, a table of ${bot.id}, forcing (+1) and waiting (−1) on the same ${played} hands, seed ${seed}`);
  for (const [name, t] of [['forcing', tally.force], ['waiting', tally.wait]] as const) {
    console.log(
      `  ${name}: ${avoid ? `its suit led under the heaviest penalty card to ${((100 * t.trumpLeads) / Math.max(1, t.leads)).toFixed(1)} % of the first ${EARLY} tricks; the card fell on trick ${(t.fellOn / Math.max(1, t.fell)).toFixed(2)} on average` : `a trump led to ${((100 * t.trumpLeads) / Math.max(1, t.leads)).toFixed(1)} % of the first ${EARLY} tricks`}`,
    );
  }
  console.log(`TABLE ${JSON.stringify({ n: played, ...tally })}`);
  process.exit(0);
}

const diffs: number[] = [];
let changed = 0;
for (let m = 0; diffs.length < hands; m++) {
  const chair = seats[m % seats.length]!;
  let match = makeMatch(def, { targetScore: 100_000 });
  for (let h = 0; h < HANDS_PER_MATCH && diffs.length < hands; h++) {
    const dealSeed = dealSeedOf(m, h);
    const lineup = (mine: BotStrategy): BotStrategy[] => all((s) => (s === chair ? mine : bot));
    const a = playHand(def, lineup(withTemperament(bot, { tempo })), match, dealSeed);
    const b = playHand(def, lineup(bot), match, dealSeed);
    const d = edge(a, chair) - edge(b, chair);
    if (JSON.stringify(a.completedTricks) !== JSON.stringify(b.completedTricks)) changed++;
    diffs.push(d);
    match = finalizeHand(def, playHand(def, all(() => tactician), match, dealSeed), match);
  }
}
const n = diffs.length;
const mean = diffs.reduce((x, y) => x + y, 0) / n;
const sd = Math.sqrt(diffs.reduce((x, y) => x + (y - mean) ** 2, 0) / (n - 1));
const half = (1.96 * sd) / Math.sqrt(n);
console.log(`${def.id}, ${bot.id} at tempo ${tempo} against even ${bot.id}s, ${n} hands, seed ${seed}`);
console.log(`  the hand was played differently in ${changed} (${((100 * changed) / n).toFixed(1)} %)`);
console.log(`  the chair's edge over its rivals, tempo ${tempo} minus even on the same deals: ${mean >= 0 ? '+' : ''}${mean.toFixed(2)} ± ${half.toFixed(2)} points a hand`);
console.log(`RAW ${JSON.stringify({ n, mean, sd, changed })}`);
