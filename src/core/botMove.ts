// Bot-move safety net for the real match drivers.
//
// A bot policy produces a candidate Move. Nothing in the engine forces that
// move to be legal — `applyMove` throws `InvalidMoveError` on an illegal one.
// The two REAL drivers (the local `useMatch` hook and the wire `LocalClient`)
// used to react to that throw by doing nothing: `useMatch` caught it and left
// the state unchanged, `LocalClient` sent it and ignored the server's `error`.
// Either way the seat never advances and the whole match wedges — silently.
//
// This module is that missing safety net: re-validate a bot's candidate and, if
// it doesn't apply, substitute a GUARANTEED-legal fallback so play continues.
//
// Why re-validating against a reconstructed PlayerView (LocalClient's case) is
// exact: a seat's OWN move is never legal-or-not because of an opponent's hidden
// cards — legality reads only that seat's hand, the current trick, and public
// state, all of which the reconstruction preserves verbatim for the acting seat.
// So `applyMove` here can only reject a genuinely illegal move; it never
// false-positives on the projection's placeholder opponent hands.
//
// No shipped bot currently emits an illegal move (every bid path is hook-safe,
// every card path filters to `def.legalMoves`), so in practice this never fires.
// It exists so a future or third-party bot with a bug degrades to legal play
// instead of freezing the table.

import type { BiddingAgreements, Call, Card, GameDef, HandState, Move, Premium, PRNG, SeatIndex, TrumpCall } from './types.js';
import { auctionPairs, challengeOpen, faceDownBack, fallbackBid, mapSeats, maySignal, teamOf } from './types.js';
import { applyMove } from './engine.js';
import { protocolLegalCalls } from '../modules/auction.js';
import { fallbackTrumpCall } from '../modules/trumpSelection.js';

// ─── One bot decision, for every driver (C4) ────────────────────────────────

/** What a driver hands a bot: the state, the game, the seat to act for, its PRNG. */
export interface MoveContext {
  readonly state: HandState;
  readonly def: GameDef;
  readonly seat: SeatIndex;
  readonly rng: PRNG;
  /** Auction games: the partnerships' bidding systems (public). Absent: the default system. */
  readonly agreements?: BiddingAgreements;
  /** No wall-clock search budget: the move depends only on state and rng (BotContext.deterministic). */
  readonly deterministic?: boolean;
}

/**
 * The decisions a bot can make — structurally a `BotStrategy`
 * (src/bots/types.ts), restated here so core never imports the bots.
 */
export interface MoveChooser {
  readonly id: string;
  readonly chooseCard: (ctx: MoveContext) => Card;
  readonly chooseBid?: (ctx: MoveContext) => number;
  readonly choosePass?: (ctx: MoveContext) => readonly Card[];
  readonly chooseDiscard?: (ctx: MoveContext) => { readonly cards: readonly Card[]; readonly premium: Premium | null };
  readonly chooseCall?: (ctx: MoveContext) => Call;
  readonly chooseTrumpCall?: (ctx: MoveContext) => TrumpCall;
  readonly chooseClaim?: (ctx: MoveContext) => { readonly task: number; readonly value?: number };
  readonly chooseSignal?: (ctx: MoveContext) => Card | null;
  readonly chooseChallenge?: (ctx: MoveContext) => { readonly target: SeatIndex; readonly bid: number } | null;
}

/**
 * The hand as `seat` may know it where bids are sealed: every other seat's
 * bid still under seal is blanked, on the hand and in the bidding phase's own
 * copy. Drivers that hold the whole hand (the local table, the Lab, the text
 * seat) hand a bot this, so no bot can read a sealed bid even by mistake; a
 * state rebuilt from a wire view is blank there already. The same hand back
 * when no bid is sealed. A hand with face-down cards (`HandState.faceDown`)
 * is masked the same way: every other seat's is a card back.
 */
export function sealedFor(state: HandState, seat: SeatIndex): HandState {
  const hidden = state.hiddenBids;
  const down = state.faceDown;
  if (!hidden && !down) return state;
  const mask = (bids: HandState['bids']): HandState['bids'] => mapSeats(bids, (b, s) => (s !== seat && hidden?.[s] ? null : b));
  return {
    ...state,
    ...(hidden ? { bids: mask(state.bids) } : {}),
    ...(hidden && state.phase.kind === 'bidding' ? { phase: { ...state.phase, bids: mask(state.phase.bids) } } : {}),
    // Another seat's face-down card is a card back, in its hand and by name.
    ...(down
      ? {
          hands: mapSeats(state.hands, (h, s) => (s === seat || down[s] === null ? h : h.map((c) => (c.id === down[s] ? faceDownBack(s) : c)))),
          faceDown: mapSeats(down, (id, s) => (s === seat || id === null ? id : faceDownBack(s).id)),
        }
      : {}),
  };
}

/**
 * A legal claim in a co-operative briefing: the first the def lists for the
 * seat. Null when it may take nothing.
 */
export function fallbackClaim(def: GameDef, state: HandState, seat: SeatIndex): { readonly task: number; readonly value?: number } | null {
  return def.coop?.claims(state, seat)[0] ?? null;
}

/**
 * Bridge: a uniform LEGAL auction call — a uniform pick from the auction
 * module's `legalCalls` (pass, double, redouble, then the 35 bids low → high;
 * that order is what the fixed-seed trajectories pin), re-checked against the
 * def's own auction protocol, which is what `applyMove` validates with. Pass
 * is always legal, so the set is never empty. The call a bot without
 * `chooseCall` makes, and the Random bot's policy (`randomCall`).
 */
export function randomLegalCall({ state, def, seat, rng }: MoveContext): Call {
  if (state.phase.kind !== 'auction') throw new Error('randomCall: not in auction phase');
  const auction = def.auction;
  if (!auction) throw new Error('randomCall: game has no auction');
  const phase = state.phase;
  const pairs = auctionPairs(def);
  const side = teamOf(pairs, seat);
  const legal = protocolLegalCalls(auction, phase, side, pairs, state.houseRules);
  if (legal.length === 0) return { kind: 'pass' };
  if (def.botHints.randomBidsLow) {
    const lowest = Math.min(...legal.map((c) => (c.kind === 'bid' ? c.level : Infinity)));
    const modest = legal.filter((c) => c.kind !== 'bid' || c.level === lowest);
    return modest[rng.nextInt(modest.length)]!;
  }
  return legal[rng.nextInt(legal.length)]!;
}

/**
 * The move `bot` makes for `ctx.seat` in whatever phase `ctx.state` is in, or
 * null in `scoring`. The one driver every caller shares — the local UI loop
 * (in-thread and in the bot worker), `LocalClient`, the tournament runner,
 * the bench and the test fixtures — so a bot that leaves a decision out gets
 * the same default everywhere:
 *   - no `chooseBid`: the hook-aware fallback (0, or 1 when the hook forbids 0);
 *   - no `chooseCall`: a random legal call;
 *   - no `chooseTrumpCall`: pass, or the forced default (`fallbackTrumpCall`);
 *   - no `choosePass`: the first `passSize` cards of the hand;
 *   - no `chooseDiscard` (bid-by-discard): `choosePass`, without a premium;
 *   - no `chooseClaim` (co-operative briefing): the first open task;
 *   - no `chooseSignal`: the signal is held, and never sent;
 *   - no `chooseChallenge` (sealed bids): no bid is ever called.
 * The bot's own choice is NOT validated here: drivers pass it through
 * `legalizeBotMove` / `applyBotMoveWithFallback`. May throw (the bot's code).
 */
export function chooseMoveForPhase(bot: MoveChooser, given: MoveContext): Move | null {
  // Sealed bids stay sealed from the bots, whoever drives them.
  const ctx: MoveContext = given.state.hiddenBids || given.state.faceDown ? { ...given, state: sealedFor(given.state, given.seat) } : given;
  const { state, def, seat } = ctx;
  switch (state.phase.kind) {
    case 'bidding': {
      // Offered a blind bid (Spades' blind nil): every bot answers the same
      // way, before it has a hand to think about.
      const blind = blindAnswer(def, state, seat);
      if (blind) return { kind: 'bid', seat, bid: def.bidding?.blind?.bid ?? 0, blind };
      return { kind: 'bid', seat, bid: bot.chooseBid ? bot.chooseBid(ctx) : fallbackBid(state.phase.hookForbidden) };
    }
    case 'auction':
      return { kind: 'call', seat, call: bot.chooseCall ? bot.chooseCall(ctx) : randomLegalCall(ctx) };
    case 'trumpSelection': {
      const call = bot.chooseTrumpCall ? bot.chooseTrumpCall(ctx) : fallbackTrumpCall(state, seat);
      return call ? { kind: 'trumpCall', seat, call } : null;
    }
    case 'passing': {
      if (state.phase.pass.direction === 'discard' && bot.chooseDiscard) {
        const { cards, premium } = bot.chooseDiscard(ctx);
        return { kind: 'passSelect', seat, cards, ...(premium ? { premium } : {}) };
      }
      // A pass the def knows how to make (Spades' blind nil exchange) is the
      // def's: the bots' own `choosePass` is written for Hearts.
      const cards = def.passing?.suggest
        ? def.passing.suggest(state, seat)
        : bot.choosePass
          ? bot.choosePass(ctx)
          : (state.hands[seat] ?? []).slice(0, def.passing?.passSize ?? 0);
      return { kind: 'passSelect', seat, cards };
    }
    case 'briefing': {
      if (state.phase.step === 'claim') {
        const claim = bot.chooseClaim ? bot.chooseClaim(ctx) : fallbackClaim(def, state, seat);
        return claim ? { kind: 'claim', seat, ...claim } : null;
      }
      return { kind: 'signal', seat, card: bot.chooseSignal ? bot.chooseSignal(ctx) : null };
    }
    case 'playing': {
      // A co-operative seat that still holds a signal may send it before it plays.
      if (bot.chooseSignal && state.coop && maySignal(state.coop, seat)) {
        const card = bot.chooseSignal(ctx);
        if (card) return { kind: 'signal', seat, card };
      }
      // A seat about to lead may challenge a sealed bid first; it then leads.
      if (bot.chooseChallenge && challengeOpen(def, state, seat)) {
        const call = bot.chooseChallenge(ctx);
        if (call) return { kind: 'challenge', seat, target: call.target, bid: call.bid };
      }
      return { kind: 'play', seat, card: bot.chooseCard(ctx) };
    }
    case 'scoring':
      return null;
  }
}

/**
 * A bot's answer to a blind bid on offer (`HandState.blind.open`), or null
 * when none is: bid blind when its side trails by at least the def's
 * `botHints.blindBidWhenBehind` and its partner has not already done so,
 * otherwise look. Without the hint a bot always looks.
 */
export function blindAnswer(def: GameDef, state: HandState, seat: SeatIndex): 'declare' | 'look' | null {
  const blind = state.blind;
  if (!blind?.open[seat] || !def.bidding?.blind) return null;
  const threshold = def.botHints.blindBidWhenBehind;
  const partnerWent = blind.declared[((seat + 2) % 4) as SeatIndex];
  return threshold !== undefined && blind.behind[seat] >= threshold && !partnerWent ? 'declare' : 'look';
}

// ─── The safety net ─────────────────────────────────────────────────────────

/**
 * A guaranteed-legal move for whatever phase `state` is in, for `seat`:
 *   - bidding:  the shared hook-aware fallback bid (0, or 1 when 0 is forbidden)
 *   - auction:  a pass, or the lowest legal call when a pass is not legal
 *   - trumpSelection: a pass, or the forced default when the seat cannot pass
 *   - passing:  the first `passSize` cards of the seat's hand (owned, right count)
 *   - briefing: the first open task, or the signal held
 *   - playing:  the first card `def.legalMoves` allows (legal by construction)
 *   - scoring:  null (no move is expected)
 *
 * Returns null only when no move can exist (scoring, or an empty legal set —
 * which the engine never produces for a seat on turn).
 */
export function fallbackMove(def: GameDef, state: HandState, seat: SeatIndex): Move | null {
  switch (state.phase.kind) {
    case 'bidding':
      // A seat still offered a blind bid must answer that first: it looks.
      if (state.blind?.open[seat] && def.bidding?.blind) return { kind: 'bid', seat, bid: def.bidding.blind.bid, blind: 'look' };
      return { kind: 'bid', seat, bid: fallbackBid(state.phase.hookForbidden) };
    case 'auction': {
      // A pass, unless the protocol forbids it (Pitch's stuck dealer must bid):
      // then its first legal call, the lowest bid.
      const pass: Call = { kind: 'pass' };
      if (!def.auction) return { kind: 'call', seat, call: pass };
      const pairs = auctionPairs(def);
      const side = teamOf(pairs, seat);
      if (def.auction.isLegalCall(state.phase, pass, side, state.houseRules)) return { kind: 'call', seat, call: pass };
      const first = protocolLegalCalls(def.auction, state.phase, side, pairs, state.houseRules)[0];
      return { kind: 'call', seat, call: first ?? pass };
    }
    case 'trumpSelection': {
      const call = fallbackTrumpCall(state, seat);
      return call ? { kind: 'trumpCall', seat, call } : null;
    }
    case 'passing': {
      const size = def.passing?.passSize ?? 0;
      const cards = (state.hands[seat] ?? []).slice(0, size);
      return { kind: 'passSelect', seat, cards };
    }
    case 'briefing': {
      if (state.phase.step === 'signal') return { kind: 'signal', seat, card: null };
      const claim = fallbackClaim(def, state, seat);
      return claim ? { kind: 'claim', seat, ...claim } : null;
    }
    case 'playing': {
      const legal = def.legalMoves(state, seat);
      const card = legal[0] ?? state.hands[seat]?.[0];
      return card ? { kind: 'play', seat, card } : null;
    }
    case 'scoring':
      return null;
  }
}

/** What happened to a candidate bot move — reported to the optional `onIllegal` sink. */
export type IllegalMoveReport = (candidate: Move, fallback: Move | null, err: unknown) => void;

/**
 * Return the candidate move if it applies cleanly, otherwise a guaranteed-legal
 * fallback (or null if none exists). For drivers that submit a move elsewhere
 * (e.g. `LocalClient` sends it over the wire) rather than applying it locally.
 */
export function legalizeBotMove(
  def: GameDef,
  state: HandState,
  seat: SeatIndex,
  candidate: Move,
  onIllegal?: IllegalMoveReport,
): Move | null {
  try {
    applyMove(def, state, candidate);
    return candidate;
  } catch (err) {
    const fb = fallbackMove(def, state, seat);
    onIllegal?.(candidate, fb, err);
    return fb;
  }
}

/**
 * Apply a bot's candidate move, substituting a legal fallback if it's illegal.
 * Returns the move actually applied and the resulting state, or null if neither
 * the candidate nor a fallback could be applied (e.g. a terminal phase). For the
 * local driver, which applies moves itself. `onIllegal` fires only when the
 * candidate is rejected, so callers can warn without spamming the happy path.
 */
export function applyBotMoveWithFallback(
  def: GameDef,
  state: HandState,
  seat: SeatIndex,
  candidate: Move,
  onIllegal?: IllegalMoveReport,
): { move: Move; next: HandState } | null {
  try {
    return { move: candidate, next: applyMove(def, state, candidate) };
  } catch (err) {
    const fb = fallbackMove(def, state, seat);
    onIllegal?.(candidate, fb, err);
    if (!fb) return null;
    try {
      return { move: fb, next: applyMove(def, state, fb) };
    } catch {
      return null;
    }
  }
}
