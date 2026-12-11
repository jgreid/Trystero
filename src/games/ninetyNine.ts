// Ninety-Nine (David Parlett, 1974). Three players, 36 cards (six to ace),
// twelve each. Every player bids by laying three cards aside face down: the
// suits of those bid-cards ARE the bid — ♦ 0, ♠ 1, ♥ 2, ♣ 3 tricks each, so a
// bid runs 0 to 9 — and the other nine are played. A trick is a point; making
// your bid exactly is worth a bonus that shrinks the more players make theirs
// (30 alone, 20 each for two, 10 each for all three). One player may declare
// (bid-cards face up, ±30) or reveal (hand exposed too, ±60); a failed premium
// pays every opponent. The first hand is played at no trump; after that the
// number who made their bid names trump: none ♦, one ♠, two ♥, three ♣.
// First to 100 wins (99 is the most one hand can score).
//
// The table has four chairs; this def uses three (`seatCount: 3`), so seat 3
// is never dealt in. The bid-by-discard is a `passing` phase with direction
// 'discard': the engine sets the cards aside and stamps the bids from
// `bidOf`, kept secret except a premium seat's. The count of successes rides
// in `MatchState.aux` to set the next hand's trump.
//
// Two simplifications from the table game, both in the rule text: premiums
// are chosen with the discard (simultaneously), resolved by Parlett's own
// priority — a reveal beats a declaration, then the seat nearest the dealer's
// left — rather than called in turn; and every bid is shown at the end of the
// hand, not only the winners'.

import type {
  Card,
  DealContext,
  FinalizeMatchContext,
  FinalizeMatchResult,
  GameDef,
  HandScoreResult,
  HandState,
  InitialHandState,
  MatchAux,
  PassingProtocol,
  SeatIndex,
  SeatTuple,
  StandardSuit,
} from '../core/types.js';
import { mapSeats, playingSeats } from '../core/types.js';
import type { DeckConfig } from '../modules/deck.js';
import { intersectLegalMoves, mustFollowLead } from '../modules/legalMoves.js';
import { leftOfDealer } from '../modules/firstLeader.js';

/** Six to ace in four suits: 36 cards. */
export const PIQUET_36: DeckConfig = { rankRange: [6, 14] };

/** What one bid-card is worth, by suit: a diamond is a nought, a spade has one point, a heart two cheeks, a club three leaves. */
export const BID_VALUE: Readonly<Record<StandardSuit, number>> = { diamonds: 0, spades: 1, hearts: 2, clubs: 3 };

export const bidOfDiscards = (cards: readonly Card[]): number =>
  cards.reduce((sum, c) => sum + (BID_VALUE[c.suit as StandardSuit] ?? 0), 0);

/** Next hand's trump by how many made their bid this hand (index = successes). */
export const TRUMP_BY_SUCCESSES: readonly StandardSuit[] = ['diamonds', 'spades', 'hearts', 'clubs'];

/** Success bonus per successful player, by how many succeeded (index = successes). */
export const SUCCESS_BONUS: readonly number[] = [0, 30, 20, 10];

export const PREMIUM_VALUE = { declare: 30, reveal: 60 } as const;

/** Cross-hand state, kept in `MatchState.aux.ninetyNine`. */
export interface NinetyNineAux {
  /** Players who made their bid last hand; null before the first hand (no trump). */
  readonly lastSuccesses: number | null;
}

export function ninetyNineAux(aux: MatchAux | undefined): NinetyNineAux {
  return (aux?.['ninetyNine'] as NinetyNineAux | undefined) ?? { lastSuccesses: null };
}

const SEATS3 = playingSeats({ seatCount: 3 });

const ninetyNinePassing: PassingProtocol = {
  passSize: 3,
  direction: () => 'discard',
  bidOf: bidOfDiscards,
  premiums: true,
};

function initialHandState(ctx: DealContext): InitialHandState {
  const { lastSuccesses } = ninetyNineAux(ctx.aux);
  // A deal with no record of the last hand but past hand 1 is one the
  // measurement tools set up outside a match (the Arena, the Lab's luck
  // replays): give it every trump in turn, so they do not measure only the
  // no-trump opening hand. A real match always carries the record.
  const suit =
    lastSuccesses !== null
      ? TRUMP_BY_SUCCESSES[lastSuccesses] ?? null
      : ctx.handNumber > 1
        ? ([null, ...TRUMP_BY_SUCCESSES] as const)[ctx.handNumber % 5]!
        : null;
  return {
    trump: { suit, ineligible: null },
    breakStatus: {},
    bids: [null, null, null, null],
    phase: {
      kind: 'passing',
      pass: {
        direction: 'discard',
        // The empty chair has nothing to lay aside: committed from the start.
        selections: mapSeats(ctx.hands, (h) => (h.length > 0 ? null : [])),
        premiums: [null, null, null, null],
      },
    },
  };
}

/** Tricks per seat, counted from the tricks themselves (three cards a trick here, not four). */
export const tricksBySeat = (state: HandState): SeatTuple<number> => {
  const t: [number, number, number, number] = [0, 0, 0, 0];
  for (const trick of state.completedTricks) t[trick.winner]++;
  return t;
};

/** Did each seat take exactly its bid? (false for the empty chair). */
export const madeBids = (state: HandState): SeatTuple<boolean> => {
  const tricks = tricksBySeat(state);
  return mapSeats(state.bids, (bid, seat) => bid !== null && tricks[seat] === bid);
};

function scoring(state: HandState): HandScoreResult {
  const tricks = tricksBySeat(state);
  const made = madeBids(state);
  const successes = SEATS3.filter((s) => made[s]).length;
  const bonus = SUCCESS_BONUS[successes] ?? 0;
  const premium = state.premium ?? null;
  const scores: [number, number, number, number] = [0, 0, 0, 0];
  const premiumPts: [number, number, number, number] = [0, 0, 0, 0];
  for (const s of SEATS3) scores[s] = tricks[s] + (made[s] ? bonus : 0);
  if (premium) {
    const value = PREMIUM_VALUE[premium.kind];
    if (made[premium.seat]) premiumPts[premium.seat] = value;
    else for (const s of SEATS3) if (s !== premium.seat) premiumPts[s] = value;
  }
  for (const s of SEATS3) scores[s] += premiumPts[s];
  const breakdown = mapSeats(scores, (_, seat) =>
    SEATS3.includes(seat)
      ? {
          tricks: tricks[seat],
          bid: state.bids[seat],
          made: made[seat],
          bonus: made[seat] ? bonus : 0,
          premium: premiumPts[seat],
          ...(premium?.seat === seat ? { premiumBid: premium.kind } : {}),
        }
      : { emptySeat: true },
  );
  return { handScores: scores, raw: scores, floored: [false, false, false, false], breakdown };
}

function finalizeMatch({ hand }: FinalizeMatchContext): FinalizeMatchResult {
  const made = madeBids(hand);
  const next: NinetyNineAux = { lastSuccesses: SEATS3.filter((s) => made[s]).length };
  return { aux: { ninetyNine: next } };
}

/**
 * Search reward: my hand score against the average of my two opponents'. A
 * three-way race is relative: a failed declaration pays both opponents, and
 * an opponent who makes their bid trims mine from 30 to 20, so spoiling a bid
 * is worth something too.
 */
const seatReward = (state: HandState, seat: SeatIndex): number => {
  if (state.phase.kind !== 'scoring') return 0;
  const s = state.phase.result.handScores;
  const others = SEATS3.filter((o) => o !== seat);
  const theirs = others.reduce<number>((a, o) => a + s[o], 0) / others.length;
  return s[seat] - theirs;
};

export const ninetyNine: GameDef = {
  id: 'ninetyNine',
  name: 'Ninety-Nine',
  short: '99',

  deck: PIQUET_36,
  handSize: () => 12,
  seatCount: 3,

  phaseSequence: ['passing', 'playing', 'scoring'],
  passing: ninetyNinePassing,

  initialHandState,

  legalMoves: intersectLegalMoves(mustFollowLead),
  onCardPlayed: (ctx) => ({ trump: ctx.trump, breakStatus: ctx.breakStatus }),
  firstLeader: leftOfDealer,

  scoring,
  finalizeMatch,

  defaultTargetScore: 100,
  targetScorePresets: [100, 200, 300],
  lowScoreWins: false,

  botHints: {
    // Relative reward: own score minus the opponents' mean, about −100…+100.
    mctsRewardScale: 200,
    negativeScoreShift: 100,
    tacticianStyle: 'exactBid',
    recommended: 'forecaster',
    seatReward,
  },

  rulesText:
    'Three players, 36 cards (six to ace), twelve each. Bid by laying three cards aside face down: each ♦ counts 0, ♠ 1, ♥ 2, ♣ 3, and the total is how many of the nine tricks you must take, exactly. Every trick scores 1. Make your bid and score 30 if you are the only one, 20 each if two make it, 10 each if all three do. With your discard you may declare (your bid-cards are shown: +30 if you make it, otherwise each opponent scores 30) or reveal (your whole hand is shown too: ±60). Only one premium stands: a reveal beats a declaration, then the player nearest the dealer’s left. The first hand has no trump; after that, trump is ♦ if nobody made their bid last hand, ♠ if one did, ♥ if two, ♣ if all three. Bids are shown when the hand ends. First to 100 wins.',
};
