// The Muted Horn: a co-operative trick-taker for three to five couriers.
//
// Forty cards: Ace (1, low) to 9 in four suits, and four Horns (I to IV), a
// fifth suit that is always trump. Each hand is one lot of a campaign
// (mutedHornLots.ts): a set of orders the whole table must meet
// (modules/mutedHorn.ts). Nobody may talk about their cards; each courier has
// one postcard a hand, which shows a suit card from the hand marked as the
// courier's highest, lowest, only or a middle card of that suit. Lots change
// the postcard rule often (`LotSpec.postcards`).
//
// The match is a sitting: the table plays lots in order from where it starts
// (`MatchState.aux.lot`), a failed lot is dealt again, and the sitting is won
// when the table has cleared `targetScore` lots. Every seat scores the same.

import type { Card, CoopState, GameDef, HandScoreResult, HandState, MatchAux, SeatCount, SeatIndex, SeatTuple } from '../core/types.js';
import { STANDARD_RANKING, fillSeats, playingSeats, seatAfter, signalCount, signalTag } from '../core/types.js';
import { MUTED_HORN_40 } from '../modules/deck.js';
import { intersectLegalMoves, mustFollowLead } from '../modules/legalMoves.js';
import { HORN, POSTMASTER_CARD_ID, RELIEF_AFTER, dealOrders, isHorn, judgeOrders, legalClaims, postcardRuleText, tricksLeft } from '../modules/mutedHorn.js';
import type { PostcardSays } from '../modules/mutedHorn.js';
import { CIRCUITS, CIRCUIT_SIZE, LAST_LOT, lotAt } from './mutedHornLots.js';

/** House rule ids: the Beginner and Expert levels. */
export const MH_EASY = 'easy';
export const MH_HARD = 'hard';

/** A postcard rule forced on every lot, for the Lab to measure one rule against another. */
export type ForcedPostcards = PostcardSays | 'none';

/** The sitting's accumulator: the lot on the table, and the attempts each lot has taken. */
export interface MutedHornAux {
  readonly lot: number;
  /** Deals of the current lot so far, failures included. */
  readonly attempts: number;
  /** Each lot cleared this sitting and the attempts it took, in order. */
  readonly cleared: readonly { readonly lot: number; readonly attempts: number }[];
}

export const mutedHornAux = (aux: MatchAux | undefined): MutedHornAux => {
  const lot = typeof aux?.lot === 'number' && Number.isFinite(aux.lot) ? Math.min(LAST_LOT, Math.max(1, Math.floor(aux.lot))) : 1;
  const attempts = typeof aux?.attempts === 'number' && aux.attempts >= 0 ? Math.floor(aux.attempts) : 0;
  const cleared = Array.isArray(aux?.cleared) ? (aux.cleared as MutedHornAux['cleared']) : [];
  return { lot, attempts, cleared };
};

/** A sitting that starts on `lot`. */
export const mutedHornStart = (lot: number): MatchAux => ({ lot, attempts: 0, cleared: [] });

export { RELIEF_AFTER };

const HAND_SIZE: Readonly<Record<number, number>> = { 3: 13, 4: 10, 5: 8 };

/** The Postmaster: whoever holds Horn IV. */
const postmaster = (hands: SeatTuple<readonly Card[]>, dealer: SeatIndex): SeatIndex => {
  const holder = hands.findIndex((h) => h.some((c) => c.id === POSTMASTER_CARD_ID));
  return holder >= 0 ? (holder as SeatIndex) : seatAfter(dealer, hands.length);
};

/** At a table of three one card is left over: it is never a Horn. */
function keepHornsInPlay(deck: readonly Card[], dealt: number): readonly Card[] {
  if (dealt >= deck.length) return deck;
  const out = [...deck];
  for (let i = dealt; i < out.length; i++) {
    if (!isHorn(out[i]!)) continue;
    // Swap with a dealt suit card, starting from a place the pack itself picks.
    const from = (out[i]!.rank * 7 + out[0]!.rank * 3 + out[1]!.rank) % dealt;
    for (let k = 0; k < dealt; k++) {
      const j = (from + k) % dealt;
      if (!isHorn(out[j]!)) {
        [out[i], out[j]] = [out[j]!, out[i]!];
        break;
      }
    }
  }
  return out;
}

const scoring = (state: HandState): HandScoreResult => {
  const chairs = state.hands.length;
  const won = state.coop?.result === 'won';
  const tasks = state.coop?.tasks ?? [];
  const plays = (s: SeatIndex): boolean => state.seatsInPlay?.[s] ?? true;
  return {
    handScores: fillSeats(chairs, (s) => (won && plays(s) ? 1 : 0)),
    raw: fillSeats(chairs, (s) => (won && plays(s) ? 1 : 0)),
    floored: fillSeats(chairs, () => false),
    breakdown: fillSeats(chairs, (s) => ({
      cleared: won,
      lot: state.coop?.stage ?? 0,
      ordersMet: tasks.filter((t) => t.status === 'done').length,
      orders: tasks.length,
      mine: tasks.filter((t) => t.owner === s).length,
    })),
  };
};

/**
 * How close the table came, for the search bots: 1 for a cleared lot, and
 * below it a little credit for each order met and each trick survived, so a
 * search that cannot find a winning line still prefers the line that keeps
 * the most orders alive.
 */
export function mutedHornReward(state: HandState): number {
  const coop = state.coop;
  if (!coop) return 0;
  if (coop.result === 'won') return 1;
  const done = coop.tasks.filter((t) => t.status === 'done').length;
  const total = Math.max(1, coop.tasks.length);
  const played = state.completedTricks.length;
  const all = Math.max(1, played + tricksLeft(state));
  return 0.3 * (done / total) + 0.1 * (played / all);
}

const SIZES: readonly SeatCount[] = [3, 4, 5];


const built = new Map<string, GameDef>();

/**
 * The game at a table of `n`. `forced` puts one postcard rule on every lot in
 * place of each lot's own: the Lab uses it to measure a rule; the shipped
 * game passes none.
 */
export function mutedHornWith(n: SeatCount, forced?: ForcedPostcards): GameDef {
  const key = `${n}:${forced ?? ''}`;
  let def = built.get(key);
  if (!def) built.set(key, (def = make(n, forced)));
  return def;
}

const make = (n: SeatCount, forced: ForcedPostcards | undefined): GameDef => ({
  id: 'mutedHorn',
  name: 'The Muted Horn',
  short: 'MH',

  deck: MUTED_HORN_40,
  handSize: () => HAND_SIZE[n] ?? 10,
  ...(n !== 4 ? { seatCount: n } : {}),
  seatOptions: SIZES,
  forSeats: (size) => mutedHornWith(size, forced),
  ...(n === 3 ? { arrangeDeck: keepHornsInPlay } : {}),

  phaseSequence: ['briefing', 'playing', 'scoring'],

  houseRules: [
    {
      id: MH_EASY,
      label: 'Beginner: two postcards each',
      description: 'Every courier may send two postcards a hand instead of one.',
      default: false,
    },
    {
      id: MH_HARD,
      label: 'Expert: two postcards for the table',
      description: 'The whole table shares two postcards a hand, and every lot has one more letter.',
      default: false,
    },
  ],

  levels: [
    { name: 'Beginner', says: 'Two postcards each a hand', rules: { [MH_EASY]: true, [MH_HARD]: false } },
    { name: 'Standard', says: 'One postcard each a hand', rules: { [MH_EASY]: false, [MH_HARD]: false } },
    { name: 'Expert', says: 'Two postcards for the whole table, and one more letter in every lot', rules: { [MH_EASY]: false, [MH_HARD]: true } },
  ],

  initialAux: mutedHornStart(1),

  initialHandState: ({ deck, hands, dealer, dealt, aux, houseRules }) => {
    const hard = houseRules[MH_HARD] === true;
    const easy = !hard && houseRules[MH_EASY] === true;
    const { lot, attempts } = mutedHornAux(aux);
    const relief = attempts >= RELIEF_AFTER;
    const spec = lotAt(lot);
    const seats = playingSeats({ seatCount: n });
    const inHands = hands.flat();
    const rule = forced === undefined ? (spec.postcards ?? {}) : forced === 'none' ? { none: true as const } : { says: forced };
    const more = relief ? 1 : 0;
    const each = rule.none ? more : (easy ? 2 : 1) + more;
    const usual = rule.shared !== undefined ? Math.min(rule.shared, hard ? 2 : rule.shared) : hard ? 2 : undefined;
    const shared = rule.none ? (relief ? 1 : undefined) : usual !== undefined ? usual + 2 * more : undefined;
    const coop: CoopState = {
      tasks: dealOrders(spec, deck, inHands, n, hard, hands),
      signals: fillSeats(hands.length, () => []),
      signalsLeft: fillSeats(hands.length, (s) => (seats.includes(s) ? each : 0)),
      ...(shared !== undefined && each > 0 ? { signalPool: shared } : {}),
      signalKind: rule.says ?? 'tag',
      ...(dealt < deck.length ? { aside: deck.slice(dealt) } : {}),
      result: 'open',
      stage: lot,
      ...(relief ? { relief: true as const } : {}),
    };
    return {
      trump: { suit: HORN, ineligible: null },
      breakStatus: {},
      bids: [null, null, null, null],
      phase: { kind: 'briefing', step: 'claim', toAct: postmaster(hands, dealer), left: 0 },
      coop,
    };
  },

  coop: {
    claims: legalClaims,
    signalable: (state, seat) => {
      const shown = new Set((state.coop?.signals[seat] ?? []).map((s) => s.card.id));
      return state.hands[seat].filter((c) => !isHorn(c) && !shown.has(c.id));
    },
    signalSays: (state, seat, card) => {
      const kind = state.coop?.signalKind ?? 'tag';
      const hand = state.hands[seat];
      if (kind === 'count') return { count: signalCount(hand, card, STANDARD_RANKING, state.trump.suit) };
      if (kind === 'tag') return { tag: signalTag(hand, card, STANDARD_RANKING, state.trump.suit) };
      return {};
    },
    judge: judgeOrders,
    stages: {
      count: LAST_LOT,
      startAt: (stage) => mutedHornStart(Math.min(LAST_LOT, Math.max(1, Math.floor(stage)))),
      groups: { size: CIRCUIT_SIZE, names: CIRCUITS.map((c) => c.name) },
      nameOf: (stage) => lotAt(stage).name,
    },
    brief: (state) => {
      const spec = lotAt(state.coop?.stage ?? 1);
      const rule = state.coop ? postcardRuleText(state.coop) : '';
      // The last lot is named for its number: said once.
      return [spec.name === `Lot ${spec.lot}` ? spec.name : `Lot ${spec.lot}: ${spec.name}`, spec.text, ...(rule ? [rule] : [])];
    },
  },

  legalMoves: intersectLegalMoves(mustFollowLead),
  onCardPlayed: (ctx) => ({ trump: ctx.trump, breakStatus: ctx.breakStatus }),
  firstLeader: ({ hands, dealer }) => postmaster(hands, dealer),

  scoring,

  finalizeMatch: ({ aux, hand, cumulative, targetScore }) => {
    const at = mutedHornAux(aux);
    const attempts = at.attempts + 1;
    const seats = playingSeats({ seatCount: n });
    if (hand.coop?.result !== 'won') return { aux: { ...at, attempts }, winners: null };
    const cleared = [...at.cleared, { lot: at.lot, attempts }];
    const sittingDone = (cumulative[0] ?? 0) >= targetScore || at.lot >= LAST_LOT;
    return {
      aux: { lot: Math.min(LAST_LOT, at.lot + 1), attempts: 0, cleared },
      winners: sittingDone ? seats : null,
    };
  },

  defaultTargetScore: CIRCUIT_SIZE,
  targetScorePresets: [1, CIRCUIT_SIZE, LAST_LOT],
  describeMatchLength: ({ targetScore }) =>
    targetScore === 1 ? 'One lot' : targetScore === CIRCUIT_SIZE ? 'A circuit: seven lots, each dealt again until it clears' : `${targetScore} lots in order`,
  lowScoreWins: false,

  botHints: {
    mctsRewardScale: 1,
    negativeScoreShift: 0,
    tacticianStyle: 'trickMaximize',
    recommended: 'forecaster',
    seatReward: (state) => mutedHornReward(state),
  },

});

export const mutedHorn: GameDef = mutedHornWith(4);
