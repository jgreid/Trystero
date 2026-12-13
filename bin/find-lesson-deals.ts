// Finds the deal for each game's guided first hand (src/ui/data/lessonDeals.ts).
//
//   npx tsx bin/find-lesson-deals.ts [game ...] [--tries=400] [--avoid=trump-name] [--suit-bid]
//
// For every candidate deal seed it plays the hand the way the table will when
// the player follows the coach: seat 0 makes the coach's move (the game's
// recommended bot on the coach's own random stream, `coachSeed`), the other
// seats are the recommended bot on the streams the table seeds for a lesson
// (`dealSeed + 1000 + seat`). A deal is kept when the hand goes well for seat 0
// (its score is the best at the table), and among those the one whose advice
// covers the most different situations wins (`Advice.kind`: a trick won, a
// trick let go, a trump, a discard, a bid, ...).
//
// --suit-bid (an auction game): keep only deals on which the player's first
// call is a bid in a suit made over no bid of their partner's, and the player
// then plays the contract. Five Hundred's deal had drifted to one where the
// coach's first word was "raise partner's 6 no trump to 7": true to the bot,
// and no way to meet the game.
//
// The result is a likelihood, not a promise: a player who leaves the coach's
// line plays a different hand, and a search bot on a worker can differ in a
// late decimal. The lesson still works on any deal; this only picks a good one.

import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { chooseMoveForPhase, legalizeBotMove } from '../src/core/botMove.js';
import { playingSeats, recommendedBot, teamOf } from '../src/core/types.js';
import type { GameDef, HandState, Move, SeatIndex } from '../src/core/types.js';
import { BOTS } from '../src/bots/index.js';
import { prepareBots } from '../src/bots/types.js';
import { GAMES, type GameId } from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import { actorOf } from '../src/sim/runner.js';
import { advise, coachSeed } from '../src/ui/data/coach.js';
import { LESSONS } from '../src/ui/data/lessons.js';

interface Trial {
  readonly seed: number;
  readonly kinds: ReadonlySet<string>;
  readonly good: boolean;
  readonly margin: number;
  /** How often the coach had nothing better to say than "the coach's pick". */
  readonly vague: number;
}

function tryDeal(def: GameDef, gameId: GameId, seed: number, suitBid = false): Trial | null {
  const bot = BOTS[recommendedBot(def)]!;
  const rngs = [0, 1, 2, 3].map((i) => mulberry32(seed + 1000 + i));
  let hand: HandState = dealHand(def, makeMatch(def), mulberry32(seed));
  const kinds = new Set<string>();
  let vague = 0;
  for (let step = 0; step < 1500 && hand.phase.kind !== 'scoring'; step++) {
    const seat: SeatIndex = actorOf(hand).seat;
    const controller = hand.phase.kind === 'playing' && def.controllerForSeat ? def.controllerForSeat(hand, seat) : seat;
    const coached = controller === 0;
    const rng = coached ? mulberry32(coachSeed(seed, hand)) : rngs[seat]!;
    let move: Move | null;
    try {
      // A table's own side bids the Forcing 1♣ unless told otherwise (the interface's default), the other side Standard American.
      move = chooseMoveForPhase(bot, { state: hand, def, seat, rng, agreements: { systems: ['forcingClub', 'sa'] } });
    } catch {
      return null;
    }
    if (move === null) return null;
    const legal = legalizeBotMove(def, hand, seat, move);
    if (legal === null) return null;
    if (suitBid && coached && legal.kind === 'call' && hand.phase.kind === 'auction' && !hand.phase.calls.some((c) => c.seat === 0)) {
      const { call } = legal;
      const partners = hand.phase.standingBid !== null && def.partnerships !== undefined && teamOf(def.partnerships, hand.phase.standingBid.by) === teamOf(def.partnerships, 0);
      if (call.kind !== 'bid' || call.strain === 'notrump' || call.misere !== undefined || partners) return null;
    }
    if (suitBid && hand.phase.kind === 'playing' && hand.contract != null && hand.contract.declarer !== 0) return null;
    if (coached) {
      const { kind } = advise(def, hand, seat, legal, LESSONS[gameId].aim);
      kinds.add(kind);
      if (VAGUE.has(kind)) vague++;
    }
    hand = applyMove(def, hand, legal);
  }
  if (hand.phase.kind !== 'scoring') return null;
  const scores = hand.phase.result.handScores;
  const sign = def.lowScoreWins ? -1 : 1;
  const mine = sign * scores[0];
  // The other side, in a partnership game: a partner's score is the player's own.
  const others = playingSeats(def)
    .filter((s) => s !== 0 && !(def.partnerships && teamOf(def.partnerships, s) === teamOf(def.partnerships, 0)))
    .map((s) => sign * scores[s]);
  const margin = mine - Math.max(...others);
  return { seed, kinds, good: margin >= 0 && (def.lowScoreWins || scores[0] > 0), margin, vague };
}

/** Advice that teaches nothing on its own: not counted as variety. */
const DULL = new Set(['forced', 'lead', 'none', 'call-pass', 'trump-pass', 'take-anyway', 'hold-trump', 'pass-odd']);
/** Advice with no reason the player can check. */
const VAGUE = new Set(['lead', 'take-anyway', 'hold-trump', 'pass-odd']);
const variety = (t: Trial): number => [...t.kinds].filter((k) => !DULL.has(k)).length - t.vague;

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const tries = Number(args.find((a) => a.startsWith('--tries='))?.slice(8) ?? 400);
  // --avoid=kind,kind: skip deals on which the coach gives advice of these kinds (a rare side rule on a first hand).
  const avoid = (args.find((a) => a.startsWith('--avoid='))?.slice(8) ?? '').split(',').filter(Boolean);
  const suitBid = args.includes('--suit-bid');
  const named = args.filter((a) => !a.startsWith('--'));
  const ids = (named.length > 0 ? named : Object.keys(GAMES)) as GameId[];
  for (const id of ids) {
    const def = GAMES[id];
    await prepareBots([BOTS[recommendedBot(def)]!], def);
    // Bridge's Strategist solves layouts for every card: fewer deals in the same time.
    const n = def.botHints.useDoubleDummy ? Math.min(tries, 40) : tries;
    let best: Trial | null = null;
    let good = 0;
    for (let i = 1; i <= n; i++) {
      const t = tryDeal(def, id, (Math.imul(i, 2654435761) ^ 0x51ed270b) >>> 0, suitBid);
      if (t === null || avoid.some((k) => t.kinds.has(k))) continue;
      if (t.good) good++;
      const better =
        best === null ||
        Number(t.good) > Number(best.good) ||
        (t.good === best.good && (variety(t) > variety(best) || (variety(t) === variety(best) && t.margin > best.margin)));
      if (better) best = t;
    }
    if (best === null) console.log(`  ${id}: no playable deal found`);
    else console.log(`  ${id}: { deal: ${best.seed} },  // ${good}/${n} good; ${best.good ? 'good' : 'NOT good'}, margin ${best.margin}; ${[...best.kinds].sort().join(' ')}`);
  }
}

void main();
