// A rule experiment (src/sim/experiment.ts, `npm run experiment -- under-the-rose-rules --only=right2,calls2`):
// the test rules of bench/under-the-rose-rules.ts on the shared core.
//
// Under the Rose with other numbers, played by the game as it ships (the
// engine, the face-down card, the bots of bots/roseBot.ts). What is looked
// for is what Jeff named as the fun: a bluff caught, and its mirror, a caller
// fooled by one, without a toll on bidding what you hold.
//
// Eighteen rules beside the shipped game: name the ones to run with `--only`
// (every rule on every table is hours; these bots take about half a second a
// hand). The habits offered for settling are the Expert's own dials: how
// often it seals an odd bid and how sure it must be before it calls. So the
// run asks of each rule what lab/under-the-rose.md asked by hand: would a
// seat do better bluffing more, or less, or calling sooner, or later?
//
// A bid is "odd" when it is not the number the seat's own reading of the
// table calls natural. Each bot notes that number as it bids, in this
// module, and the counts read it when the hand is over: a process plays one
// hand at a time, so the note is always the hand being counted.

import { BOTS } from '../../src/bots/index.js';
import { ROSE_STYLES, roseBid, roseChallenge, roseNatural, rosePlay, type LevelStyle } from '../../src/bots/roseBot.js';
import type { BotStrategy } from '../../src/bots/types.js';
import type { GameDef, HandState } from '../../src/core/types.js';
import { playingSeats } from '../../src/core/types.js';
import { underTheRoseWith, type RoseRules } from '../../src/games/underTheRose.js';
import type { ExperimentSpec, Probe, Style, Variant } from '../../src/sim/experiment.js';

/** What each seat's own reading called its natural bid, noted as it bids. */
const noted: number[] = [];

/** A bot of the kit with the habits of `style`. */
const styled = (id: string, base: BotStrategy, level: 0 | 1 | 2, style: LevelStyle): BotStrategy => ({
  ...base,
  id,
  chooseBid: (ctx) => {
    noted[ctx.seat] = roseNatural(ctx)[ctx.seat] ?? 0;
    return roseBid(ctx, level, style);
  },
  chooseCard: (ctx) => rosePlay(ctx, ctx.def.legalMoves(ctx.state, ctx.seat), level, style),
  chooseChallenge: (ctx) => roseChallenge(ctx, level, style),
});

const EXPERT = ROSE_STYLES[2];
const expert = styled('rose-expert', BOTS.forecaster!, 2, EXPERT);
const standard = styled('rose-standard', BOTS.tactician!, 1, ROSE_STYLES[1]);
const { cheap: _whereCheap, ...anywhere } = EXPERT;

const habit = (id: string, label: string, style: LevelStyle): Style => {
  const bot = styled(`rose-${id}`, BOTS.forecaster!, 2, style);
  return { id, label, bot: () => bot };
};

const rule = (id: string, label: string, rules: Partial<RoseRules>): Variant => ({ id, label, apply: () => underTheRoseWith(rules, 4) });

// ─── The counts ─────────────────────────────────────────────────────────────

interface Row {
  readonly bid: number;
  readonly made: boolean;
  readonly bidPoints: number;
  readonly calling: number;
}
const rowsOf = (state: HandState): readonly Row[] =>
  state.phase.kind === 'scoring' ? (state.phase.result.breakdown as unknown as readonly Row[]) : [];
const odd = (state: HandState, seat: number): boolean => rowsOf(state)[seat]!.bid !== noted[seat];
const calls = (state: HandState) => state.challenges ?? [];
const caught = (state: HandState, seat: number): boolean => calls(state).some((c) => c.target === seat && c.right);
const share = (def: GameDef, state: HandState, which: (seat: number) => boolean, of: (seat: number) => boolean) => {
  const seats = playingSeats(def).filter(of);
  return { num: seats.filter(which).length, den: seats.length };
};

const probes: readonly Probe[] = [
  { id: 'bluffsCaught', label: 'Bluffs caught a hand', measure: (def, s) => playingSeats(def).filter((seat) => odd(s, seat) && caught(s, seat)).length },
  {
    id: 'fooled',
    label: 'Callers fooled a hand',
    // A call on an odd bid that named the number the cards said: the bluff worked.
    measure: (_def, s) => calls(s).filter((c) => !c.right && odd(s, c.target) && c.bid === noted[c.target]).length,
  },
  { id: 'plainCaught', label: 'Plain bids caught', percent: true, measure: (def, s) => share(def, s, (seat) => caught(s, seat), (seat) => !odd(s, seat)) },
  { id: 'oddCaught', label: 'Odd bids caught', percent: true, measure: (def, s) => share(def, s, (seat) => caught(s, seat), (seat) => odd(s, seat)) },
  { id: 'oddShare', label: 'Bids that are odd', percent: true, measure: (def, s) => share(def, s, (seat) => odd(s, seat), () => true) },
  { id: 'calls', label: 'Calls a hand', measure: (_def, s) => calls(s).length },
  { id: 'callsRight', label: 'Calls right', percent: true, measure: (_def, s) => ({ num: calls(s).filter((c) => c.right).length, den: calls(s).length }) },
  { id: 'made', label: 'Bids made', percent: true, measure: (def, s) => share(def, s, (seat) => rowsOf(s)[seat]!.made, () => true) },
  { id: 'moved', label: 'Points the calls move a hand', measure: (def, s) => playingSeats(def).reduce<number>((a, seat) => a + Math.abs(rowsOf(s)[seat]!.calling), 0) },
  {
    id: 'decided',
    label: 'Hands whose winner the calls changed',
    percent: true,
    measure: (_def, s) => {
      if (s.phase.kind !== 'scoring') return undefined;
      const top = (xs: readonly number[]): number => xs.indexOf(Math.max(...xs));
      return top(s.phase.result.handScores) !== top(rowsOf(s).map((r) => r.bidPoints)) ? 1 : 0;
    },
  },
];

const spec: ExperimentSpec = {
  id: 'under-the-rose-rules',
  game: underTheRoseWith({}, 4),
  hunch: 'A rule that pays the caller more, or lets them call more, brings more bluffs caught and more callers fooled without catching more honest bids.',
  variants: [
    rule('built', 'As shipped', {}),
    rule('right2', 'A right call wins two stakes', { right: 2 }),
    rule('calls2', 'Two calls a seat', { calls: 2 }),
    rule('double', 'Every stake doubled', { stake: (left) => 2 * left }),
    rule('half', 'Every stake halved', { stake: (left) => left / 2 }),
    rule('flat3', 'Every call stakes 3', { stake: () => 3 }),
    rule('wrong2', 'A wrong call loses two stakes', { wrong: 2 }),
    rule('wrong3', 'A wrong call loses three stakes', { wrong: 3 }),
    rule('first1', 'A call at the opening lead', { firstCall: 1 }),
    rule('first3', 'No call before the third lead', { firstCall: 3 }),
    rule('made5', 'A made bid scores 5 and a point a trick', { made: 5 }),
    rule('made15', 'A made bid scores 15 and a point a trick', { made: 15 }),
    rule('trick2', '10 and two points a trick', { aTrick: 2 }),
    rule('trick3', '5 and three points a trick', { made: 5, aTrick: 3 }),
    rule('kept3', 'A made bid never named right scores 3 more', { kept: 3 }),
    rule('kept5', 'A made bid never named right scores 5 more', { kept: 5 }),
    rule('cards5', 'Five cards each', { hand: 5 }),
    rule('cards9', 'Nine cards each', { hand: 9 }),
    rule('cards10', 'Ten cards each', { hand: 10 }),
  ],
  tables: [
    { id: 'experts', label: 'Four Experts, habits as shipped', field: () => expert },
    { id: 'ladder', label: 'One Expert among three Standard bots', field: () => standard, hero: () => expert },
  ],
  probes,
  hopes: [
    { probe: 'bluffsCaught', want: 'up' },
    { probe: 'fooled', want: 'up' },
    { probe: 'plainCaught', want: 'unchanged' },
  ],
  settle: {
    styles: [
      habit('shipped', 'the shipped habits', EXPERT),
      habit('never', 'never bluffing', { ...EXPERT, stray: 0 }),
      habit('often', 'bluffing six hands in ten whatever it holds', { ...anywhere, stray: 0.6 }),
      habit('even', 'calling at even money', { ...EXPERT, margin: 0 }),
      habit('sure', 'calling only when very sure', { ...EXPERT, margin: 0.2 }),
    ],
  },
};

export default spec;
