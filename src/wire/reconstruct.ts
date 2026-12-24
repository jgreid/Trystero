// Reconstruct an engine HandState from a server-projected PlayerView.
//
// Used by both the Node-side LocalClient (to feed engine-shaped state to
// bot policies) and the browser-side useRemoteMatch hook (to feed
// engine-shaped state to UI components written against HandState).
//
// The trust boundary stays intact: opponents' hand contents are still
// hidden — we fill their slots with placeholder cards whose only useful
// property is `length`, matching the Stage 1 artifact's "card backs" semantics.

import type {
  Card,
  HandPhase,
  HandState,
  PassingState,
  PassRecord,
  SeatIndex,
  SeatTuple,
} from '../core/types.js';
import { CROSS_TABLE, faceDownBack, mapSeats, setSeat, teamOf } from '../core/types.js';
import type {
  AnyView,
  PlayerView,
  ProjectedPhase,
  SpectatorView,
} from './types.js';

/** Visually distinct placeholder for an opponent's hidden card. */
export const placeholderCard = (idx: number): Card => ({
  suit: 'jester',
  rank: 0,
  id: `__placeholder-${idx}`,
});

/**
 * Re-derive the declaring side's vulnerability that the engine stamps at
 * auction-end. It's pure public information (the declarer, from the completed
 * auction, plus the board's per-partnership vulnerability — both already on the
 * wire), so recomputing it here keeps Bridge bots correctly calibrated on
 * vulnerable boards without widening the view. Assumes `CROSS_TABLE` (N-S =
 * partnership 0, seats 0 & 2), the only pairing the projection supports.
 */
function declarerVulnerable(
  contract: NonNullable<PlayerView['contract']>,
  vul: PlayerView['vulnerability'],
): boolean {
  const declarerIsNorthSouth = teamOf(CROSS_TABLE, contract.declarer) === 0;
  return declarerIsNorthSouth ? vul.ns : vul.ew;
}

/** Spread fragment: `{ declarerVulnerable }` for a Bridge contract, `{}` otherwise. */
function declarerVulnerableFields(
  contract: PlayerView['contract'],
  vul: PlayerView['vulnerability'],
): { declarerVulnerable?: boolean } {
  return contract ? { declarerVulnerable: declarerVulnerable(contract, vul) } : {};
}

/**
 * The public HandState fields both reconstructions share verbatim — everything
 * except `hands` (which differs by viewer: own-hand vs. all-placeholder) and
 * `phase` (denormalized differently per view). Kept in one place so the ~11-field
 * projection can't drift between the seated and spectator paths.
 */
function commonReconstructFields(view: AnyView): Omit<HandState, 'hands' | 'phase'> {
  return {
    handNumber: view.handNumber,
    dealer: view.dealer,
    wonCards: view.wonCards,
    trump: view.trump,
    breakStatus: view.breakStatus,
    completedTricks: view.completedTricks,
    bids: view.bids,
    contract: view.contract,
    exposedSeat: view.dummySeat,
    auctionRecord: view.auctionRecord,
    ...(view.maker !== undefined ? { maker: view.maker } : {}),
    ...(view.seatsInPlay !== undefined ? { seatsInPlay: view.seatsInPlay } : {}),
    ...(view.houseRules !== undefined ? { houseRules: view.houseRules } : {}),
    ...(view.blind !== undefined ? { blind: view.blind } : {}),
    ...(view.standing !== undefined ? { standing: view.standing } : {}),
    ...(view.melds !== undefined ? { melds: view.melds } : {}),
    ...(view.kittySeenBy !== undefined ? { kittySeenBy: view.kittySeenBy } : {}),
    // A kitty the viewer may not see is card backs, like a hidden hand.
    ...(view.kitty !== undefined
      ? { kitty: view.kitty.cards ?? Array.from({ length: view.kitty.count }, (_, i): Card => ({ suit: 'jester', rank: 0, id: `__placeholder-kitty-${i}` })) }
      : {}),
    ...(view.coop !== undefined ? { coop: view.coop } : {}),
    ...(view.hiddenBids !== undefined ? { hiddenBids: view.hiddenBids } : {}),
    ...(view.discards !== undefined ? { discards: view.discards } : {}),
    ...(view.premium !== undefined ? { premium: view.premium } : {}),
    ...(view.hands !== undefined ? { openHands: true as const } : {}),
    // A face-down card: the viewer's own by its id, anyone else's by the id of the card back that stands for it.
    ...(view.faceDown !== undefined
      ? { faceDown: mapSeats(view.faceDown, (held, s) => (!held ? null : view.kind === 'seated' && view.seat === s ? (view.ownFaceDown ?? faceDownBack(s).id) : faceDownBack(s).id)) }
      : {}),
    ...(view.challenges !== undefined ? { challenges: view.challenges } : {}),
    vulnerability: view.vulnerability,
    ...declarerVulnerableFields(view.contract, view.vulnerability),
  };
}

/**
 * Seat the public flipped trump card (Whist family) in its holder's hand while
 * the holder still has it: every player saw it dealt, so the reconstruction
 * shows it rather than a placeholder in its slot. Only a placeholder hand is
 * touched — the viewer's own hand and an exposed dummy are real already — and a
 * played card (in a won trick or on the table) is left where it is.
 */
function seatFlippedCard(
  hands: SeatTuple<readonly Card[]>,
  view: AnyView,
  realSeats: ReadonlySet<SeatIndex>,
): SeatTuple<readonly Card[]> {
  const card = view.trump.flippedCard;
  const holder = view.trump.flippedCardHolder;
  if (!card || holder == null || realSeats.has(holder)) return hands;
  const held = hands[holder];
  if (held.length === 0) return hands;
  const played =
    view.wonCards.some((won) => won.some((c) => c.id === card.id)) ||
    (view.phase.kind === 'playing' && view.phase.trick.plays.some((p) => p.card.id === card.id));
  if (played) return hands;
  return setSeat(hands, holder, [...held.slice(0, -1), card]);
}

/** The pass records a seated viewer may know: its own, and those made to it. */
function passLogFields(view: PlayerView): { passLog?: SeatTuple<PassRecord | null> } {
  if (!view.ownPass && !view.passesToMe) return {};
  let log: SeatTuple<PassRecord | null> = mapSeats(view.handSizes, () => null);
  for (const p of view.passesToMe ?? []) log = setSeat(log, p.from, { to: view.seat, cards: p.cards });
  if (view.ownPass) log = setSeat(log, view.seat, view.ownPass);
  return { passLog: log };
}

/** Predicate: is this view a seated player view (vs. spectator)? */
export function isSeatedView(view: AnyView | null): view is PlayerView {
  return view !== null && view.kind === 'seated';
}

/** Predicate: is this view a spectator view? */
export function isSpectatorView(view: AnyView | null): view is SpectatorView {
  return view !== null && view.kind === 'spectator';
}

/**
 * Convenience: returns the view if it's seated, else null. Mirrors
 * LocalClient's `seatedOrNull` helper for callers that only care about
 * the seated case.
 */
export function seatedOrNull(view: AnyView | null): PlayerView | null {
  return isSeatedView(view) ? view : null;
}

/**
 * Build an engine HandState from a server-projected PlayerView.
 *
 * Own-seat hand contents survive verbatim. Other seats get placeholder
 * arrays whose `.length` matches the public `handSizes` so determinizing
 * bots and UI count-readers see the right shape — except that a still-held
 * Whist flipped trump card is seated with its holder (`seatFlippedCard`). Public state (trump,
 * completed tricks, won cards, bids, breakStatus) passes through.
 */
export function reconstructStateFromPlayerView(view: PlayerView): HandState {
  const seat = view.seat;
  // Running counter so placeholder ids are unique *across* opponent hands, not
  // just within one. Card ids are a global key (Sets/Maps, dedup); restarting
  // the index per seat would mint the same `__placeholder-0` into three hands.
  let next = 0;
  const fill = (size: number): readonly Card[] =>
    Array.from({ length: size }, () => placeholderCard(next++));
  // Own hand is verbatim; the exposed dummy's hand is the REAL cards (so a
  // declarer's bot can pick legally from it); every other seat is placeholders.
  const handFor = (s: SeatIndex): readonly Card[] => {
    // A hand played face up: every seat's cards are real.
    if (view.hands) return s !== seat && view.faceDown?.[s] ? [...view.hands[s], faceDownBack(s)] : view.hands[s];
    if (s === seat) return view.hand;
    if (view.dummySeat === s && view.dummyHand) return view.dummyHand;
    return fill(view.handSizes[s]);
  };
  const realSeats = new Set<SeatIndex>([seat]);
  if (view.dummySeat != null && view.dummyHand) realSeats.add(view.dummySeat);
  if (view.hands) view.hands.forEach((_, s) => realSeats.add(s as SeatIndex));
  const hands = seatFlippedCard(mapSeats(view.handSizes, (_, s) => handFor(s)), view, realSeats);
  return {
    ...commonReconstructFields(view),
    hands,
    // Our own pass (C9: determinize reads just the perspective's entry) and
    // the passes made to us, which the table shows.
    ...passLogFields(view),
    phase: reconstructPhase(view.phase, seat),
  };
}

/**
 * Spectator-flavored HandState reconstruction. All seat hands are
 * placeholders (spectators see no card contents). The passing phase
 * cannot carry visible selections (the type system enforces this via
 * `SpectatorPassSelection`), so the engine-shape selections are uniformly
 * `null`.
 */
export function reconstructStateFromSpectatorView(view: SpectatorView): HandState {
  let next = 0;
  const fill = (size: number): readonly Card[] =>
    Array.from({ length: size }, () => placeholderCard(next++));
  // Spectators see the exposed dummy's real cards (public after the opening lead).
  const handFor = (s: SeatIndex): readonly Card[] =>
    view.hands ? (view.faceDown?.[s] ? [...view.hands[s], faceDownBack(s)] : view.hands[s]) : view.dummySeat === s && view.dummyHand ? view.dummyHand : fill(view.handSizes[s]);
  const realSeats = new Set<SeatIndex>();
  if (view.dummySeat != null && view.dummyHand) realSeats.add(view.dummySeat);
  if (view.hands) view.hands.forEach((_, s) => realSeats.add(s as SeatIndex));
  const specHands = seatFlippedCard(mapSeats(view.handSizes, (_, s) => handFor(s)), view, realSeats);
  let phase: HandPhase;
  switch (view.phase.kind) {
    case 'bidding':
    case 'auction':
    case 'trumpSelection':
    case 'briefing':
    case 'playing':
    case 'scoring':
      phase = view.phase;
      break;
    case 'passing': {
      const pass: PassingState = {
        direction: view.phase.direction,
        selections: mapSeats(view.handSizes, () => null),
      };
      phase = { kind: 'passing', pass };
      break;
    }
  }
  return {
    ...commonReconstructFields(view),
    hands: specHands,
    phase,
  };
}

/**
 * Project the wire-level ProjectedPhase back into the engine HandPhase
 * shape. The 'passing' projection denormalizes — committed-but-hidden
 * selections become `null` (engine-shape can't represent
 * "selected-but-hidden", but UI/bot consumers don't need that nuance).
 */
function reconstructPhase(phase: ProjectedPhase, seat: SeatIndex): HandPhase {
  switch (phase.kind) {
    case 'bidding':
    case 'auction':
    case 'trumpSelection':
    case 'briefing':
    case 'playing':
    case 'scoring':
      return phase;
    case 'passing': {
      const own = phase.selections[seat];
      const ownCards: readonly Card[] | null = own.state === 'visible' ? own.cards : null;
      const selections: SeatTuple<readonly Card[] | null> = [
        seat === 0 ? ownCards : null,
        seat === 1 ? ownCards : null,
        seat === 2 ? ownCards : null,
        seat === 3 ? ownCards : null,
      ];
      const pass: PassingState = { direction: phase.direction, selections };
      return { kind: 'passing', pass };
    }
  }
}
