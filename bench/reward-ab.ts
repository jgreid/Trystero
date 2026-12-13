// What a search bot plays FOR, as an A/B in whole matches and in points a hand.
//
// A search bot (Forecaster, Strategist) values the end of a play-out by
// `botHints.seatReward`, or by the seat's own hand score. Where that is the
// seat's own side only, the bot has no reason to make the other side fail:
// to set a nil or a bid in Spades, to stop a march in Euchre. This bench seats
// the bot with a different reward against the same bot with the shipped one,
// on the same deals with the seats swapped.
//
//   npx tsx bench/reward-ab.ts spades --reward=margin --matches=200 [--bot=forecaster] [--seed=1]
//
// `--reward=margin`: the shipped reward minus the other seats' (the other
// side's in a partnership game, the mean of the others otherwise).
// `--reward=own`: the seat's own shipped reward with the margin taken back out
// is not recoverable in general, so for a def that already plays for the margin
// this names the legacy rewards kept below (Spades, Euchre), for re-measuring.
// `--reward=hand`: the shipped reward not shown the match scores (the hand's
// `standing`), for a def whose reward plays to the match (Hearts): what the
// match sense is worth is this result turned round.
// `--reward=shipped --aim=N`: the shipped reward in a chair whose temperament
// has that aim, against even chairs: what a regular's aim costs or gains.

import { GAMES } from '../src/games/index.js';
import { BOTS } from '../src/bots/index.js';
import { prepareBots, withTemperament, type BotContext, type BotStrategy } from '../src/bots/types.js';
import { playingSeats, teamOf, type GameDef, type HandState, type SeatIndex } from '../src/core/types.js';
import { SPADES_BAG_PENALTY, SPADES_BAG_THRESHOLD, spadesHandBags } from '../src/modules/scoring.js';
import { playMatch } from '../src/sim/runner.js';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string): string => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const def = GAMES[args[0] as keyof typeof GAMES];
const bot = BOTS[opt('bot', 'forecaster')];
const kind = opt('reward', 'margin');
if (!def || !bot || !['margin', 'own', 'hand', 'shipped'].includes(kind)) {
  console.error('Usage: tsx bench/reward-ab.ts <game> --reward=margin|own|hand|shipped [--aim=N] [--swap] [--bot=forecaster] [--matches=200] [--seed=1]');
  process.exit(2);
}
const matches = Number(opt('matches', '200'));
const seed = Number(opt('seed', '1'));
await prepareBots([bot], def);

const seats = playingSeats(def);
const shipped = (state: HandState, seat: SeatIndex): number =>
  def.botHints.seatReward ? def.botHints.seatReward(state, seat) : state.phase.kind === 'scoring' ? (state.phase.result.handScores[seat] ?? 0) : 0;
const rivals = (seat: SeatIndex): readonly SeatIndex[] =>
  seats.filter((s) => (def.partnerships ? teamOf(def.partnerships, s) !== teamOf(def.partnerships, seat) : s !== seat));
const margin = (state: HandState, seat: SeatIndex): number => {
  const r = rivals(seat);
  return shipped(state, seat) - r.reduce<number>((t, s) => t + shipped(state, s), 0) / r.length;
};
/** The own-side rewards Spades and Euchre shipped with until 2026-12-11. */
const LEGACY: Readonly<Record<string, { reward: (state: HandState, seat: SeatIndex) => number; scale: number; shift: number }>> = {
  spades: {
    reward: (state, seat) =>
      state.phase.kind !== 'scoring'
        ? 0
        : (state.phase.result.handScores[seat] ?? 0) - (SPADES_BAG_PENALTY / SPADES_BAG_THRESHOLD) * spadesHandBags(state)[seat % 2 === 0 ? 0 : 1],
    scale: 490,
    shift: 260,
  },
  euchre: { reward: (state, seat) => (state.phase.kind === 'scoring' ? (state.phase.result.handScores[seat] ?? 0) : 0), scale: 2, shift: 0 },
};
const legacy = LEGACY[def.id];
if (kind === 'own' && !legacy) {
  console.error(`reward-ab: no legacy own-side reward recorded for ${def.id}`);
  process.exit(2);
}
const scale = def.botHints.mctsRewardScale;
const variant: GameDef =
  kind === 'shipped'
    ? def
    : kind === 'hand'
    ? { ...def, botHints: { ...def.botHints, seatReward: (state, seat) => shipped({ ...state, standing: undefined } as unknown as HandState, seat) } }
    : kind === 'own'
    ? { ...def, botHints: { ...def.botHints, seatReward: legacy!.reward, mctsRewardScale: legacy!.scale, negativeScoreShift: legacy!.shift } }
    : { ...def, botHints: { ...def.botHints, seatReward: margin, mctsRewardScale: 2 * scale, negativeScoreShift: def.lowScoreWins ? 0 : scale } };

/** `bot`, deciding as if the game were `as`. */
const seeing = (as: GameDef): BotStrategy => {
  const wrap = <R>(f: ((ctx: BotContext) => R) | undefined): ((ctx: BotContext) => R) | undefined => (f ? (ctx) => f({ ...ctx, def: as }) : undefined);
  const opt2 = <K extends keyof BotStrategy>(k: K, v: BotStrategy[K] | undefined): Partial<BotStrategy> => (v ? ({ [k]: v } as Partial<BotStrategy>) : {});
  return {
    id: `${bot.id}:${kind}`,
    name: bot.name,
    chooseCard: (ctx) => bot.chooseCard({ ...ctx, def: as }),
    ...opt2('chooseBid', wrap(bot.chooseBid)),
    ...opt2('choosePass', wrap(bot.choosePass)),
    ...opt2('chooseDiscard', wrap(bot.chooseDiscard)),
    ...opt2('chooseCall', wrap(bot.chooseCall)),
    ...opt2('chooseTrumpCall', wrap(bot.chooseTrumpCall)),
  };
};
const aim = opt('aim', '');
const candidate = aim === '' ? seeing(variant) : withTemperament(seeing(variant), { aim: Number(aim) });
// `--swap`: the shipped bot takes the one chair and the variant fills the others.
const swap = args.includes('--swap');

let won = 0;
let played = 0;
let hands = 0;
const perHand: number[] = [];
for (let m = 0; m < matches; m++) {
  const at = seats[m % seats.length]!;
  const mine = (s: number): boolean => (def.partnerships ? teamOf(def.partnerships, s as SeatIndex) === teamOf(def.partnerships, at) : s === at);
  const lineup = [0, 1, 2, 3, 4, 5].map((s) => (mine(s) !== swap ? candidate : bot));
  // Independent deals per match (playMatch's default seeds overlap between matches).
  const run = playMatch(def, lineup, seed * 100_003 + m * 1009, { dealSeed: (s, h) => s * 31 + h * 7919, keepHands: true });
  for (const final of run.handStates) {
    if (final.phase.kind !== 'scoring') continue;
    const s = final.phase.result.handScores;
    const us = seats.filter(mine);
    const them = seats.filter((x) => !mine(x));
    const avg = (xs: readonly SeatIndex[]): number => xs.reduce<number>((t, x) => t + (s[x] ?? 0), 0) / xs.length;
    perHand.push((avg(us) - avg(them)) * (def.lowScoreWins ? -1 : 1));
    hands++;
  }
  const winners = run.match.winners ?? [];
  if (winners.length === 0) continue;
  played++;
  if (winners.some((w) => mine(w))) won += def.partnerships ? 1 : 1 / winners.length;
}
const p = won / played;
const fair = def.partnerships ? 0.5 : 1 / seats.length;
const half = 1.96 * Math.sqrt((p * (1 - p)) / played);
const mean = perHand.reduce((a, b) => a + b, 0) / perHand.length;
const sd = Math.sqrt(perHand.reduce((a, b) => a + (b - mean) ** 2, 0) / (perHand.length - 1));
const what = (kind === 'margin' ? 'the margin' : kind === 'hand' ? 'the hand alone' : kind === 'shipped' ? 'the shipped reward' : 'its own side only') + (aim === '' ? '' : ` with aim ${aim}`);
const who = swap ? `${bot.id} as shipped, at a table of ${bot.id} playing for ${what}` : `${bot.id} playing for ${what} against ${bot.id} as shipped`;
console.log(
  `${def.id}: ${who}: won ${(100 * p).toFixed(1)} % ± ${(100 * half).toFixed(1)} of ${played} matches (even = ${(100 * fair).toFixed(0)} %); ${mean >= 0 ? '+' : ''}${mean.toFixed(2)} ± ${((1.96 * sd) / Math.sqrt(perHand.length)).toFixed(2)} points a hand over ${hands} hands`,
);
