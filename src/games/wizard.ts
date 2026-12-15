// Maxwell's Demon: the rules of Wizard (Ken Fisher, 1984), as published, under
// this table's own name. "Wizard" is its publisher's trademark, so since 4.5
// the player reads "Maxwell's Demon" and the four cards that always win are
// Demons (the sorting demon of the Nefastis Machine, The Crying of Lot 49).
// The id, the 'wizard' suit on the wire and the names in the code are
// unchanged, so saved matches, records and remote tables carry over.
//
// 60-card deck (52 + 4 Wizards + 4 Jesters). Round one deals one card each, round two two, and so on until the
// pack is dealt out: fifteen rounds for four players. The top of the undealt
// stock is turned for trump: a Jester means no trump, a Wizard lets the DEALER
// choose the trump suit (after looking at their hand), and the last round,
// with no card left to turn, has no trump. Bid exact tricks (no hook).
// Hit: 20 + 10 × bid. Miss: −10 × |took − bid|. Highest total after the last
// round wins.
//
// The match length is a count of rounds: 15 is the full game (1, 2, … 15
// cards), 8 the short game (1, 3, 5, … 15: every other round, keeping the arc
// from a one-card guess to the whole pack). The house rule "Seven cards every
// hand" deals seven throughout, which is how this table played Wizard until
// 2026-12-07 (then as a race to 200 points, with trump picked for the dealer).
//
// Wizards always win the trick they're played in (the FIRST wizard if several).
// A LED wizard imposes no follow-suit obligation — everyone may play anything and
// the wizard wins outright. Jesters always lose, EXCEPT a trick of nothing but
// Jesters, which goes to the leader. Specials are *always* legal to play.

import type { GameDef, BiddingProtocol, MatchShape, SeatCount, SeatIndex } from '../core/types.js';
import { WIZARD_60 } from '../modules/deck.js';
import { intersectLegalMoves, mustFollowLeadOrSpecial } from '../modules/legalMoves.js';
import { leftOfDealer } from '../modules/firstLeader.js';
import { bidPayoffRange, composeScoring, wizardBidPayoff, wizardPayoff } from '../modules/scoring.js';
import { biddingPhaseFor } from './phases.js';

/** House rule id: every hand is seven cards. */
export const WIZARD_SEVEN_EVERY_HAND = 'sevenEveryHand';

/** Rounds in the full game for four players: 60 cards / 4. */
export const WIZARD_FULL_ROUNDS = 15;
const WIZARD_FIXED_SIZE = 7;

/** Rounds in the full game at a table of `n`: the 60 cards dealt right out in the last. */
const fullRounds = (n: number): number => 60 / n;
/** Rounds in the short game: every other round of the full one (1, 3, 5, …). */
const shortRounds = (n: number): number => Math.ceil(fullRounds(n) / 2);

/**
 * Cards each in round `handNumber`: the round number in the full game, every
 * other round (1, 3, …) in the short one, seven under the house rule.
 */
const handSizeAt =
  (n: number) =>
  (handNumber: number, shape?: MatchShape): number => {
    if (shape?.houseRules[WIZARD_SEVEN_EVERY_HAND] === true) return WIZARD_FIXED_SIZE;
    const full = fullRounds(n);
    const rounds = shape?.targetScore ?? full;
    const r = Math.min(Math.max(1, handNumber), rounds);
    return rounds === shortRounds(n) ? Math.min(full, 2 * r - 1) : Math.min(full, r);
  };

const NUMBER = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen', 'Twenty'];

const SIZES: readonly SeatCount[] = [3, 4, 5, 6];
const built = new Map<SeatCount, GameDef>();
const at = (n: SeatCount): GameDef => {
  let def = built.get(n);
  if (!def) built.set(n, (def = make(n)));
  return def;
};

const make = (n: SeatCount): GameDef => {
  const full = fullRounds(n);
  const short = shortRounds(n);
  const wizardPayoffRange = bidPayoffRange(wizardPayoff, full);
  const wizardBidding: BiddingProtocol = {
    firstBidder: ({ dealer }) => (((dealer + 1) % n) as SeatIndex),
    hookRule: false,
    maxBid: (handSize) => handSize,
    payoff: wizardPayoff,
  };
  return {

  id: 'wizard',
  name: 'Maxwell’s Demon',
  short: 'Demon',

  deck: WIZARD_60,
  handSize: handSizeAt(n),
  ...(n !== 4 ? { seatCount: n } : {}),
  seatOptions: SIZES,
  forSeats: at,

  phaseSequence: ['bidding', 'playing', 'scoring'],
  bidding: wizardBidding,

  houseRules: [
    {
      id: WIZARD_SEVEN_EVERY_HAND,
      label: 'Seven cards every hand',
      description:
        'Every hand deals seven cards instead of one more each round. A quicker, flatter game: the match length is then simply how many hands you play.',
      default: false,
    },
  ],

  initialHandState: ({ deck, dealt, dealer }) => {
    // The top of the undealt stock is turned for trump. None left (the last
    // round deals the pack out) or a Jester: no trump. A Wizard: the dealer
    // names the suit, having seen their hand, before anyone bids (the
    // engine's trump-selection phase with the dealer as namer, then bidding).
    const flipped = deck[dealt];
    const firstBidder = wizardBidding.firstBidder({ dealer });
    const bids = [null, null, null, null] as const;
    if (flipped === undefined) {
      return { trump: { suit: null, ineligible: null }, breakStatus: {}, bids, phase: biddingPhaseFor(firstBidder) };
    }
    if (flipped.suit === 'wizard') {
      return {
        trump: { suit: null, ineligible: null, flippedCard: flipped },
        breakStatus: {},
        bids,
        phase: { kind: 'trumpSelection', toAct: dealer, round: 2, passes: [], maker: null, awaitingDiscard: false, namer: dealer },
      };
    }
    const trumpSuit = flipped.suit === 'jester' ? null : (flipped.suit as 'clubs' | 'diamonds' | 'hearts' | 'spades');
    return {
      trump: { suit: trumpSuit, ineligible: null, flippedCard: flipped },
      breakStatus: {},
      bids,
      phase: biddingPhaseFor(firstBidder),
    };
  },

  legalMoves: intersectLegalMoves(mustFollowLeadOrSpecial),
  onCardPlayed: (ctx) => ({ trump: ctx.trump, breakStatus: ctx.breakStatus }),
  firstLeader: leftOfDealer,

  scoring: composeScoring([wizardBidPayoff]),

  // The match is a fixed number of rounds; the number names the series.
  matchLength: 'hands',
  defaultTargetScore: full,
  targetScorePresets: [short, full],
  describeMatchLength: ({ targetScore, houseRules }) =>
    houseRules[WIZARD_SEVEN_EVERY_HAND] === true
      ? `${targetScore} hands of seven cards`
      : targetScore === short
        ? `${short} rounds: 1 card each, then 3, 5, up to ${2 * short - 1}`
        : `${full} rounds: 1 card each, then 2, 3, up to ${full}`,
  lowScoreWins: false,

  // Wizard's hand-score range is derived from the payoff function over the
  // largest hand (fifteen cards): shift = −min so the floor is 0; scale =
  // max − min. If the payoff formula changes, these update automatically.
  botHints: {
    mctsRewardScale: wizardPayoffRange.max - wizardPayoffRange.min,
    negativeScoreShift: -wizardPayoffRange.min,
    tacticianStyle: 'trickMaximize',
    recommended: 'forecaster',
  },

  rulesText:
    `60-card deck: the usual 52, four Demons and four Jesters. ${NUMBER[full]} rounds: one card each in the first, two in the second, up to all ${NUMBER[full]!.toLowerCase()}. After the deal the next card is turned up: its suit is trump. A Jester turned means no trump; a Demon turned lets the dealer choose trump after looking at their hand; the last round has no card to turn and no trump. Each player bids exactly how many tricks they will take. Follow suit if you can, but a Demon or Jester may always be played. The first Demon played wins the trick, and leading a Demon frees everyone from following suit. Jesters always lose — except a trick of nothing but Jesters, which goes to the player who led. Hit your bid: 20 + 10 a trick. Miss: −10 for each trick over or under. The highest total after the last round wins.`,
  };
};

export const wizard: GameDef = at(4);
