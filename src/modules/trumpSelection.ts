// Euchre's trump-selection phase: the legal calls and the shared fallbacks.
//
// The rules are fixed and game-agnostic in the sense the engine needs — a def
// opts in by dealing into the phase (`initialHandState`), and the engine
// (`applyMove`), the bots' safety net (`botMove`), the simulator and the UI's
// picker all read the same legal set from here, so what the widget offers is
// exactly what the engine accepts (the same contract `modules/auction` gives
// Bridge).
//
//   round 1  the turned card (`trump.flippedCard`) is face up: `orderUp` (its
//            suit becomes trump; the dealer picks it up and must `discard`) or
//            `pass`, from the dealer's left round to the dealer. Under the
//            `partnerPasses` house rule the dealer's partner may only pass.
//   round 2  all four passed: the card is turned down and its suit is
//            `trump.ineligible`; `name` any other suit or `pass` — except the
//            dealer, who must name ("stick the dealer").
//   discard  after an order-up the dealer holds six cards and must discard one
//            (any of the six, the turned card included).

import type { HandState, SeatIndex, TrumpCall, TrumpSelectionPhase } from '../core/types.js';
import { STANDARD_SUITS } from '../core/types.js';
import { declarationName, legalDeclarations, sameDeclaration } from './declaration.js';

/** The calls `seat` may make now (empty when it is not that seat's decision). */
export function legalTrumpCalls(state: HandState, seat: SeatIndex): readonly TrumpCall[] {
  if (state.phase.kind !== 'trumpSelection') return [];
  const phase = state.phase;
  if (phase.toAct !== seat) return [];
  if (phase.awaitingDiscard) {
    return (state.hands[seat] ?? []).map((card): TrumpCall => ({ kind: 'discard', card }));
  }
  // The challenge once the game is announced: a defender doubles or passes, the declarer answers a double.
  if (phase.challenge !== undefined) {
    return seat === state.contract?.declarer ? [{ kind: 'pass' }, { kind: 'redouble' }] : [{ kind: 'pass' }, { kind: 'double' }];
  }
  // Skat: the declarer announces a game from the hand, or takes the kitty
  // first (then only the plain games are open, modules/declaration.ts).
  if (phase.namer !== undefined && phase.names === 'game') {
    const untouched = state.kittySeenBy === undefined;
    const games = legalDeclarations(untouched).map((declaration): TrumpCall => ({ kind: 'declare', declaration }));
    return untouched ? [{ kind: 'takeKitty' }, ...games] : games;
  }
  // Bid Whist after a no-trump bid: the namer says which way the cards rank.
  if (phase.namer !== undefined && phase.names === 'direction') {
    return [{ kind: 'direction', direction: 'up' }, { kind: 'direction', direction: 'down' }];
  }
  // Knockout Whist: the namer must name, any of the four suits.
  if (phase.namer !== undefined) return STANDARD_SUITS.map((suit): TrumpCall => ({ kind: 'name', suit }));
  if (phase.round === 1) {
    // House rule: the dealer's partner may not order the card into the dealer's hand.
    if (phase.partnerPasses && seat === (((state.dealer + 2) % 4) as SeatIndex)) return [{ kind: 'pass' }];
    return phase.loners ? [{ kind: 'orderUp' }, { kind: 'orderUp', alone: true }, { kind: 'pass' }] : [{ kind: 'orderUp' }, { kind: 'pass' }];
  }
  const suits = STANDARD_SUITS.filter((s) => s !== state.trump.ineligible);
  const names = suits.flatMap((suit): TrumpCall[] => (phase.loners ? [{ kind: 'name', suit }, { kind: 'name', suit, alone: true }] : [{ kind: 'name', suit }]));
  return seat === state.dealer ? names : [...names, { kind: 'pass' }];
}

/** Is `call` one of `legalTrumpCalls(state, seat)`? */
export function isLegalTrumpCall(state: HandState, seat: SeatIndex, call: TrumpCall): boolean {
  return legalTrumpCalls(state, seat).some((c) => sameTrumpCall(c, call));
}

export function sameTrumpCall(a: TrumpCall, b: TrumpCall): boolean {
  if (a.kind !== b.kind) return false;
  switch (a.kind) {
    case 'pass':
      return true;
    case 'orderUp':
      return b.kind === 'orderUp' && (a.alone === true) === (b.alone === true);
    case 'name':
      return b.kind === 'name' && a.suit === b.suit && (a.alone === true) === (b.alone === true);
    case 'discard':
      return b.kind === 'discard' && a.card.id === b.card.id;
    case 'direction':
      return b.kind === 'direction' && a.direction === b.direction;
    case 'takeKitty':
    case 'double':
    case 'redouble':
      return true;
    case 'declare':
      return b.kind === 'declare' && sameDeclaration(a.declaration, b.declaration);
  }
}

/**
 * The always-legal default for a bot without `chooseTrumpCall` and for the
 * safety net: discard the first card; a stuck dealer names the first eligible
 * suit; everyone else passes. Null when it is not `seat`'s decision.
 */
export function fallbackTrumpCall(state: HandState, seat: SeatIndex): TrumpCall | null {
  const legal = legalTrumpCalls(state, seat);
  if (legal.length === 0) return null;
  const pass = legal.find((c) => c.kind === 'pass');
  return pass ?? legal[0]!;
}

export function describeTrumpCall(call: TrumpCall): string {
  switch (call.kind) {
    case 'pass':
      return 'pass';
    case 'orderUp':
      return call.alone ? 'order up, alone' : 'order up';
    case 'name':
      return call.alone ? `name ${call.suit}, alone` : `name ${call.suit}`;
    case 'discard':
      return `discard ${call.card.id}`;
    case 'direction':
      return call.direction === 'up' ? 'uptown' : 'downtown';
    case 'takeKitty':
      return 'take the kitty';
    case 'declare':
      return `declare ${declarationName(call.declaration)}`;
    case 'double':
      return 'double';
    case 'redouble':
      return 'redouble';
  }
}

/**
 * A lone maker's partner lays their cards aside, unseen, and sits the hand out (the seat a Five Hundred
 * misère leaves out is handled the same way).
 */
export function sitPartnerOut(state: HandState, maker: SeatIndex): HandState {
  const partner = ((maker + 2) % 4) as SeatIndex;
  const hands = state.hands.map((h, s) => (s === partner ? [] : h)) as unknown as HandState['hands'];
  const inPlay = (state.seatsInPlay ?? [true, true, true, true]).map((v, s) => (s === partner ? false : v)) as unknown as NonNullable<HandState['seatsInPlay']>;
  return { ...state, hands, seatsInPlay: inPlay };
}

/** A fresh trump-selection phase opening left of the dealer. */
export function trumpSelectionPhaseFor(dealer: SeatIndex, opts: { partnerPasses?: boolean; loners?: boolean } = {}): TrumpSelectionPhase {
  return {
    kind: 'trumpSelection',
    toAct: ((dealer + 1) % 4) as SeatIndex,
    round: 1,
    passes: [],
    maker: null,
    awaitingDiscard: false,
    ...(opts.partnerPasses ? { partnerPasses: true as const } : {}),
    ...(opts.loners ? { loners: true as const } : {}),
  };
}
