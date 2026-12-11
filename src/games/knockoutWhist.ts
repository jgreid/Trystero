// Knockout Whist. Seven cards, then six, down to one. The first hand's trump is
// turned from the stock; after that, whoever took the most tricks names trump
// (looking at their new hand) and leads. A tie for most names nobody: trump is
// turned again, and of the tied seats the one that won a trick last leads.
// (Balance pass 2026-12-05: ties used to go to the first tied seat from the
// dealer's left. The one-card hand only comes after a 1–1 split of the
// two-card hand — a sweep wins outright — so that seat named trump for the
// last trick, holding the one card, and won the match 85 % of the time.
// With the trump turned the leader wins it 66 %, and the match winner no
// longer leans to the first hand's leader: 25 / 26 / 25 / 24 % by seat over
// 2,000 Tactician matches, from 30 / 20 / 24 / 26 %.)
// A seat that takes no tricks is out —
// except that the first time it happens IN THE MATCH, the seat (or seats, if
// several blank on that hand) gets a "dog's life": one card next hand, and a
// trick with it puts the seat back in. Any later blank is out for good. That
// is the standard rule (pagat.com; canonical-rules pass 2026-12-07). The house
// rule `dogForEveryone` gives every seat its own dog's life, which was this
// game's rule before. A seat that takes every trick of a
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
  /** The table's dog's life has been handed out (the standard rule gives it once a match). Absent: not yet. */
  readonly dogGiven?: boolean;
  /** Names trump and leads next hand (most tricks last hand); null on the first hand and after a tie. */
  readonly namer: SeatIndex | null;
  /**
   * After a tie for most tricks: the tied seat that won a trick last. It
   * leads the next hand, whose trump is turned. Absent or null otherwise.
   */
  readonly tieLeader?: SeatIndex | null;
}

const FRESH: KnockoutAux = {
  out: [false, false, false, false],
  dog: [false, false, false, false],
  dogUsed: [false, false, false, false],
  namer: null,
};

export const LAST_HAND = 7;

/** House rule: every seat gets its own dog's life, not only the first to blank. */
export const DOG_FOR_EVERYONE = 'dogForEveryone';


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
  // No namer (the first hand, or a tie for most): trump is turned from the stock.
  if (k.namer === null) {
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

/**
 * The namer leads; after a tie, the tied seat that won a trick last (read
 * from the accumulator: the hand starts in play, with no maker); on the first
 * hand, the first seat with cards left of the dealer.
 */
function firstLeader({ hands, dealer, maker, aux }: FirstLeaderContext): SeatIndex {
  if (maker !== undefined && maker !== null && hands[maker].length > 0) return maker;
  const tieLeader = aux !== undefined ? (knockoutAux(aux).tieLeader ?? null) : null;
  if (tieLeader !== null && hands[tieLeader].length > 0) return tieLeader;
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
  // Standard: one dog's life for the table, to whoever blanks first (every
  // seat that blanks on that hand). House rule: one each.
  const forEveryone = hand.houseRules?.[DOG_FOR_EVERYONE] === true;
  const spent = k.dogGiven === true;
  let dogGiven = spent;
  for (const s of SEATS) {
    if (!inPlay[s]) continue;
    if (tricks[s] > 0) {
      dog[s] = false;
    } else if (dog[s] || dogUsed[s] || (!forEveryone && spent)) {
      out[s] = true;
      dog[s] = false;
    } else {
      dog[s] = true;
      dogUsed[s] = true;
      dogGiven = true;
    }
  }
  // Most tricks names trump next hand. A tie for most names nobody: the next
  // hand's trump is turned from the stock, as on the first hand (the tie rule
  // pagat.com gives beside cutting for it; a deal has no PRNG to cut with),
  // and the tied seat that won a trick last leads it.
  const best = Math.max(...SEATS.filter((s) => inPlay[s]).map((s) => tricks[s]));
  const top = SEATS.filter((s) => inPlay[s] && tricks[s] === best);
  const namer: SeatIndex | null = top.length === 1 ? top[0]! : null;
  const lastTopWin = [...hand.completedTricks].reverse().find((t) => top.includes(t.winner));
  const tieLeader: SeatIndex | null = namer === null && lastTopWin ? lastTopWin.winner : null;
  const next: KnockoutAux = {
    out,
    dog,
    dogUsed,
    namer,
    ...(dogGiven ? { dogGiven } : {}),
    ...(tieLeader !== null ? { tieLeader } : {}),
  };
  const total = hand.completedTricks.length;
  const sweeper = SEATS.find((s) => tricks[s] === total);
  const standing = SEATS.filter((s) => !out[s]);
  let winners: readonly SeatIndex[] | undefined;
  if (sweeper !== undefined && SEATS.filter((s) => inPlay[s]).length > 1) winners = [sweeper];
  else if (standing.length === 1) winners = standing;
  // The one-card hand has one trick, so its top seat is always alone.
  else if (hand.handNumber >= LAST_HAND) winners = top;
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

  houseRules: [
    {
      id: DOG_FOR_EVERYONE,
      label: 'A dog’s life for everyone',
      description:
        'Every player gets one dog’s life, the first time they take no tricks. The standard game gives it only to the first player to blank (or the players, if several blank on that hand).',
      default: false,
    },
  ],

  // The match ends by elimination (finalizeMatch.winners), never by score:
  // no presets tells the UI there is no target to show or choose.
  defaultTargetScore: 999,
  targetScorePresets: [],
  lowScoreWins: false,

  botHints: {
    mctsRewardScale: 7,
    negativeScoreShift: 2,
    tacticianStyle: 'trickMaximize',
    recommended: 'forecaster',
    seatReward,
  },

  rulesText:
    'Seven cards each, then six, down to one. The first trump is turned from the stock; after that, whoever took the most tricks names trump and leads (on a tie, trump is turned again, and whichever tied player won a trick last leads). Take no tricks and you are out, except that the first player this happens to (or players, if several blank on the same hand) gets a dog’s life: one card next hand, and a trick puts them back in. Take every trick of a hand, or be the last one standing, to win; after the one-card hand, whoever takes that trick wins.',
};
