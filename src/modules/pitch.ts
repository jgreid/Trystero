// Pitch (Setback) as pure pieces: the one-round auction (2, 3, 4 or Smudge;
// the dealer may steal the bid and is stuck when everyone passes), the four
// points (High, Low, Jack, Game), the hand scoring (set back by the bid) and
// the match rule that a side goes out only on a hand where it made its bid.
// Wired together by games/pitch.ts; nothing here names the game to the engine.
//
// Rules as on pagat.com's Partnership Pitch page (see ui/data/gameSources.ts).

import type {
  AuctionPhase,
  AuctionProtocol,
  Call,
  Card,
  CardRanking,
  Contract,
  FinalizeMatchContext,
  FinalizeMatchResult,
  HandState,
  HouseRules,
  Level,
  Partnerships,
  SeatedCall,
  SeatIndex,
  Suit,
} from '../core/types.js';
import { CROSS_TABLE, SEATS, STANDARD_RANKING, teamOf } from '../core/types.js';
import type { ScoringStage } from './scoring.js';

export const PITCH_HAND_SIZE = 6;
export const PITCH_PARTNERS: Partnerships = CROSS_TABLE;

/** House rule: Low goes to the side that was dealt it, not the side that wins it in a trick. */
export const LOW_TO_HOLDER = 'lowToHolder';
/** House rule: the dealer must outbid like anyone else (no stealing the bid by matching it). */
export const DEALER_MUST_OUTBID = 'dealerMustOutbid';

/** A trump played to a side-suit lead shows no void: Pitch lets a player trump while holding the suit led. */
export const PITCH_RANKING: CardRanking = Object.freeze({ ...STANDARD_RANKING, mayTrumpInstead: true });

// ─── The auction ────────────────────────────────────────────────────────────

/** Bids are points, 2 to 4, and Smudge (5): all four points and all six tricks. */
export const SMUDGE: Level = 5;
export const PITCH_LEVELS: readonly Level[] = [2, 3, 4, SMUDGE];

const bid = (level: Level): Call => ({ kind: 'bid', level, strain: 'notrump' });

/** Pass first, then 2, 3, 4, Smudge. A bid names no suit: the pitcher's first card does. */
export const PITCH_CALLS: readonly Call[] = [{ kind: 'pass' }, ...PITCH_LEVELS.map(bid)];

/** One round: the dealer speaks fourth and last. */
const isDealersTurn = (phase: AuctionPhase): boolean => phase.calls.length === 3;

/**
 * A bid must beat the standing bid, except that the dealer may take it by
 * matching (unless the house rule says otherwise). When the first three pass
 * the dealer is stuck: a pass is not legal and 2 is the least they can bid.
 */
export function isLegalPitchCall(phase: AuctionPhase, call: Call, houseRules?: HouseRules): boolean {
  if (phase.calls.length >= 4) return false;
  const standing = phase.standingBid?.level ?? 0;
  const dealer = isDealersTurn(phase);
  switch (call.kind) {
    case 'pass':
      return !(dealer && standing === 0);
    case 'bid': {
      if (call.strain !== 'notrump' || !PITCH_LEVELS.includes(call.level)) return false;
      const steal = dealer && standing > 0 && houseRules?.[DEALER_MUST_OUTBID] !== true;
      return call.level > standing || (steal && call.level === standing);
    }
    case 'double':
    case 'redouble':
      return false;
  }
}

/** The last bid made is the contract (a steal matches the high bid and takes it). */
export function derivePitchContract(calls: readonly SeatedCall[], partnerships: Partnerships): Contract | null {
  for (let i = calls.length - 1; i >= 0; i--) {
    const c = calls[i]!;
    if (c.call.kind !== 'bid') continue;
    const pair = partnerships[teamOf(partnerships, c.seat)];
    const partner = pair[0] === c.seat ? pair[1] : pair[0];
    return { level: c.call.level, strain: 'notrump', doubling: 'none', declarer: c.seat, dummy: partner, noDummy: true };
  }
  return null;
}

export const pitchBidLabel = (level: number): string => (level >= SMUDGE ? 'Smudge' : String(level));

export const PITCH_AUCTION: AuctionProtocol = {
  firstCaller: ({ dealer }) => ((dealer + 1) % 4) as SeatIndex,
  isLegalCall: (phase, call, _side, houseRules) => isLegalPitchCall(phase, call, houseRules),
  isComplete: (phase) => phase.calls.length >= 4,
  deriveContract: derivePitchContract,
  calls: PITCH_CALLS,
  bidLabel: (call) => pitchBidLabel(call.level),
  declarerWord: 'pitcher',
  describeBid: (call) =>
    call.level >= SMUDGE
      ? 'Take all six tricks and all four points (the jack of trumps must be in play) to score 5, or be set back 5.'
      : `Win ${call.level} of the four points (High, Low, Jack, Game) or be set back ${call.level}.`,
  // The contract is counted in points, of the four on offer.
  contractTricks: (c) => ({ need: Math.min(c.level, 4), of: 4 }),
};

// ─── The four points ────────────────────────────────────────────────────────

/** What a card counts toward Game: ace 4, king 3, queen 2, jack 1, ten 10. */
export function gameValue(card: Card): number {
  switch (card.rank) {
    case 14:
      return 4;
    case 13:
      return 3;
    case 12:
      return 2;
    case 11:
      return 1;
    case 10:
      return 10;
    default:
      return 0;
  }
}

export interface PitchPoints {
  readonly trump: Suit | null;
  /** The side (0|1) that won each point, or null when nobody did. */
  readonly high: 0 | 1 | null;
  readonly low: 0 | 1 | null;
  readonly jack: 0 | 1 | null;
  readonly game: 0 | 1 | null;
  /** The cards behind High and Low (the highest and lowest trump in play). */
  readonly highCard: Card | null;
  readonly lowCard: Card | null;
  /** Each side's count toward Game. */
  readonly gameCount: readonly [number, number];
  readonly tricks: readonly [number, number];
  /** Points per side: how many of High, Low, Jack and Game it won. */
  readonly points: readonly [number, number];
}

/**
 * Who has won what so far, from the tricks taken. High goes to the side dealt
 * the highest trump in play; Low to the side that wins the lowest trump in a
 * trick (or, by house rule, the side dealt it); Jack to the side that wins
 * the jack of trumps, if it was dealt; Game to the side whose tricks count
 * more (a tie gives it to nobody).
 */
export function pitchPoints(state: HandState): PitchPoints {
  const trump = state.trump.suit;
  const side = (seat: SeatIndex) => teamOf(PITCH_PARTNERS, seat);
  const lowToHolder = state.houseRules?.[LOW_TO_HOLDER] === true;
  let highCard: Card | null = null;
  let lowCard: Card | null = null;
  let high: 0 | 1 | null = null;
  let low: 0 | 1 | null = null;
  let jack: 0 | 1 | null = null;
  const gameCount: [number, number] = [0, 0];
  const tricks: [number, number] = [0, 0];
  for (const t of state.completedTricks) {
    const winner = side(t.winner);
    tricks[winner]++;
    for (const p of t.plays) {
      gameCount[winner] += gameValue(p.card);
      if (trump === null || p.card.suit !== trump) continue;
      if (highCard === null || p.card.rank > highCard.rank) {
        highCard = p.card;
        high = side(p.seat);
      }
      if (lowCard === null || p.card.rank < lowCard.rank) {
        lowCard = p.card;
        low = lowToHolder ? side(p.seat) : winner;
      }
      if (p.card.rank === 11) jack = winner;
    }
  }
  const game = gameCount[0] === gameCount[1] ? null : gameCount[0] > gameCount[1] ? 0 : 1;
  const count = (s: 0 | 1) => [high, low, jack, game].filter((w) => w === s).length;
  return { trump, high, low, jack, game, highCard, lowCard, gameCount, tricks, points: [count(0), count(1)] };
}

/** The pitching side's result: what it scores (its points, 5 for a made Smudge, or minus the bid). */
export function pitcherScore(level: number, points: number, tricks: number, jackWon: boolean): number {
  if (level >= SMUDGE) return tricks === PITCH_HAND_SIZE && points === 4 && jackWon ? SMUDGE : -SMUDGE;
  return points >= level ? points : -level;
}

/** The two sides' hand scores, by side index. */
export function pitchHandScores(state: HandState): { readonly scores: readonly [number, number]; readonly made: boolean; readonly won: PitchPoints } | null {
  const c = state.contract;
  if (!c) return null;
  const won = pitchPoints(state);
  const makers = teamOf(PITCH_PARTNERS, c.declarer);
  const others = makers === 0 ? 1 : 0;
  const mine = pitcherScore(c.level, won.points[makers], won.tricks[makers], won.jack === makers);
  const scores: [number, number] = [0, 0];
  scores[makers] = mine;
  scores[others] = won.points[others];
  return { scores, made: mine > 0, won };
}

/**
 * The pitching side scores the points it won when they cover the bid, else it
 * is set back by the bid; the other side always scores what it won. Both
 * partners carry their side's score.
 */
export const pitchScoring: ScoringStage = (acc, state) => {
  const c = state.contract ?? null;
  const scored = pitchHandScores(state);
  for (const seat of SEATS) {
    if (!c || !scored) {
      acc.breakdown[seat] = { ...acc.breakdown[seat], passedOut: true };
      continue;
    }
    const team = teamOf(PITCH_PARTNERS, seat);
    const makers = team === teamOf(PITCH_PARTNERS, c.declarer);
    const points = scored.scores[team];
    const { won } = scored;
    acc.scores[seat] = (acc.scores[seat] ?? 0) + points;
    acc.raw[seat] = (acc.raw[seat] ?? 0) + points;
    acc.breakdown[seat] = {
      ...acc.breakdown[seat],
      makers,
      declarer: c.declarer,
      level: c.level,
      made: scored.made,
      high: won.high === team,
      low: won.low === team,
      jack: won.jack === team,
      jackInPlay: won.jack !== null,
      game: won.game === team,
      gameCount: won.gameCount[team],
      teamTricks: won.tricks[team],
      won: won.points[team],
      trump: won.trump,
      highRank: won.highCard?.rank ?? null,
      lowRank: won.lowCard?.rank ?? null,
      points,
    };
  }
};

/** What going out is worth to the search bots, in points: more than any hand. */
export const GO_OUT_BONUS = 6;

/** Would the pitching side go out with this hand's result (its bid made, its score at the target)? */
export function pitchersGoOut(state: HandState, scores: readonly [number, number], made: boolean): boolean {
  const c = state.contract;
  if (!c || !made || !state.standing) return false;
  const team = teamOf(PITCH_PARTNERS, c.declarer);
  return state.standing.scores[c.declarer] + scores[team] >= state.standing.target;
}

/**
 * The search bots' reward: the seat's side minus the other side, plus the
 * match when the hand ends it (the pitchers going out). Range without the
 * bonus: a made Smudge is +5 for the pitchers; a Smudge set with all four
 * points lost is −5 − 4 = −9.
 */
export function pitchSeatReward(state: HandState, seat: SeatIndex): number {
  const scored = pitchHandScores(state);
  const c = state.contract;
  if (!scored || !c) return 0;
  const team = teamOf(PITCH_PARTNERS, seat);
  const diff = scored.scores[team] - scored.scores[team === 0 ? 1 : 0];
  if (!pitchersGoOut(state, scored.scores, scored.made)) return diff;
  return diff + (team === teamOf(PITCH_PARTNERS, c.declarer) ? GO_OUT_BONUS : -GO_OUT_BONUS);
}
export const PITCH_REWARD_SHIFT = 9 + GO_OUT_BONUS;
export const PITCH_REWARD_SCALE = 2 * PITCH_REWARD_SHIFT;

// ─── Match rule ─────────────────────────────────────────────────────────────

/**
 * A side goes out only at the end of a hand in which it made its bid: the
 * pitchers win when their bid is made and their score is at the target. A
 * side that gets there on the other side's pitch has to wait, and bid.
 */
export function pitchFinalize(ctx: FinalizeMatchContext): FinalizeMatchResult {
  const aux = ctx.aux ?? {};
  const c = ctx.hand.contract ?? null;
  if (!c) return { aux, winners: null };
  const made = ctx.handScores[c.declarer] > 0;
  if (made && ctx.cumulative[c.declarer] >= ctx.targetScore) {
    const team = teamOf(PITCH_PARTNERS, c.declarer);
    return { aux, winners: SEATS.filter((s) => teamOf(PITCH_PARTNERS, s) === team) };
  }
  return { aux, winners: null };
}
