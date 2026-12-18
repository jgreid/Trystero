// Tactician — memory-aware rule-based bot.
//
// Dispatches on the def's `tacticianStyle`:
//   suitPointsSecond → Sloppy Seconds: one trick of lookahead, scored by the
//                      expected second-place standings (bots/ssLookahead.ts)
//   trickMaximize    → Whist / Diminishing Whist / Oh Hell / Wizard / Spades /
//                      Bridge: maximize tricks, mind trumps (a bid of zero
//                      flips to trick avoidance; partnership games add the
//                      partner-trust gate below)
//   pointAvoidance   → Hearts: minimize points taken, dump Q♠
//
// Partner awareness (ROADMAP 5), on by default for any def that declares
// `partnerships` and off for everything else, so the solitaire games' recorded
// trajectories never move:
//   - bidding (per-seat bids, Spades): nil on a hand with nothing to win, never
//     into a partner's nil; otherwise a team-aware count — a little under the
//     raw estimate (an over-bid costs 20 × the bid, an under-bid costs a bag),
//     one more when covering a partner's nil, never past what the pair can take;
//   - play: cover partner's nil (lead high, win high before them, overtake a
//     trick they are unluckily winning), and once the team contract is made
//     duck every trick that would only be a bag — unless the opponents can
//     still be set, when a trick taken from them is worth far more than a bag.
// Bridge (an auction, no per-seat bids) is unchanged: a "second hand low"
// default was tried and measured neutral over 400 Tactician-pair matches, so
// it was not kept; the PIMC solver is the Bridge card player that matters.
//
// Sloppy Seconds plays one trick of lookahead scored by the end-of-hand
// standings (`bots/ssLookahead.ts`); the older per-card scoring it uses for
// the other seats' plays is in `modules/ssScoring.ts`, shared with Saboteur.

import { rankingOf } from '../core/types.js';
import type {
  Call,
  GameDef,
  Card,
  CardRanking,
  HandState,
  Play,
  SeatIndex,
  StandardSuit,
  Suit,
  TrumpCall,
} from '../core/types.js';
import { STANDARD_RANKING, STANDARD_SUITS, isStandardSuit, partnerOf } from '../core/types.js';
import { BOWER_RANKING, trumpCountIf } from '../modules/bowers.js';
import { legalTrumpCalls } from '../modules/trumpSelection.js';
import { moonCard, moonDefenceCard } from './moon.js';
import { prizeKeepers, prizePass, prizePlay } from './prize.js';
import { penaltyAvoidanceCard, penaltyAvoidancePass } from './penaltyAvoidance.js';
import { bidWhistCall, bidWhistTrumpCall, bridgeCall, exactBidChoose, fiveHundredCall, fiveHundredDiscard, heuristicDiscard, misereCard, sealedBid, sealedChallenge, sealedPlay, ordersPlay, ordersPostcard, ordersTake, pinochleCall, pinochleCard, pinochlePass, pinochleTrumpCall, pitchCall, pitchCard, prepareBotKits, rookCall, rookCard, rookTrumpCall, skatCall, skatCard, skatTrumpCall } from './botKits.js';
import { computeTableMemory, voidCount } from '../modules/memory.js';
import { partnershipStatus } from './partnership.js';
import { determineWinner, wouldWin } from '../modules/trickWinner.js';
import { ssHeuristicCard, ssLookaheadCard } from './ssLookahead.js';
import type { BotContext, BotStrategy } from './types.js';
import { randomPass } from './random.js';

type Mem = ReturnType<typeof computeTableMemory>;

const activeTrickPlays = (state: HandState): readonly Play[] =>
  state.phase.kind === 'playing' ? state.phase.trick.plays : [];

// ─── Style 2: Trick-maximize (Whist / Oh Hell / Wizard) ─────────────────────

export function trickMaximizeChoose(
  state: HandState,
  seat: SeatIndex,
  legal: readonly Card[],
  mem: Mem,
  partnered = false,
  partnerAware = false,
  ranking: CardRanking = STANDARD_RANKING,
): Card {
  if (legal.length === 1) return legal[0]!;
  const trumpSuit = state.trump.suit;
  // Trump membership and in-suit order by the def's ranking (Euchre's bowers);
  // the standard ranking is the printed suit and rank.
  const isTrump = (c: Card): boolean => trumpSuit !== null && ranking.effectiveSuit(c, trumpSuit) === trumpSuit;
  const rv = (c: Card): number => ranking.rankValue(c, trumpSuit);

  // A misère (Five Hundred): the declarer is trying to take no tricks.
  const misereBy = state.contract?.misere ? state.contract.declarer : null;
  if (misereBy === seat) return avoidTricksChoose(state, seat, legal, trumpSuit, ranking);

  // Bid-zero (a Spades nil, or an Oh Hell / Wizard bid of 0): the aim is to take
  // NO tricks, so avoid winning rather than maximize. Without this, a Tactician
  // that bid nil in Spades deterministically busts its own bid (and the tricks
  // become team bags). Whist has no bids (null), so this never fires there.
  if (state.bids[seat] === 0) {
    return avoidTricksChoose(state, seat, legal, trumpSuit, ranking);
  }

  // A bid of one's own, made (Oh Hell, Maxwell's Demon, the contract Whists): every further trick breaks it,
  // so duck from here, as after a bid of zero. Partnerships settle this by the team's contract below.
  const ownBid = partnered ? null : state.bids[seat];
  if (ownBid != null && (mem.tricksWon[seat] ?? 0) >= ownBid) {
    return avoidTricksChoose(state, seat, legal, trumpSuit, ranking);
  }

  // The team's contract (ROADMAP 5; null for an auction game or no bidding).
  const team = partnered && partnerAware ? partnershipStatus(state, seat, mem.tricksWon) : null;
  const partner = partnerOf(seat);
  // Our contract is made and every further trick is a bag: duck — unless
  // partner's nil still needs covering, or the opponents can still be set,
  // when a trick taken from them (−10 × their bid for them) outweighs a bag.
  if (team !== null && team.made && !team.partnerNilAlive && !team.contestOpponents) {
    return avoidTricksChoose(state, seat, legal, trumpSuit, ranking);
  }

  const myTrumpCount = trumpSuit
    ? (state.hands[seat] ?? []).filter(isTrump).length
    : 0;
  const trumpsElsewhere = Math.max(0, mem.trumpRemaining - myTrumpCount);

  const plays = activeTrickPlays(state);

  // An opponent's nil is alive: setting it is worth more than any one trick
  // of ours (canonical-rules pass 2026-12-07; without this a blind nil made
  // three times in four, and 400 matches against the old play went 57% ± 5%
  // to the side that does this: lab/bot-experiments.md). Lead low so the nil bidder may have to win; when
  // they already hold the trick, stay under them; when they are still to
  // play, go low and leave them the trick to dodge.
  // The same goes for a misère declarer who has not yet taken a trick.
  const misereAlive = misereBy !== null && (mem.tricksWon[misereBy] ?? 0) === 0;
  const nilSeat = misereAlive ? misereBy : team?.partnerNilAlive ? null : (team?.opponentNilAlive ?? null);
  if (nilSeat !== null && state.phase.kind === 'playing') {
    const byLow = (cards: readonly Card[]): Card => [...cards].sort((a, b) => rv(a) - rv(b))[0]!;
    if (plays.length === 0) {
      // A low card in a suit the nil bidder still holds; never a trump if it can be helped.
      const side = legal.filter((c) => !isTrump(c) && !(isStandardSuit(c.suit) && mem.voids[nilSeat]?.[c.suit]));
      const pool = side.length > 0 ? side : legal.filter((c) => !isTrump(c));
      return byLow(pool.length > 0 ? pool : legal);
    }
    const trick = state.phase.trick;
    const nilPlayed = plays.some((p) => p.seat === nilSeat);
    const holder = determineWinner([...plays], trick.leadSuit, trumpSuit, ranking);
    if (nilPlayed && holder === nilSeat) {
      // They hold it: duck under with the biggest card that still loses.
      const under = legal.filter((c) => !wouldWin(c, trick, trumpSuit, ranking));
      if (under.length > 0) return [...under].sort((a, b) => rv(b) - rv(a))[0]!;
    } else if (!nilPlayed) {
      // They play after us: our lowest, off trump when we can.
      const offTrump = legal.filter((c) => !isTrump(c));
      return byLow(offTrump.length > 0 ? offTrump : legal);
    }
  }

  // Alone (Euchre): no partner to lead to. Draw the trumps from the top, then cash the side cards from the top.
  if (plays.length === 0 && partnered && state.seatsInPlay?.[partner] === false && state.maker === seat) {
    const trumps = legal.filter(isTrump);
    const pool = trumps.length > 0 && trumpsElsewhere > 0 ? trumps : legal.filter((c) => !isTrump(c));
    return [...(pool.length > 0 ? pool : legal)].sort((a, b) => rv(b) - rv(a))[0]!;
  }

  if (plays.length === 0) {
    const nonTrump = legal.filter((c) => !isTrump(c));
    if (nonTrump.length === 0) return [...legal].sort((a, b) => rv(a) - rv(b))[0]!;

    const liveScore: Partial<Record<Suit, number>> = {};
    for (const suit of STANDARD_SUITS) {
      if (suit === trumpSuit) continue;
      liveScore[suit] = voidCount(mem, suit, seat);
    }
    const suits = [...new Set(nonTrump.map((c) => c.suit))].sort(
      (a, b) => (liveScore[a] ?? 0) - (liveScore[b] ?? 0),
    );
    const targetSuit = suits[0]!;
    const candidates = nonTrump.filter((c) => c.suit === targetSuit);
    // Covering partner's nil: lead high, so partner can duck under.
    if (team?.partnerNilAlive || trumpsElsewhere === 0) {
      return [...candidates].sort((a, b) => rv(b) - rv(a))[0]!;
    }
    return [...candidates].sort((a, b) => rv(a) - rv(b))[0]!;
  }

  if (state.phase.kind !== 'playing') return legal[0]!;
  const trick = state.phase.trick;

  // Partnership awareness (Bridge and Spades): if your partner already holds
  // the trick, don't overtake or ruff it — trust the win and play your lowest
  // discard, preserving trumps. This is correct third/fourth-hand play and
  // removes the single worst rule-based blunder (throwing a trump on partner's
  // own winning trump). Gated on `partnered` — true for any def that declares
  // `partnerships`, which today is Bridge and Spades — so the solitaire trick
  // games (Whist, Diminishing Whist, Oh Hell, Wizard) are unchanged.
  if (partnered && plays.some((p) => p.seat === partner)) {
    const winnerSeat = determineWinner([...plays], trick.leadSuit, trumpSuit, ranking);
    if (winnerSeat === partner) {
      // Partner is on a nil and would win this trick: take it off them if we
      // can (the cheapest way), else nothing we do matters here.
      if (team?.partnerNilAlive) {
        const rescue = legal.filter((c) => wouldWin(c, trick, trumpSuit, ranking));
        if (rescue.length > 0) return [...rescue].sort((a, b) => rv(a) - rv(b))[0]!;
      }
      return lowestDiscard(legal, trumpSuit, ranking);
    }
  }

  const winners = legal.filter((c) => wouldWin(c, trick, trumpSuit, ranking));
  // Partner is on a nil and still to play: win as high as we can, so whatever
  // they hold ducks under it.
  if (team?.partnerNilAlive && winners.length > 0 && !plays.some((p) => p.seat === partner)) {
    return [...winners].sort((a, b) => rv(b) - rv(a))[0]!;
  }
  if (winners.length > 0) {
    const remainingAfter = 4 - plays.length - 1;
    if (remainingAfter > 0 && trumpsElsewhere > 0) {
      const trumpWinners = winners.filter(isTrump);
      if (trumpWinners.length > 0) return [...trumpWinners].sort((a, b) => rv(a) - rv(b))[0]!;
      return [...winners].sort((a, b) => rv(a) - rv(b))[0]!;
    }
    return [...winners].sort((a, b) => rv(a) - rv(b))[0]!;
  }
  return lowestDiscard(legal, trumpSuit, ranking);
}

/** Lowest card to throw under a trick we're not contesting — pitch off-suit before trump. */
function lowestDiscard(legal: readonly Card[], trumpSuit: Suit | null, ranking: CardRanking): Card {
  const nonTrump = legal.filter((c) => trumpSuit === null || ranking.effectiveSuit(c, trumpSuit) !== trumpSuit);
  const pool = nonTrump.length > 0 ? nonTrump : legal;
  return [...pool].sort((a, b) => ranking.rankValue(a, trumpSuit) - ranking.rankValue(b, trumpSuit))[0]!;
}

/**
 * Bid-zero play: take as few tricks as possible. Lead low; when following, duck
 * with the HIGHEST card that still loses (safely shedding a dangerous high
 * card); if every legal card would win, take the trick with the lowest winner
 * to keep higher cards for later ducks.
 */
function avoidTricksChoose(
  state: HandState,
  seat: SeatIndex,
  legal: readonly Card[],
  trumpSuit: Suit | null,
  ranking: CardRanking = STANDARD_RANKING,
): Card {
  if (legal.length === 1) return legal[0]!;
  const rv = (c: Card): number => ranking.rankValue(c, trumpSuit);
  const plays = activeTrickPlays(state);
  if (plays.length === 0 || state.phase.kind !== 'playing') {
    // Leading (or non-playing fallback): lead the lowest card — least likely to win.
    return [...legal].sort((a, b) => rv(a) - rv(b))[0]!;
  }
  const trick = state.phase.trick;
  const losers = legal.filter((c) => !wouldWin(c, trick, trumpSuit, ranking));
  if (losers.length > 0) {
    return [...losers].sort((a, b) => rv(b) - rv(a))[0]!;
  }
  return [...legal].sort((a, b) => rv(a) - rv(b))[0]!;
}

// ─── Style 3: Hearts (point avoidance) ──────────────────────────────────────

const heartsPointsOf = (card: Card): number => {
  if (card.suit === 'hearts') return 1;
  if (card.suit === 'spades' && card.rank === 12) return 13;
  return 0;
};

/** What each card costs its taker in a point-avoidance game: the def's own table, or Hearts' queen and hearts. */
export function avoidancePenalty(def: GameDef, state: HandState): (card: Card) => number {
  const hint = def.botHints.cardPenalty;
  return hint ? (c) => hint(c, state) : heartsPointsOf;
}

export function pointAvoidanceChoose(
  state: HandState,
  seat: SeatIndex,
  legal: readonly Card[],
): Card {
  if (legal.length === 1) return legal[0]!;
  if (state.phase.kind !== 'playing') return legal[0]!;
  const trick = state.phase.trick;
  const plays = trick.plays;

  if (plays.length === 0) {
    const nonHearts = legal.filter((c) => c.suit !== 'hearts');
    const pool = nonHearts.length > 0 ? nonHearts : legal;
    const safe = pool.filter((c) => !(c.suit === 'spades' && c.rank === 12));
    const final = safe.length > 0 ? safe : pool;
    return [...final].sort((a, b) => a.rank - b.rank)[0]!;
  }

  const trickDanger = plays.reduce((s, p) => s + heartsPointsOf(p.card), 0);
  const winners = legal.filter((c) => wouldWin(c, trick, null));
  const losers = legal.filter((c) => !wouldWin(c, trick, null));

  const queen = legal.find((c) => c.suit === 'spades' && c.rank === 12);
  if (queen) {
    if (trick.leadSuit === 'spades' && !wouldWin(queen, trick, null)) return queen;
    if (trick.leadSuit !== 'spades' && losers.some((c) => c.id === queen.id)) return queen;
  }

  const isLast = plays.length === 3;
  if (trickDanger > 0) {
    if (losers.length > 0) {
      const sorted = [...losers].sort((a, b) => {
        const pa = heartsPointsOf(a);
        const pb = heartsPointsOf(b);
        if (pa !== pb) return pa - pb;
        return b.rank - a.rank;
      });
      return sorted[0]!;
    }
    return [...winners].sort((a, b) => a.rank - b.rank)[0]!;
  }
  if (isLast && winners.length > 0) {
    return [...winners].sort((a, b) => a.rank - b.rank)[0]!;
  }
  if (losers.length > 0) {
    return [...losers].sort((a, b) => b.rank - a.rank)[0]!;
  }
  return [...winners].sort((a, b) => a.rank - b.rank)[0]!;
}

// ─── Dispatcher ─────────────────────────────────────────────────────────────

/** Tactician options; `makeTactician` builds a variant, `tacticianBot` is the default. */
export interface TacticianOptions {
  /** Partnership bidding and play (ROADMAP 5) in games that declare `partnerships`. */
  readonly partnerAware: boolean;
}
const DEFAULT_OPTIONS: TacticianOptions = { partnerAware: true };

function tacticianChooseCard(ctx: BotContext, opts: TacticianOptions = DEFAULT_OPTIONS): Card {
  const card = heuristicCard(ctx, opts);
  // A misère is worked out, not guessed, by its defenders and its declarer (bots/misereDefence.ts); the rule's card stands among equals.
  return misereCard(ctx, card) ?? card;
}

/** The rule-based card alone: what the play-outs use. */
function heuristicCard(ctx: BotContext, opts: TacticianOptions = DEFAULT_OPTIONS): Card {
  const { state, def, seat } = ctx;
  const legal = def.legalMoves(state, seat);
  if (legal.length === 0) throw new Error('tactician: no legal moves');
  if (legal.length === 1) return legal[0]!;
  // A co-operative game is played to its orders, by its kit.
  if (def.coop) return ordersPlay(ctx, legal);
  // Sealed bids read from open play (Under the Rose): its kit's search.
  if (def.challenge) return sealedPlay(ctx, legal, 1);
  const mem = computeTableMemory(state, rankingOf(def, state));
  switch (def.botHints.tacticianStyle) {
    case 'suitPointsSecond':
      // One trick of lookahead scored by the end-of-hand standings (bots/ssLookahead.ts).
      return ssLookaheadCard(def, state, seat, ctx.rng);
    case 'trickMaximize':
      return trickMaximizeChoose(state, seat, legal, mem, def.partnerships != null, opts.partnerAware, rankingOf(def, state));
    case 'pointAvoidance': {
      // Where the moon pays, it comes first: stop a seat that is shooting, or finish our own (bots/moon.ts).
      const hint = def.botHints.cardPenalty;
      const moonPays = def.botHints.takeAllPays?.(state) === true;
      const moon = moonPays ? moonCard(state, seat, legal, hint ? (c) => hint(c, state) : heartsPointsOf) : null;
      if (moon) return moon;
      let pool = legal;
      // A prize card (Hearts' jack of diamonds house rule) is taken, cashed and kept (bots/prize.ts).
      const bonus = def.botHints.cardBonus;
      if (bonus) {
        const prize = prizePlay(state, seat, pool, (c) => bonus(c, state), avoidancePenalty(def, state));
        if (prize.card) return prize.card;
        pool = prize.allowed;
      }
      // A game with its own penalty table (Black Maria) plays by it.
      return hint ? penaltyAvoidanceCard(ctx, pool) : pointAvoidanceChoose(state, seat, pool);
    }
    case 'pitch':
      return pitchCard(ctx, legal);
    case 'pinochle':
      return pinochleCard(ctx, legal);
    case 'rook':
      return rookCard(ctx, legal);
    case 'skat':
      return skatCard(ctx, legal);
    case 'exactBid':
      return exactBidChoose(def, state, seat, legal, () =>
        trickMaximizeChoose(state, seat, legal, mem, def.partnerships != null, opts.partnerAware, rankingOf(def, state)),
      );
  }
}

// ─── Bid heuristic ──────────────────────────────────────────────────────────

// Bid heuristic weights, per-game.
//
// The Stage 1 artifact ships two distinct tables (ohHellBidHeuristic and
// wizardBidHeuristic). Wizard's "likely tricks" weights
// are systematically ~0.05 lower than Oh Hell's — Wizard's 60-card deck and
// 7-card hands mean any individual non-special card is less reliable. The
// port used to share the Oh Hell table for both games, which biased Wizard
// bids upward by ~0.1 per hand on average and produced more over-bids than
// the artifact. Detected on a wizard vs Oh Hell split present in its source.
const BID_TABLE_OHHELL = {
  wizard: 0, // n/a
  jester: 0, // n/a
  perCard: 0,
  trumpA: 1.0, trumpK: 0.85, trumpQ: 0.65, trumpJ: 0.45, trumpT: 0.25, trumpOther: 0.10,
  offA: 0.75, offK: 0.40, offQ: 0.15,
} as const;
// `perCard`: a trick for every five or six cards held, on top of the named cards. The table alone bid 2.3
// tricks on thirteen to fifteen cards and took 4.1 (bench, 200 matches): in a long hand the small cards
// win tricks too. Swept by whole matches against three Novices, with the duck-once-made play: 0 won
// 49.9 %, 0.10 74.5 %, 0.14 79.0 %, 0.18 83.1 %, 0.22 81.1 % (± 4.9 of 400; even = 25 %). The standard
// pack's games lose by it (Oh Hell 71 % at 0, 58 % at 0.10), so their table has none.
const BID_TABLE_WIZARD = {
  wizard: 0.95,
  jester: 0.0,
  perCard: 0.18,
  trumpA: 0.95, trumpK: 0.80, trumpQ: 0.60, trumpJ: 0.40, trumpT: 0.20, trumpOther: 0.08,
  offA: 0.70, offK: 0.35, offQ: 0.12,
} as const;

interface BidTable {
  readonly wizard: number;
  readonly jester: number;
  readonly perCard: number;
  readonly trumpA: number;
  readonly trumpK: number;
  readonly trumpQ: number;
  readonly trumpJ: number;
  readonly trumpT: number;
  readonly trumpOther: number;
  readonly offA: number;
  readonly offK: number;
  readonly offQ: number;
}

/**
 * The Wizard weights are for a deck with special cards (wizards / jesters);
 * every standard-deck bidding game uses the Oh Hell weights. Keyed on the
 * deck, not the game id, so a future special-deck game gets the right table
 * and the bots never branch on game identity (C3, K13).
 */
function pickBidTable(def: GameDef): BidTable {
  return (def.deck.specials?.length ?? 0) > 0 ? BID_TABLE_WIZARD : BID_TABLE_OHHELL;
}

export function tacticianBid(ctx: BotContext, opts: TacticianOptions = DEFAULT_OPTIONS): number {
  const { state, def, seat } = ctx;
  if (def.challenge) return sealedBid(ctx, 1);
  const hand = state.hands[seat] ?? [];
  const trumpSuit = state.trump.suit;
  const t = pickBidTable(def);
  let expected = t.perCard * hand.length;
  for (const c of hand) {
    if (c.suit === 'wizard') {
      expected += t.wizard;
    } else if (c.suit === 'jester') {
      expected += t.jester;
    } else if (c.suit === trumpSuit) {
      if (c.rank === 14) expected += t.trumpA;
      else if (c.rank === 13) expected += t.trumpK;
      else if (c.rank === 12) expected += t.trumpQ;
      else if (c.rank === 11) expected += t.trumpJ;
      else if (c.rank === 10) expected += t.trumpT;
      else expected += t.trumpOther;
    } else {
      if (c.rank === 14) expected += t.offA;
      else if (c.rank === 13) expected += t.offK;
      else if (c.rank === 12) expected += t.offQ;
    }
  }
  const handSize = (state.hands[seat] ?? []).length;
  const maxBid = def.bidding?.maxBid(handSize) ?? handSize;
  if (def.partnerships && opts.partnerAware && state.phase.kind === 'bidding') {
    return partnershipBid(state, seat, hand, trumpSuit, expected, maxBid);
  }
  let bid = Math.round(expected);
  bid = Math.max(0, Math.min(maxBid, bid));
  if (state.phase.kind === 'bidding' && state.phase.hookForbidden === bid) {
    // Hook-rule fallback direction matches the Stage 1 artifact's pickBid:
    // bias UP unless we're already at the max. Tactician's play
    // policy is trickMax, which tends to OVER-shoot the natural bid; biasing
    // the hook shift upward keeps the bid in step with the play. The earlier
    // (downward) bias was a small but consistent OhHell-only deficit
    // surfaced by the strict empirical-ladder bench.
    bid = bid < maxBid ? bid + 1 : bid - 1;
  }
  return bid;
}

/**
 * A team-aware bid for a fixed-partnership game with per-seat bids (Spades).
 * `expected` is the raw own-tricks estimate. Partner's bid is on the table
 * when they bid before us (half the time), null otherwise.
 */
function partnershipBid(
  state: HandState,
  seat: SeatIndex,
  hand: readonly Card[],
  trumpSuit: Suit | null,
  expected: number,
  maxBid: number,
): number {
  const partnerBid = state.bids[partnerOf(seat)] ?? null;
  const trumps = hand.filter((c) => c.suit === trumpSuit);
  const highestTrump = trumps.reduce((m, c) => Math.max(m, c.rank), 0);
  // Nil: nothing likely to win, few and low trumps, and partner is not on a
  // nil already (two nils leave the team no contract and no cover).
  if (expected <= NIL_MAX_EXPECTED && trumps.length <= NIL_MAX_TRUMPS && highestTrump <= NIL_MAX_TRUMP_RANK && partnerBid !== 0) {
    return 0;
  }
  // Under-bid a little: an over-bid costs 20 × the bid, an under-bid one bag.
  // Covering a partner's nil wins the tricks they would have taken: one more.
  let bid = partnerBid === 0 ? Math.round(expected) + 1 : Math.floor(expected + BID_ROUND_UP_AT);
  bid = Math.max(1, Math.min(maxBid, bid));
  // Never bid past what the pair can take.
  if (partnerBid !== null && partnerBid > 0) bid = Math.max(1, Math.min(bid, maxBid - partnerBid));
  return bid;
}
const NIL_MAX_EXPECTED = 0.6;
const NIL_MAX_TRUMPS = 3;
const NIL_MAX_TRUMP_RANK = 9;
const BID_ROUND_UP_AT = 0.3;

// ─── Pass heuristic (Hearts) ────────────────────────────────────────────────

export function tacticianPass(ctx: BotContext): readonly Card[] {
  const picks = plainPass(ctx);
  // A prize card and the cards that catch it stay out of the pass (bots/prize.ts).
  const bonus = ctx.def.botHints.cardBonus;
  if (!bonus || ctx.state.phase.kind !== 'passing' || ctx.state.phase.pass.direction === 'discard') return picks;
  const hand = ctx.state.hands[ctx.seat] ?? [];
  const keepers = prizeKeepers(ctx.state, hand, (c) => bonus(c, ctx.state));
  return keepers.length > 0 ? prizePass(picks, hand, keepers) : picks;
}

function plainPass(ctx: BotContext): readonly Card[] {
  const { state, def, seat } = ctx;
  // Ninety-Nine's bid-by-discard: the discard is the bid.
  if (state.phase.kind === 'passing' && state.phase.pass.direction === 'discard') return heuristicDiscard(ctx).cards;
  if (def.botHints.cardPenalty) return penaltyAvoidancePass(ctx);
  // Pinochle's exchange between the bidder and partner.
  if (def.botHints.auctionStyle === 'pinochle') return pinochlePass(ctx);
  const passSize = def.passing?.passSize ?? 3;
  const hand = [...(state.hands[seat] ?? [])];
  const picks: Card[] = [];

  const take = (card: Card) => {
    picks.push(card);
    const idx = hand.findIndex((c) => c.id === card.id);
    if (idx >= 0) hand.splice(idx, 1);
  };

  // Order matches the Stage 1 artifact's heartsPassChoose:
  // A♠, K♠ auto-pass; then Q♠ (conditional on <3 lower spades); then A♥;
  // then fill from shortest suit. Putting A♥ before Q♠ — the previous order
  // here — meant the bot held Q♠ in hands where the Stage 1 artifact would dump it, and
  // empirically lost ~3-5pp of Tactician strength in Hearts.
  const aceOfSpades = hand.find((c) => c.suit === 'spades' && c.rank === 14);
  if (aceOfSpades) take(aceOfSpades);
  const kingOfSpades = hand.find((c) => c.suit === 'spades' && c.rank === 13);
  if (picks.length < passSize && kingOfSpades) take(kingOfSpades);

  const queenOfSpades = hand.find((c) => c.suit === 'spades' && c.rank === 12);
  if (picks.length < passSize && queenOfSpades) {
    const lowerSpades = hand.filter((c) => c.suit === 'spades' && c.rank < 12).length;
    if (lowerSpades < 3) take(queenOfSpades);
  }

  if (picks.length < passSize) {
    const aceOfHearts = hand.find((c) => c.suit === 'hearts' && c.rank === 14);
    if (aceOfHearts) take(aceOfHearts);
  }

  while (picks.length < passSize && hand.length > 0) {
    const bySuit = new Map<Suit, Card[]>();
    for (const c of hand) {
      if (!bySuit.has(c.suit)) bySuit.set(c.suit, []);
      bySuit.get(c.suit)!.push(c);
    }
    const sortedSuits = [...bySuit.entries()].sort((a, b) => a[1].length - b[1].length);
    const target = sortedSuits[0]?.[1] ?? [];
    const highest = [...target].sort((a, b) => b.rank - a.rank)[0];
    if (!highest) break;
    take(highest);
  }

  if (picks.length < passSize) {
    return randomPass(ctx);
  }
  return picks;
}

/** Shared Bridge auction policy, reused by specialist/forecaster/strategist. */
/** The auction bidder for the def: Bridge's, or Five Hundred's (`botHints.auctionStyle`). */
export const tacticianCall = (ctx: BotContext): Call => {
  const style = ctx.def.botHints.auctionStyle;
  return style === 'fiveHundred' ? fiveHundredCall(ctx) : style === 'pitch' ? pitchCall(ctx) : style === 'bidWhist' ? bidWhistCall(ctx) : style === 'pinochle' ? pinochleCall(ctx) : style === 'rook' ? rookCall(ctx) : style === 'skat' ? skatCall(ctx) : bridgeCall(ctx);
};

// ─── Euchre: trump selection ────────────────────────────────────────────────
//
// A hand's strength in a candidate trump: its trumps (bowers included) plus
// half a point per off-suit ace. Who may order the turned card up, and on
// what, depends on where it goes (2026-12-04, measured below):
//   - The dealer counts the turned card as theirs (+1) and picks it up at 3:
//     two trumps and an off-ace in hand, or three trumps, become a real hand.
//   - The dealer's partner gets no credit for the card: ordering it into
//     partner's hand on two trumps (the old +1 for "our side") made partner the
//     maker on 53% of hands, five times a real table's rate.
//   - An opponent of the dealer hands the dealer a trump by ordering up, so
//     needs 3.5 (three trumps and an ace).
// Round two names the strongest other suit at 2.5, as before; a stuck dealer
// names the strongest suit. The discard is the lowest off-suit card (a lone
// off-suit ace is kept; a hand of trumps sheds its lowest).
//
// Measured over 3,200 duplicate-paired hands against the old thresholds
// (all 2.5, +1 for the dealer's side): +0.128 ± 0.017 points per hand. The
// call pattern moved toward a real table's (worldofcardgames.com, 129,164
// hands): round two is reached on 41% of hands instead of 1%.

const NAME_STRENGTH = 2.5;
const DEALER_PICK_UP_STRENGTH = 3;
const PARTNER_ORDER_UP_STRENGTH = 3;
const OPPONENT_ORDER_UP_STRENGTH = 3.5;

function trumpStrength(hand: readonly Card[], suit: StandardSuit): number {
  const trumps = trumpCountIf(hand, suit);
  const offAces = hand.filter((c) => c.rank === 14 && BOWER_RANKING.effectiveSuit(c, suit) !== suit).length;
  return trumps + 0.5 * offAces;
}

export function tacticianTrumpCall(ctx: BotContext): TrumpCall {
  const { state, seat } = ctx;
  const legal = legalTrumpCalls(state, seat);
  const first = legal[0];
  if (!first) throw new Error('tacticianTrumpCall: not this seat\'s call');
  if (state.phase.kind !== 'trumpSelection') return first;
  // Bid Whist: the suit or the direction, then the kitty, all in its kit.
  if (ctx.def.botHints.auctionStyle === 'bidWhist') return bidWhistTrumpCall(ctx);
  if (ctx.def.botHints.auctionStyle === 'pinochle') return pinochleTrumpCall(ctx);
  if (ctx.def.botHints.auctionStyle === 'rook') return rookTrumpCall(ctx);
  if (ctx.def.botHints.auctionStyle === 'skat') return skatTrumpCall(ctx);
  const hand = state.hands[seat] ?? [];
  const turned = state.trump.flippedCard;
  // Five Hundred's kitty exchange: three discards in a row.
  if (state.phase.discards !== undefined) return fiveHundredDiscard(state, seat);
  if (state.phase.awaitingDiscard) {
    const trump = state.trump.suit;
    const off = hand.filter((c) => trump === null || BOWER_RANKING.effectiveSuit(c, trump) !== trump);
    const pool = off.filter((c) => c.rank !== 14);
    const from = pool.length > 0 ? pool : off.length > 0 ? off : hand;
    const lowest = [...from].sort((a, b) => BOWER_RANKING.rankValue(a, trump) - BOWER_RANKING.rankValue(b, trump))[0]!;
    return { kind: 'discard', card: lowest };
  }
  // Knockout Whist: name the longest suit, ties to the higher cards.
  if (state.phase.namer !== undefined) {
    const strength = (suit: string) => hand.filter((c) => c.suit === suit).reduce((a, c) => a + 100 + c.rank, 0);
    const named = legal.filter((c): c is Extract<TrumpCall, { kind: 'name' }> => c.kind === 'name');
    return [...named].sort((a, b) => strength(b.suit) - strength(a.suit))[0] ?? first;
  }
  const pass: TrumpCall = { kind: 'pass' };
  if (state.phase.round === 1) {
    if (!turned || !isStandardSuit(turned.suit)) return pass;
    const suit = turned.suit;
    const own = trumpStrength(hand, suit);
    const orders =
      seat === state.dealer
        ? own + 1 >= DEALER_PICK_UP_STRENGTH
        : partnerOf(seat) === state.dealer
          ? own >= PARTNER_ORDER_UP_STRENGTH
          : own >= OPPONENT_ORDER_UP_STRENGTH;
    if (!orders || !legal.some((c) => c.kind === 'orderUp')) return pass;
    // Alone on the hand as it will be played: the dealer's with the turned card in it.
    const held = seat === state.dealer ? [...hand, turned] : hand;
    return goesAlone(state, held, suit) ? { kind: 'orderUp', alone: true } : { kind: 'orderUp' };
  }
  const names = legal.filter((c): c is Extract<TrumpCall, { kind: 'name' }> => c.kind === 'name' && !c.alone);
  const best = [...names].sort((a, b) => trumpStrength(hand, b.suit) - trumpStrength(hand, a.suit))[0];
  if (!best) return pass;
  const mustName = !legal.some((c) => c.kind === 'pass');
  if (!mustName && trumpStrength(hand, best.suit) < NAME_STRENGTH) return pass;
  return goesAlone(state, hand, best.suit) ? { ...best, alone: true } : best;
}

/**
 * Go alone (Euchre)? With the right bower and the strength of three trumps and a side ace: a march alone
 * is worth four where one with partner is worth two. Swept by whole matches, a pair that goes alone
 * against the same pair that never does (4,000 each, even = 50 %): 5 → 50.3 % ± 1.5 (alone in 0.4 % of
 * hands), 4.5 → 52.4 %, 4 → 55.4 %, 3.5 → 59.5 % (alone in 10 % of hands, marching 44 %, euchred 4 %),
 * 3 → 58.6 % (lab/bot-experiments.md, 2026-12-17).
 */
const LONE_STRENGTH = 3.5;
function goesAlone(state: HandState, hand: readonly Card[], suit: StandardSuit): boolean {
  if (state.phase.kind !== 'trumpSelection' || !state.phase.loners) return false;
  const right = hand.some((c) => c.rank === 11 && c.suit === suit);
  return right && trumpStrength(hand, suit) >= LONE_STRENGTH;
}

/**
 * The Tactician's card as a rollout policy for the Forecaster: the same card
 * everywhere except Sloppy Seconds, where the cheap per-card heuristic stands
 * in for the lookahead (a search inside every rollout step would cost seconds
 * a decision).
 */
export function tacticianPlayoutCard(ctx: BotContext): Card {
  if (ctx.def.botHints.tacticianStyle === 'suitPointsSecond') return ssHeuristicCard(ctx.def, ctx.state, ctx.seat);
  return heuristicCard(ctx);
}

/**
 * A card the Tactician plays by a rule the search bots' play-outs cannot
 * judge, or null. The play-outs seat a Tactician in every chair, and a
 * Tactician goes for the moon only once half the points are its own; a
 * person at the table may have been going for it from the deal. So the card
 * that stops a seat alone on the points stands, whatever the play-outs say.
 */
export function tacticianStandingCard(ctx: BotContext): Card | null {
  const { state, def, seat } = ctx;
  if (def.botHints.tacticianStyle !== 'pointAvoidance' || !def.botHints.takeAllPays?.(state)) return null;
  const hint = def.botHints.cardPenalty;
  return moonDefenceCard(state, seat, def.legalMoves(state, seat), hint ? (c) => hint(c, state) : heartsPointsOf);
}

/** A Tactician with `opts` (the bench compares partner-aware against not). */
export function makeTactician(opts: TacticianOptions): BotStrategy {
  return {
    id: 'tactician',
    name: 'Tactician',
    chooseCard: (ctx) => tacticianChooseCard(ctx, opts),
    chooseBid: (ctx) => tacticianBid(ctx, opts),
    choosePass: tacticianPass,
    chooseDiscard: heuristicDiscard,
    chooseCall: tacticianCall,
    chooseTrumpCall: tacticianTrumpCall,
    chooseClaim: (ctx) => ordersTake(ctx),
    chooseSignal: ordersPostcard,
    chooseChallenge: (ctx) => sealedChallenge(ctx, 1),
    prepare: prepareBotKits,
  };
}

export const tacticianBot: BotStrategy = makeTactician(DEFAULT_OPTIONS);
