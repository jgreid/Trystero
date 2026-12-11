// Shooting the moon (Hearts; Black Maria with its house rule): can the bots be
// shot at, and do they shoot?
//
// Seats a scripted Shooter (a plain "I have the high cards, I take everything"
// player: keeps its high cards in the pass, cashes boss cards, gives up the
// moment another seat takes a point) against three of a bot, the Shooter's
// chair rotating, and plays the same deals again with the bot in that chair.
// Reports how often a moon is tried and made, and what the Shooter's chair
// scored against the rest of the table with and without the attempt
// (points a hand, the table's mean minus the chair's: higher is better).
// It also counts the moons at the all-bot table: do the bots ever shoot?
//
//   npx tsx bench/moon-probe.ts hearts --bot=forecaster --hands=400 [--seed=1] [--seats=4] [--natural=200]
//   npx tsx bench/moon-probe.ts blackMaria --rule=shootTheMoon --bot=tactician --hands=2000

import { GAMES } from '../src/games/index.js';
import { BOTS } from '../src/bots/index.js';
import { prepareBots, type BotContext, type BotStrategy } from '../src/bots/types.js';
import { atSeats, playingSeats, type Card, type HandState, type SeatIndex } from '../src/core/types.js';
import { wouldWin } from '../src/modules/trickWinner.js';
import { finalizeHand, makeMatch } from '../src/core/engine.js';
import { houseRuleArgs, playHand, withHouseRules } from '../src/sim/runner.js';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string): string => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const bot = BOTS[opt('bot', 'forecaster')];
const game = GAMES[args[0] as keyof typeof GAMES];
if (!bot || !game) {
  console.error('Usage: tsx bench/moon-probe.ts <game> --bot=<bot> [--hands=400] [--seed=1] [--seats=4] [--rule=<house rule>]');
  process.exit(2);
}
const hands = Number(opt('hands', '400'));
const seed = Number(opt('seed', '1'));
const sized = args.some((a) => a.startsWith('--seats=')) ? atSeats(game, Number(opt('seats', '4'))) : game;
const def = withHouseRules(sized, houseRuleArgs(args));
const hint = def.botHints.cardPenalty;
await prepareBots([bot, BOTS.tactician!], def);

const heartsPoints = (c: Card): number => (c.suit === 'hearts' ? 1 : c.suit === 'spades' && c.rank === 12 ? 13 : 0);
const sum = (cards: readonly Card[], state: HandState): number => cards.reduce((n, c) => n + (hint ? hint(c, state) : heartsPoints(c)), 0);
const asc = (a: Card, b: Card): number => a.rank - b.rank;

/** The scripted Shooter. `tries` counts the hands it went for it. */
function makeShooter(fallback: BotStrategy): BotStrategy & { tries: number } {
  let trying = false;
  const strong = (hand: readonly Card[]): boolean => {
    const high = hand.filter((c) => c.rank >= 11).length;
    const topHearts = hand.filter((c) => c.suit === 'hearts' && c.rank >= 12).length;
    return high >= 7 && topHearts >= 1;
  };
  const self: BotStrategy & { tries: number } = {
    id: 'shooter',
    name: 'Shooter',
    tries: 0,
    choosePass: (ctx: BotContext) => {
      const hand = ctx.state.hands[ctx.seat];
      const size = def.passing?.passSize ?? 3;
      if (hand.filter((c) => c.rank >= 11).length < 6) return fallback.choosePass!(ctx);
      // Keep the high cards: pass the lowest, low hearts first.
      return [...hand].sort((a, b) => a.rank - b.rank || Number(b.suit === 'hearts') - Number(a.suit === 'hearts')).slice(0, size);
    },
    chooseCard: (ctx: BotContext) => {
      const { state, seat } = ctx;
      const hand = state.hands[seat];
      const legal = def.legalMoves(state, seat);
      if (state.completedTricks.length === 0 && state.phase.kind === 'playing' && state.phase.trick.plays.every((p) => p.seat !== seat)) {
        trying = strong(hand);
        if (trying) self.tries++;
      }
      const othersTook = state.wonCards.some((won, s) => s !== seat && sum(won, state) > 0);
      if (!trying || othersTook || state.phase.kind !== 'playing') return fallback.chooseCard(ctx);
      const trick = state.phase.trick;
      const seen = new Set<string>(hand.map((c) => c.id));
      for (const t of state.completedTricks) for (const p of t.plays) seen.add(p.card.id);
      for (const p of trick.plays) seen.add(p.card.id);
      const boss = (c: Card): boolean => {
        for (let r = c.rank + 1; r <= 14; r++) if (!seen.has(`${c.suit}-${r}`)) return false;
        return true;
      };
      if (trick.plays.length === 0) {
        const bosses = legal.filter(boss);
        const side = bosses.filter((c) => c.suit !== 'hearts');
        if (side.length > 0) return side.sort((a, b) => b.rank - a.rank)[0]!;
        if (bosses.length > 0) return bosses.sort((a, b) => b.rank - a.rank)[0]!;
        // No sure winner: the top of the longest suit.
        const len = (c: Card): number => hand.filter((h) => h.suit === c.suit).length;
        return [...legal].sort((a, b) => len(b) - len(a) || b.rank - a.rank)[0]!;
      }
      const winners = legal.filter((c) => wouldWin(c, trick, null));
      if (winners.length > 0) return winners.sort((a, b) => b.rank - a.rank)[0]!;
      const onTable = sum(trick.plays.map((p) => p.card), state);
      const free = legal.filter((c) => sum([c], state) === 0);
      if (onTable > 0 || free.length === 0) return fallback.chooseCard(ctx); // it is over
      return free.sort(asc)[0]!;
    },
  };
  return self;
}

const seats = playingSeats(def);
const HANDS_PER_MATCH = 4;
const natural = Number(opt('natural', String(Math.min(hands, 200))));
const tactician = BOTS.tactician!;
let n = 0;
let made = 0;
let tries = 0;
let botMoons = 0;
let botHands = 0;
const diffs: number[] = [];
const edge = (final: HandState, chair: SeatIndex): number => {
  if (final.phase.kind !== 'scoring') return 0;
  const s = final.phase.result.handScores;
  const others = seats.filter((x) => x !== chair);
  return others.reduce<number>((t, x) => t + (s[x] ?? 0), 0) / others.length - (s[chair] ?? 0);
};
const all = <T>(f: (s: number) => T): T[] => [0, 1, 2, 3, 4, 5].map(f);
for (let m = 0; n < hands; m++) {
  const chair = seats[m % seats.length]!;
  // The match around the hands (dealer, pass direction) is advanced by a quick
  // Tactician table, which also screens the deals: a hand the Shooter does not
  // try there is the bot's own play in that chair, and is counted as no change
  // without playing it twice more (a search bot takes about a second a hand).
  const screen = makeShooter(tactician);
  let match = makeMatch(def, { targetScore: 100_000 });
  for (let h = 0; h < HANDS_PER_MATCH; h++) {
    const dealSeed = (seed * 100_003 + m * 1009) * 31 + h * 7919;
    const before = screen.tries;
    const screened = playHand(def, all((s) => (s === chair ? screen : tactician)), match, dealSeed);
    n++;
    if (screen.tries > before) {
      const shooter = makeShooter(bot);
      const a = playHand(def, all((s) => (s === chair ? shooter : bot)), match, dealSeed);
      const b = playHand(def, all(() => bot), match, dealSeed);
      tries += shooter.tries;
      if (a.phase.kind === 'scoring' && a.phase.result.shotTheMoon === chair) made++;
      diffs.push(edge(a, chair) - edge(b, chair));
    } else {
      diffs.push(0);
    }
    if (botHands < natural) {
      const b = playHand(def, all(() => bot), match, dealSeed);
      botHands++;
      if (b.phase.kind === 'scoring' && b.phase.result.shotTheMoon !== undefined) botMoons++;
    }
    match = finalizeHand(def, screened, match);
  }
}
const mean = diffs.reduce((x, y) => x + y, 0) / diffs.length;
const sd = Math.sqrt(diffs.reduce((x, y) => x + (y - mean) ** 2, 0) / (diffs.length - 1));
const half = (1.96 * sd) / Math.sqrt(diffs.length);
const pct = (x: number, of: number): string => `${((100 * x) / of).toFixed(1)} %`;
console.log(`${def.id} (${seats.length} seats), Shooter against ${seats.length - 1} × ${bot.id}, ${n} hands, seed ${seed}`);
console.log(`  moons tried ${tries} (${pct(tries, n)} of hands), made ${made} (${tries ? pct(made, tries) : '-'} of tries)`);
console.log(`  the chair's edge over the table, Shooter minus ${bot.id} on the same deals: ${mean >= 0 ? '+' : ''}${mean.toFixed(2)} ± ${half.toFixed(2)} points a hand`);
if (botHands > 0) console.log(`  all-${bot.id} table: ${botMoons} moons in ${botHands} hands (${pct(botMoons, botHands)})`);
