// Knockout Whist. Seven cards, then six, down to one. The first hand's trump is
// turned from the stock; after that, whoever took the most tricks names trump
// (looking at their new hand) and leads. A seat that takes no tricks is out —
// except that the first time it happens a seat gets a "dog's life": one card
// next hand, and a trick with it puts the seat back in. A second blank, or a
// blank on the dog's card, is out for good. A seat that takes every trick of a
// hand wins outright; otherwise the last seat standing wins, and after the
// one-card hand the winner of that trick does.
//
// Everything that crosses hands — who is out, who is on a dog's life, who
// names trump — lives in `MatchState.aux` through `finalizeMatch`; the deal
// reads it back through `dealSizes` and `initialHandState`. The engine knows
// none of this: it only deals unequal hands and lets a seat with no cards sit
// tricks out.

import type {
  Card,
  DealContext,
  FinalizeMatchContext,
  FinalizeMatchResult,
  FirstLeaderContext,
  GameDef,
  HandScoreResult,
  HandState,
  InitialHandState,
  MatchAux,
  MatchState,
  SeatIndex,
  SeatTuple,
} from '../core/types.js';
import { SEATS } from '../core/types.js';
import { STANDARD_52 } from '../modules/deck.js';
import { intersectLegalMoves, mustFollowLead } from '../modules/legalMoves.js';
import { freshPlayingPhase } from './phases.js';

/** Cross-hand state, kept in `MatchState.aux.knockout`. */
export interface KnockoutAux {
  readonly out: SeatTuple<boolean>;
  /** On a dog's life this hand: dealt one card. */
  readonly dog: SeatTuple<boolean>;
  /** Has had its one dog's life. */
  readonly dogUsed: SeatTuple<boolean>;
  /** Names trump and leads next hand (most tricks last hand). */
  readonly namer: SeatIndex | null;
}

const FRESH: KnockoutAux = {
  out: [false, false, false, false],
  dog: [false, false, false, false],
  dogUsed: [false, false, false, false],
  namer: null,
};

export const LAST_HAND = 7;

export function knockoutAux(aux: MatchAux | undefined): KnockoutAux {
  const k = aux?.['knockout'] as KnockoutAux | undefined;
  return k ?? FRESH;
}

const tricksBySeat = (state: HandState): SeatTuple<number> => {
  const t: [number, number, number, number] = [0, 0, 0, 0];
  for (const trick of state.completedTricks) t[trick.winner]++;
  return t;
};

function dealSizes(match: MatchState, handSize: number): SeatTuple<number> {
  const k = knockoutAux(match.aux);
  const size = (s: SeatIndex) => (k.out[s] ? 0 : k.dog[s] ? 1 : handSize);
  return [size(0), size(1), size(2), size(3)];
}

function initialHandState(ctx: DealContext): InitialHandState {
  const k = knockoutAux(ctx.aux);
  if (k.namer === null) {
    // First hand: trump is the top card of the undealt stock, turned face up.
    const turned: Card | undefined = ctx.deck[ctx.dealt];
    if (!turned) throw new Error('knockoutWhist: no card left to turn for trump');
    return {
      trump: { suit: turned.suit, ineligible: null, flippedCard: turned },
      breakStatus: {},
      bids: [null, null, null, null],
      phase: freshPlayingPhase,
    };
  }
  return {
    trump: { suit: null, ineligible: null },
    breakStatus: {},
    bids: [null, null, null, null],
    phase: { kind: 'trumpSelection', toAct: k.namer, round: 2, passes: [], maker: null, awaitingDiscard: false, namer: k.namer },
  };
}

/** The namer leads; on the first hand (no namer), the first seat with cards left of the dealer. */
function firstLeader({ hands, dealer, maker }: FirstLeaderContext): SeatIndex {
  if (maker !== undefined && maker !== null && hands[maker].length > 0) return maker;
  for (let k = 1; k <= 4; k++) {
    const s = ((dealer + k) % 4) as SeatIndex;
    if (hands[s].length > 0) return s;
  }
  throw new Error('knockoutWhist: nobody holds cards');
}

function scoring(state: HandState): HandScoreResult {
  const tricks = tricksBySeat(state);
  return {
    handScores: tricks,
    raw: tricks,
    floored: [false, false, false, false],
    breakdown: [{ tricks: tricks[0] }, { tricks: tricks[1] }, { tricks: tricks[2] }, { tricks: tricks[3] }],
  };
}

function finalizeMatch({ aux, hand }: FinalizeMatchContext): FinalizeMatchResult {
  const k = knockoutAux(aux);
  const tricks = tricksBySeat(hand);
  const inPlay = hand.seatsInPlay ?? [true, true, true, true];
  const out = [...k.out] as [boolean, boolean, boolean, boolean];
  const dog = [...k.dog] as [boolean, boolean, boolean, boolean];
  const dogUsed = [...k.dogUsed] as [boolean, boolean, boolean, boolean];
  for (const s of SEATS) {
    if (!inPlay[s]) continue;
    if (tricks[s] > 0) {
      dog[s] = false;
    } else if (dog[s] || dogUsed[s]) {
      out[s] = true;
      dog[s] = false;
    } else {
      dog[s] = true;
      dogUsed[s] = true;
    }
  }
  // Most tricks names trump next hand; a tie goes to the first of them from the dealer's left.
  let namer: SeatIndex = hand.dealer;
  let best = -1;
  for (let i = 1; i <= 4; i++) {
    const s = ((hand.dealer + i) % 4) as SeatIndex;
    if (inPlay[s] && tricks[s] > best) {
      best = tricks[s];
      namer = s;
    }
  }
  const next: KnockoutAux = { out, dog, dogUsed, namer };
  const total = hand.completedTricks.length;
  const sweeper = SEATS.find((s) => tricks[s] === total);
  const standing = SEATS.filter((s) => !out[s]);
  let winners: readonly SeatIndex[] | undefined;
  if (sweeper !== undefined && SEATS.filter((s) => inPlay[s]).length > 1) winners = [sweeper];
  else if (standing.length === 1) winners = standing;
  else if (hand.handNumber >= LAST_HAND) winners = [namer];
  return { aux: { knockout: next }, ...(winners ? { winners } : {}) };
}

/** Search reward: tricks, with a blank costing two (it spends the dog's life or knocks you out). */
const seatReward = (state: HandState, seat: SeatIndex): number => {
  const t = tricksBySeat(state)[seat];
  return t === 0 ? -2 : t;
};

export const knockoutWhist: GameDef = {
  id: 'knockoutWhist',
  name: 'Knockout Whist',
  short: 'Knockout',

  deck: STANDARD_52,
  handSize: (handNumber) => Math.max(1, LAST_HAND + 1 - handNumber),
  dealSizes,

  phaseSequence: ['trumpSelection', 'playing', 'scoring'],

  initialHandState,

  legalMoves: intersectLegalMoves(mustFollowLead),
  onCardPlayed: (ctx) => ({ trump: ctx.trump, breakStatus: ctx.breakStatus }),
  firstLeader,

  scoring,
  finalizeMatch,

  // The match ends by elimination (finalizeMatch.winners), never by score:
  // no presets tells the UI there is no target to show or choose.
  defaultTargetScore: 999,
  targetScorePresets: [],
  lowScoreWins: false,

  botHints: {
    mctsRewardScale: 7,
    negativeScoreShift: 2,
    tacticianStyle: 'trickMaximize',
    seatReward,
  },

  rulesText:
    'Seven cards each, then six, down to one. The first trump is turned from the stock; after that, whoever took the most tricks names trump and leads. Take no tricks and you are on a dog’s life: one card next hand, and a trick puts you back in. Blank again and you are out. Take every trick of a hand, or be the last one standing, to win; after the one-card hand, whoever takes that trick wins.',
};
