// Contract Bridge. 4-player fixed partnership (0,2) vs (1,3), 52-card deck,
// 13 tricks. The canon's hardest game — it exercises the auction, partnership,
// contract/declarer/dummy, and contract-scoring infrastructure added in
// STAGE6_BRIDGE_PLAN.md. Everything game-specific lives behind declarative
// seams; the engine never names Bridge.
//
// What the auction sets: the final bid fixes the trump strain (or No-Trump),
// the declarer (first of the contract side to name that strain), and the dummy
// (declarer's partner). The opening lead is made by the player to declarer's
// left; the dummy is then exposed and PLAYED BY the declarer — expressed via
// `controllerForSeat` (dummy → declarer), which the server and client/bot turn
// driver consult (the engine kernel stays submitter-agnostic).
//
// Scoring: vulnerability follows the canonical 16-board duplicate cycle, and the
// base game accumulates per-board raw points to a target. The sibling
// `bridgeImps` (Duplicate Bridge (IMPs)) scores each board in IMPs against the same deal
// played at a second, all-bot table (see below). Still simple by design: bidding
// is the sane `bridgeBidder` (not expert). A passed-out board scores 0 and
// advances (no redeal). Par-IMPs and matchpoints remain future work (the Bridge
// improvement plan).

import type { AuctionProtocol, GameDef, HandPhase, HandState, Partnerships, SeatIndex } from '../core/types.js';
import { controllerOf, CROSS_TABLE } from '../core/types.js';
import { STANDARD_52 } from '../modules/deck.js';
import { intersectLegalMoves, mustFollowLead } from '../modules/legalMoves.js';
import { leftOfDeclarer } from '../modules/firstLeader.js';
import {
  composeScoring,
  bridgeScoring,
  bridgeTeamsScoring,
  bridgeSeatReward,
  vulnerabilityForBoard,
} from '../modules/scoring.js';
import {
  deriveContract,
  firstCaller,
  isAuctionComplete,
  isLegalCall,
} from '../modules/auction.js';

const HAND_SIZE = 13;

/** Bridge's pairing: the cross-table one, the only pairing supported (see `CROSS_TABLE`). */
export const BRIDGE_PARTNERSHIPS: Partnerships = CROSS_TABLE;

const bridgeAuction: AuctionProtocol = {
  firstCaller,
  isLegalCall: (phase, call, callerSide) => isLegalCall(phase, call, callerSide, BRIDGE_PARTNERSHIPS),
  isComplete: isAuctionComplete,
  deriveContract,
};

const openingAuctionPhase = (dealer: SeatIndex): HandPhase => ({
  kind: 'auction',
  toCall: dealer,
  calls: [],
  standingBid: null,
  doubling: 'none',
  consecutivePasses: 0,
});

export const bridge: GameDef = {
  id: 'bridge',
  name: 'Bridge',
  short: 'BR',

  deck: STANDARD_52,
  handSize: () => HAND_SIZE,

  phaseSequence: ['auction', 'playing', 'scoring'],
  auction: bridgeAuction,
  partnerships: BRIDGE_PARTNERSHIPS,
  // Vulnerability follows the canonical 16-board duplicate cycle (pair 0 = N-S),
  // keyed off the board number. Note a cosmetic offset from the official
  // duplicate chart: here board 1's dealer is seat 0 (= South, via the generic
  // "seat 0 deals hand 1" rule in engine.dealHand), whereas the official chart
  // has North deal board 1. This shifts only the dealer LABEL — the vulnerability
  // schedule and all scoring key off the board number, so play is unaffected.
  vulnerabilityForBoard,

  // Declarer plays the dummy's cards: the controller of the dummy seat is the
  // declarer once the contract is set. Consumed by the server's authorization
  // check and the client/bot turn driver; identity for every other seat.
  controllerForSeat: (state, seat) => controllerOf(state, seat),

  initialHandState: ({ dealer }) => ({
    // Trump is unknown until the auction resolves it from the contract strain.
    trump: { suit: null, ineligible: null },
    breakStatus: {},
    bids: [null, null, null, null],
    phase: openingAuctionPhase(dealer),
  }),

  // Bridge play: follow suit if able; no lead restriction; trump (or NT) is set
  // from the contract and resolved by the universal trick winner.
  legalMoves: intersectLegalMoves(mustFollowLead),

  onCardPlayed: (ctx) => ({
    trump: ctx.trump,
    breakStatus: ctx.breakStatus,
  }),

  firstLeader: leftOfDeclarer,

  scoring: composeScoring([bridgeScoring]),

  defaultTargetScore: 1000,
  targetScorePresets: [500, 1000, 2000],
  lowScoreWins: false,

  botHints: {
    // The search bots use the per-SIDE reward (bridgeSeatReward), which is SIGNED.
    // Its theoretical range is ±7600 (a redoubled vulnerable contract set 13), but
    // those doubled-catastrophe extremes are vanishingly rare; these constants size
    // the band for the realistic swing (undoubled is ±2220, most doubled outcomes
    // sit inside ±3000). terminalReward shifts by negativeScoreShift and clamps into
    // [0, mctsRewardScale], so the rare ±7600 tail saturates rather than driving
    // UCB1 negative — keeping the common-case exploit signal well-scaled.
    mctsRewardScale: 6000,
    negativeScoreShift: 3000,
    tacticianStyle: 'trickMaximize',
    recommended: 'strategist',
    seatReward: bridgeSeatReward,
    // Card play is double-dummy PIMC (see bots/bridgePlay.ts): the Strategist
    // samples plausible layouts and solves each exactly. The bridgeImps variant
    // inherits this via spread.
    useDoubleDummy: true,
  },

  rulesText:
    'Contract Bridge. You and the player opposite are partners. A multi-round auction of calls — level 1–7 × ' +
    'strain (♣<♦<♥<♠<NT) plus Pass/Double/Redouble — ends after three consecutive passes follow a ' +
    'bid (four opening passes with no bid at all pass the board out, scored zero). The ' +
    'final bid sets the contract: its strain is trump (or No-Trump), and the declarer is the first ' +
    'of the contract side to have named that strain. The player to declarer’s left leads; the ' +
    'declarer’s partner becomes the dummy, exposed face-up and played by the declarer. Score per ' +
    'board: made contracts earn trick points + part-score/game/slam bonuses (doubled/redoubled and ' +
    'vulnerability adjust the stakes); defeated contracts pay undertrick penalties to the defenders. ' +
    'Vulnerability follows the standard 16-board cycle, raising both the bonuses and the penalties. ' +
    'First partnership to the target wins.',
};

// ─── Teams variant (IMPs against a field of other tables) ────────────────────
//
// Identical to Bridge in every rule of play; only the scoring differs. Every
// board is also played at a second table by bots, with the same cards in the
// same seats (`referenceTable`: the driver that dealt the hand plays it out
// under plain `bridge` and stamps the result on the hand). The board's IMPs
// are the difference between the two tables' N-S results on the whole-IMP
// table, as at a real teams match (bridgeTeamsScoring in modules/scoring.ts):
// bad cards no longer lose a match, and bidding the game the other table
// missed wins it. The search bots keep their RAW per-side reward
// (bridgeSeatReward), so card play is unchanged. The id stays `bridgeImps`
// so saved settings, invites and lobby URLs keep working; it replaced the
// single-table swing-IMPs-against-zero variant (2026-12-04, Jeff's call).
// Since 2026-12-05 (Jeff: "score IMPs based on multiple simulated plays of
// the hand") the board is played at a field of nine other tables, not one,
// and cross-IMPed against all of them (`fieldSize`, `crossImps`).

/** Seat letters for summaries: seat 0 is South (see vulnerabilityForBoard above). */
const SEAT_LETTER = ['S', 'W', 'N', 'E'] as const;
const STRAIN_GLYPH = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠', notrump: 'NT' } as const;

/** "4♠X by S, 9 tricks, −200 N-S" for a scored board; "Passed out" when nobody bid. */
export function describeBridgeResult(scored: HandState): string {
  const c = scored.contract;
  if (!c) return 'Passed out';
  const tricks =
    Math.floor(scored.wonCards[c.declarer].length / 4) + Math.floor(scored.wonCards[c.dummy].length / 4);
  const dbl = c.doubling === 'doubled' ? 'X' : c.doubling === 'redoubled' ? 'XX' : '';
  const raw = scored.phase.kind === 'scoring' ? scored.phase.result.raw : [0, 0, 0, 0];
  const ns = (raw[0] ?? 0) - (raw[1] ?? 0);
  const sign = ns > 0 ? '+' : ns < 0 ? '−' : '';
  return `${c.level}${STRAIN_GLYPH[c.strain]}${dbl} by ${SEAT_LETTER[c.declarer]}, ${tricks} tricks, ${sign}${Math.abs(ns)} N-S`;
}

/**
 * The tables in a Bridge field (Teams and the daily board). Nine is every
 * pairing of the three bidding styles once (bots/fieldStyles.ts), and it is
 * what fits: a Strategist table takes about 3 s, so the field is ~30 s of
 * background work against the several minutes a person spends on a board,
 * and nine tables cut the noise of one other table to a third (1/√9).
 */
export const BRIDGE_FIELD_SIZE = 9;

export const bridgeImps: GameDef = {
  ...bridge,
  id: 'bridgeImps',
  name: 'Duplicate Bridge (IMPs)',
  short: 'IMP',
  scoring: composeScoring([bridgeTeamsScoring]),
  // Nine other tables, one per pairing of bidding styles (bots/fieldStyles.ts).
  referenceTable: { def: bridge, describe: describeBridgeResult, fieldSize: BRIDGE_FIELD_SIZE },
  // A teams match is a fixed number of boards; the side with more IMPs wins.
  matchLength: 'hands',
  defaultTargetScore: 16,
  targetScorePresets: [8, 16, 24],
  rulesText:
    'Contract Bridge scored as a teams match against a field. Play is identical to Bridge: the auction ' +
    'sets the contract, the declarer plays the dummy, vulnerability follows the 16-board cycle. Every ' +
    'board is also played at nine other tables by bots, holding the same cards in the same seats; ' +
    'some of those pairs bid aggressively, some soundly. Your result is compared with each table on ' +
    'the standard IMP table (20 points = 1 IMP up to 4000+ = 24) and the nine are averaged, so a ' +
    'board reads in tenths: making a game most of the field missed is worth nearly 10 IMPs, an ' +
    'overtrick usually under 1. The side that beat the field gets the IMPs. A passed-out board is ' +
    'compared like any other result. A match is 8, 16 or 24 boards; the side with more IMPs wins.',
};
