// Projection: server's authoritative HandState → PlayerView / SpectatorView.
//
// What's hidden from each client:
//   - Other seats' hand contents (replaced by counts via `handSizes`).
//   - During `passing`: the specific cards another seat has selected
//     (replaced by 'awaiting' / 'committed' markers).
//
// Spectators see strictly less than any seated player: no hand at all, and
// passing selections are always masked. Everything else (trump, completed
// tricks, won-card piles, bids, phase kind) is public and identical.
//
// Deliberate variant — perfect recall of quitted tricks: the FULL
// `completedTricks` history (every card of every finished trick) is public to
// everyone, all hand. Some real-world play hides quitted tricks and tests memory;
// this platform keeps them visible in every game. It's a scoped, intentional
// choice, not a leak — no seat's still-held cards are ever exposed this way.

import type {
  Card,
  PassRecord,
  HandState,
  MatchState,
  SeatIndex,
  SeatTuple,
} from '../core/types.js';
import { mapSeats } from '../core/types.js';
import type {
  IncomingPass,
  MatchView,
  PassSelectionView,
  PlayerView,
  ProjectedPhase,
  SpectatorPassSelection,
  SpectatorPhase,
  SpectatorView,
} from './types.js';

// Bridge dummy exposure: the engine stamps `exposedSeat` once the opening lead
// is played; the projection then reveals that seat's hand to EVERYONE (seated
// players and spectators alike). Before the opening lead it is null, so the
// dummy stays hidden like any other hand. This is the one deliberate, scoped
// exception to "the client never sees other seats' hands".
const dummyExposureOf = (state: HandState): { dummySeat: SeatIndex | null; dummyHand: readonly Card[] | null } => {
  const dummySeat = state.exposedSeat ?? null;
  return { dummySeat, dummyHand: dummySeat !== null ? state.hands[dummySeat] : null };
};

const NOT_VULNERABLE = { ns: false, ew: false } as const;

/** Build a PlayerView from a full server-side HandState for `seat`. */
export function projectHandFor(state: HandState, seat: SeatIndex): PlayerView {
  const { dummySeat, dummyHand } = dummyExposureOf(state);
  return {
    kind: 'seated',
    handNumber: state.handNumber,
    dealer: state.dealer,
    seat,
    // A seat still offered a blind bid has not looked at its cards: it is sent none.
    hand: state.blind?.open[seat] ? [] : state.hands[seat],
    handSizes: mapSeats(state.hands, (h) => h.length),
    wonCards: state.wonCards,
    trump: state.trump,
    breakStatus: state.breakStatus,
    completedTricks: state.completedTricks,
    bids: bidsFor(state, seat),
    contract: state.contract ?? null,
    ...(state.maker !== undefined ? { maker: state.maker } : {}),
    ...(state.seatsInPlay !== undefined ? { seatsInPlay: state.seatsInPlay } : {}),
    ...(state.houseRules !== undefined ? { houseRules: state.houseRules } : {}),
    ...(state.blind !== undefined ? { blind: state.blind } : {}),
    ...(state.standing !== undefined ? { standing: state.standing } : {}),
    ...(state.melds !== undefined ? { melds: state.melds } : {}),
    ...kittyFor(state, seat),
    ...(state.coop !== undefined ? { coop: state.coop } : {}),
    ...secretBidFields(state, seat),
    ...openTableFields(state, seat),
    dummySeat,
    dummyHand,
    auctionRecord: state.auctionRecord ?? [],
    vulnerability: state.vulnerability ?? NOT_VULNERABLE,
    ...ownPassFor(state, seat),
    ...passesToFor(state, seat),
    phase: projectPhaseFor(state, seat),
  };
}

// Secret bids (Ninety-Nine's bid-by-discard): a seat's bid and its bid-cards
// are shown to that seat alone while `hiddenBids` marks them secret; a
// declarer's or revealer's are public, and the engine clears every flag when
// the hand is scored. `viewer` null is a spectator, who sees only public bids.
const bidVisible = (state: HandState, target: SeatIndex, viewer: SeatIndex | null): boolean =>
  target === viewer || !state.hiddenBids?.[target];

function bidsFor(state: HandState, viewer: SeatIndex | null): HandState['bids'] {
  if (!state.hiddenBids) return state.bids;
  return mapSeats(state.bids, (b, s) => (bidVisible(state, s, viewer) ? b : null));
}

/**
 * A hand played face up (`HandState.openHands`, Under the Rose): every seat's
 * cards go to every viewer, on purpose, but for a card held face down
 * (`HandState.faceDown`), which only its owner is sent. And the challenges
 * made, which were said aloud. All absent for every other game.
 */
function openTableFields(state: HandState, viewer: SeatIndex | null): Pick<PlayerView, 'hands' | 'challenges' | 'faceDown' | 'ownFaceDown'> | Record<never, never> {
  const down = state.faceDown;
  const own = viewer !== null ? (down?.[viewer] ?? null) : null;
  return {
    // A face-down card is its owner's alone: built card by card, it is left out of what anyone else is sent.
    ...(state.openHands ? { hands: down ? mapSeats(state.hands, (h, s) => (s === viewer ? h : h.filter((c) => c.id !== down[s]))) : state.hands } : {}),
    ...(down ? { faceDown: mapSeats(down, (id) => id !== null) } : {}),
    ...(own !== null ? { ownFaceDown: own } : {}),
    ...(state.challenges !== undefined ? { challenges: state.challenges } : {}),
  };
}

function secretBidFields(
  state: HandState,
  viewer: SeatIndex | null,
): Pick<PlayerView, 'hiddenBids' | 'discards' | 'premium'> | Record<never, never> {
  if (!state.hiddenBids) return {};
  const discards = state.discards ?? mapSeats(state.hands, () => null);
  return {
    hiddenBids: state.hiddenBids,
    discards: mapSeats(discards, (d, s) => (d !== null && bidVisible(state, s, viewer) ? d : null)),
    premium: state.premium ?? null,
  };
}

/**
 * The kitty: how many cards lie in it is public, and so is who picked it up.
 * The cards themselves are shown only to that seat: they are then its own
 * discards. Nobody else is ever sent them, and a kitty nobody has picked up
 * (the auction; a Skat Hand game) is sent to nobody.
 */
function kittyFor(
  state: HandState,
  viewer: SeatIndex | null,
): Pick<PlayerView, 'kitty' | 'kittySeenBy'> | Record<never, never> {
  if (state.kitty === undefined) return {};
  const shown = viewer !== null && state.kittySeenBy === viewer;
  return {
    kitty: { count: state.kitty.length, ...(shown ? { cards: state.kitty } : {}) },
    ...(state.kittySeenBy !== undefined ? { kittySeenBy: state.kittySeenBy } : {}),
  };
}

/** The seat's own completed pass (C9), copied field by field; never another seat's. */
function ownPassFor(state: HandState, seat: SeatIndex): { ownPass: PassRecord } | Record<never, never> {
  const own = state.passLog?.[seat];
  return own ? { ownPass: { to: own.to, cards: own.cards } } : {};
}

/**
 * The passes made TO this seat: the cards are in its own hand, so it is told
 * which they were and who sent them. Never a pass between two other seats.
 */
function passesToFor(state: HandState, seat: SeatIndex): { passesToMe: readonly IncomingPass[] } | Record<never, never> {
  const incoming: IncomingPass[] = [];
  // Only while a pass is still to be made in answer (Pinochle's bidder, after
  // their partner's four): once play starts the cards are simply in the hand.
  if (state.phase.kind !== 'passing') return {};
  state.passLog?.forEach((rec, from) => {
    if (rec && rec.to === seat && from !== seat) incoming.push({ from: from as SeatIndex, cards: rec.cards });
  });
  return incoming.length > 0 ? { passesToMe: incoming } : {};
}

/**
 * Build a SpectatorView from a full server-side HandState. Spectators have
 * no seat, no hand, and no visibility into passing selections.
 */
export function projectForSpectator(state: HandState): SpectatorView {
  const { dummySeat, dummyHand } = dummyExposureOf(state);
  return {
    kind: 'spectator',
    handNumber: state.handNumber,
    dealer: state.dealer,
    handSizes: mapSeats(state.hands, (h) => h.length),
    wonCards: state.wonCards,
    trump: state.trump,
    breakStatus: state.breakStatus,
    completedTricks: state.completedTricks,
    bids: bidsFor(state, null),
    contract: state.contract ?? null,
    ...(state.maker !== undefined ? { maker: state.maker } : {}),
    ...(state.seatsInPlay !== undefined ? { seatsInPlay: state.seatsInPlay } : {}),
    ...(state.houseRules !== undefined ? { houseRules: state.houseRules } : {}),
    ...(state.blind !== undefined ? { blind: state.blind } : {}),
    ...(state.standing !== undefined ? { standing: state.standing } : {}),
    ...(state.melds !== undefined ? { melds: state.melds } : {}),
    ...kittyFor(state, null),
    ...(state.coop !== undefined ? { coop: state.coop } : {}),
    ...secretBidFields(state, null),
    ...openTableFields(state, null),
    dummySeat,
    dummyHand,
    auctionRecord: state.auctionRecord ?? [],
    vulnerability: state.vulnerability ?? NOT_VULNERABLE,
    phase: projectPhaseForSpectator(state),
  };
}

/**
 * Whether a move showed `seat` something it could not see before: a card its
 * view now names and did not (a kitty picked up, a dummy laid down, cards
 * passed to it, a blind hand looked at), or the answer to a call of a sealed
 * bid. A table that lets a move be taken back must not let this one: it would
 * be a free look (useMatch). Read off the seat's own projection, so whatever
 * a later game shows a seat is covered without being listed here.
 */
export function toldMover(before: HandState, after: HandState, seat: SeatIndex): boolean {
  if ((after.challenges?.length ?? 0) > (before.challenges?.length ?? 0)) return true;
  const named = (state: HandState): Set<string> => new Set(JSON.stringify(projectHandFor(state, seat)).match(/"id":"[^"]*"/g));
  const known = named(before);
  for (const id of named(after)) if (!known.has(id)) return true;
  return false;
}

/** Build the public Match view (every seat/spectator sees this the same way). */
export function projectMatch(match: MatchState): MatchView {
  return {
    defId: match.defId,
    targetScore: match.targetScore,
    cumulativeScores: match.cumulativeScores,
    handNumber: match.handNumber,
    dealer: match.dealer,
    winners: match.winners,
    ...(match.aux ? { aux: match.aux } : {}),
    ...(match.houseRules ? { houseRules: match.houseRules } : {}),
  };
}

// ─── Phase projection ───────────────────────────────────────────────────────

function projectPhaseFor(state: HandState, seat: SeatIndex): ProjectedPhase {
  const phase = state.phase;
  switch (phase.kind) {
    case 'bidding':
      // The phase keeps its own copy of the bids: sealed ones are masked here as on the hand.
      return state.hiddenBids
        ? { kind: 'bidding', bidder: phase.bidder, bids: bidsFor(state, seat), hookForbidden: phase.hookForbidden }
        : phase;
    case 'auction':
      // Fully public: the auction is identical for every viewer.
      return phase;
    case 'trumpSelection':
      // Fully public: the turned card and every call are on the table.
      return phase;
    case 'briefing':
      // Fully public: claims and signals are made in front of everyone.
      return phase;
    case 'playing':
      return phase;
    case 'scoring':
      return phase;
    case 'passing': {
      const sel = phase.pass.selections;
      const projected: SeatTuple<PassSelectionView> = mapSeats(sel, (x, s) => passSelectionFor(seat, s, x));
      return {
        kind: 'passing',
        direction: phase.pass.direction,
        selections: projected,
      };
    }
  }
}

function projectPhaseForSpectator(state: HandState): SpectatorPhase {
  const phase = state.phase;
  switch (phase.kind) {
    case 'bidding':
      return state.hiddenBids
        ? { kind: 'bidding', bidder: phase.bidder, bids: bidsFor(state, null), hookForbidden: phase.hookForbidden }
        : phase;
    case 'auction':
      // Fully public: spectators see the whole auction.
      return phase;
    case 'trumpSelection':
      return phase;
    case 'briefing':
      return phase;
    case 'playing':
      return phase;
    case 'scoring':
      return phase;
    case 'passing': {
      const sel = phase.pass.selections;
      const projected: SeatTuple<SpectatorPassSelection> = mapSeats(sel, (x) => maskedSelection(x));
      return {
        kind: 'passing',
        direction: phase.pass.direction,
        selections: projected,
      };
    }
  }
}

function passSelectionFor(
  viewer: SeatIndex,
  target: SeatIndex,
  sel: readonly Card[] | null,
): PassSelectionView {
  if (viewer === target) {
    return sel === null ? { state: 'awaiting' } : { state: 'visible', cards: sel };
  }
  return sel === null ? { state: 'awaiting' } : { state: 'committed' };
}

const maskedSelection = (sel: readonly Card[] | null): SpectatorPassSelection =>
  sel === null ? { state: 'awaiting' } : { state: 'committed' };
