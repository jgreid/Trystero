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
// v1 scope cuts (deliberate, documented): vulnerability is constant None;
// scoring is per-board raw points accumulated to a target (duplicate
// IMPs/matchpoints + the board vulnerability cycle are Stage 7); bidding is the
// simple sane `bridgeBidder` (expert strength is Stage 6); a passed-out board
// scores 0 and advances (no redeal).

import type { AuctionProtocol, GameDef, HandPhase, Partnerships, SeatIndex } from '../core/types.js';
import { STANDARD_52 } from '../modules/deck.js';
import { intersectLegalMoves, mustFollowLead } from '../modules/legalMoves.js';
import { leftOfDeclarer } from '../modules/firstLeader.js';
import { composeScoring, bridgeScoring, bridgeSeatReward, vulnerabilityForBoard } from '../modules/scoring.js';
import {
  deriveContract,
  firstCaller,
  isAuctionComplete,
  isLegalCall,
} from '../modules/auction.js';

const HAND_SIZE = 13;

export const BRIDGE_PARTNERSHIPS: Partnerships = [[0, 2], [1, 3]];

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
  handsPerSeat: 4,

  phaseSequence: ['auction', 'playing', 'scoring'],
  auction: bridgeAuction,
  partnerships: BRIDGE_PARTNERSHIPS,
  // Vulnerability follows the canonical 16-board duplicate cycle (pair 0 = N-S).
  vulnerabilityForBoard,

  // Declarer plays the dummy's cards: the controller of the dummy seat is the
  // declarer once the contract is set. Consumed by the server's authorization
  // check and the client/bot turn driver; identity for every other seat.
  controllerForSeat: (state, seat) =>
    state.contract && seat === state.contract.dummy ? state.contract.declarer : seat,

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
    trumpJustSet: false,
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
    seatReward: bridgeSeatReward,
  },

  rulesText:
    'Contract Bridge. Partners (0,2) vs (1,3). A multi-round auction of calls — level 1–7 × ' +
    'strain (♣<♦<♥<♠<NT) plus Pass/Double/Redouble — ends after three consecutive passes. The ' +
    'final bid sets the contract: its strain is trump (or No-Trump), and the declarer is the first ' +
    'of the contract side to have named that strain. The player to declarer’s left leads; the ' +
    'declarer’s partner becomes the dummy, exposed face-up and played by the declarer. Score per ' +
    'board: made contracts earn trick points + part-score/game/slam bonuses (doubled/redoubled and ' +
    'vulnerability adjust the stakes); defeated contracts pay undertrick penalties to the defenders. ' +
    'Vulnerability follows the standard 16-board cycle, raising both the bonuses and the penalties. ' +
    'First partnership to the target wins.',
};
