// Reconstruct tests. Cover both the seated and spectator paths so the
// shared reconstruction helper (consumed by LocalClient + the browser's
// useRemoteMatch hook) keeps the trust boundary intact.

import { describe, expect, it } from 'vitest';
import { bridge, whist } from '../../src/games/index.js';
import { applyMove, dealHand, makeMatch } from '../../src/core/engine.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { projectForSpectator, projectHandFor } from '../../src/wire/index.js';
import type { HandState } from '../../src/core/types.js';
import {
  isSeatedView,
  isSpectatorView,
  placeholderCard,
  reconstructStateFromPlayerView,
  reconstructStateFromSpectatorView,
  seatedOrNull,
} from '../../src/wire/reconstruct.js';

function fixtureHand() {
  const def = whist;
  const match = makeMatch(def);
  const hand = dealHand(def, match, mulberry32(42));
  return { def, match, hand };
}

/** Deal a Bridge board at a given board number, then drive a 1NT-by-dealer auction. */
function bridgeContractHand(boardNumber: number, seed: number): HandState {
  const match = { ...makeMatch(bridge), handNumber: boardNumber - 1 };
  let hand = dealHand(bridge, match, mulberry32(seed));
  if (hand.phase.kind !== 'auction') throw new Error('expected auction');
  const opener = hand.phase.toCall;
  hand = applyMove(bridge, hand, { kind: 'call', seat: opener, call: { kind: 'bid', level: 1, strain: 'notrump' } });
  while (hand.phase.kind === 'auction') {
    hand = applyMove(bridge, hand, { kind: 'call', seat: hand.phase.toCall, call: { kind: 'pass' } });
  }
  return hand;
}

describe('wire/reconstruct', () => {
  describe('predicates', () => {
    it('isSeatedView accepts seated views and rejects spectator/null', () => {
      const { hand } = fixtureHand();
      const seated = projectHandFor(hand, 0);
      const spectator = projectForSpectator(hand);
      expect(isSeatedView(seated)).toBe(true);
      expect(isSeatedView(spectator)).toBe(false);
      expect(isSeatedView(null)).toBe(false);
    });

    it('isSpectatorView accepts spectator views and rejects seated/null', () => {
      const { hand } = fixtureHand();
      const seated = projectHandFor(hand, 0);
      const spectator = projectForSpectator(hand);
      expect(isSpectatorView(spectator)).toBe(true);
      expect(isSpectatorView(seated)).toBe(false);
      expect(isSpectatorView(null)).toBe(false);
    });

    it('seatedOrNull narrows', () => {
      const { hand } = fixtureHand();
      expect(seatedOrNull(projectHandFor(hand, 0))).not.toBeNull();
      expect(seatedOrNull(projectForSpectator(hand))).toBeNull();
    });
  });

  describe('reconstructStateFromPlayerView', () => {
    it('preserves own hand contents and replaces other seats with placeholders', () => {
      const { hand } = fixtureHand();
      const view = projectHandFor(hand, 1);
      if (view === null) throw new Error('expected non-null view');
      const reconstructed = reconstructStateFromPlayerView(view);
      const flippedId = hand.trump.flippedCard!.id;

      // Own hand survives by content equality.
      expect(reconstructed.hands[1]).toEqual(hand.hands[1]);

      // Other seats are placeholder arrays of the right length — bar the
      // public Whist flipped card, seated with the dealer (seat 0 here).
      for (const seat of [0, 2, 3] as const) {
        expect(reconstructed.hands[seat].length).toBe(hand.hands[seat].length);
        for (const card of reconstructed.hands[seat]) {
          if (seat === hand.dealer && card.id === flippedId) continue;
          expect(card.id.startsWith('__placeholder-')).toBe(true);
        }
      }
    });

    it('seats the still-held Whist flipped card with its holder (K5)', () => {
      const { hand } = fixtureHand();
      const flipped = hand.trump.flippedCard!;
      expect(hand.trump.flippedCardHolder).toBe(hand.dealer);
      for (const seat of [1, 2, 3] as const) {
        const r = reconstructStateFromPlayerView(projectHandFor(hand, seat));
        expect(r.hands[hand.dealer].at(-1)).toEqual(flipped);
        expect(r.hands.flat().filter((c) => c.id === flipped.id)).toHaveLength(1);
      }
      // The dealer's own view is verbatim and holds it once.
      const own = reconstructStateFromPlayerView(projectHandFor(hand, hand.dealer));
      expect(own.hands[hand.dealer]).toEqual(hand.hands[hand.dealer]);
      expect(own.hands.flat().filter((c) => c.id === flipped.id)).toHaveLength(1);
    });

    it('leaves a played flipped card on the table, not in the holder\'s hand', () => {
      const { def, hand } = fixtureHand();
      const flipped = hand.trump.flippedCard!;
      let state = hand;
      let guard = 60;
      while (guard-- > 0 && state.phase.kind === 'playing') {
        const turn = state.phase.currentPlayer;
        const legal = def.legalMoves(state, turn);
        const card = turn === hand.dealer ? (legal.find((c) => c.id === flipped.id) ?? legal[0]!) : legal[0]!;
        state = applyMove(def, state, { kind: 'play', seat: turn, card });
        if (card.id === flipped.id) break;
      }
      const r = reconstructStateFromPlayerView(projectHandFor(state, 1));
      expect(r.hands.flat().some((c) => c.id === flipped.id)).toBe(false);
    });

    it('placeholder ids are globally unique across opponent hands', () => {
      const { hand } = fixtureHand();
      const view = projectHandFor(hand, 1);
      if (view === null) throw new Error('expected non-null view');
      const reconstructed = reconstructStateFromPlayerView(view);
      const placeholderIds = ([0, 2, 3] as const).flatMap((seat) =>
        reconstructed.hands[seat].map((c) => c.id),
      );
      expect(new Set(placeholderIds).size).toBe(placeholderIds.length);
    });

    it('public state passes through verbatim', () => {
      const { hand } = fixtureHand();
      const view = projectHandFor(hand, 0);
      if (view === null) throw new Error('expected non-null view');
      const r = reconstructStateFromPlayerView(view);
      expect(r.handNumber).toBe(hand.handNumber);
      expect(r.dealer).toBe(hand.dealer);
      expect(r.trump).toEqual(hand.trump);
      expect(r.bids).toEqual(hand.bids);
      expect(r.completedTricks).toEqual(hand.completedTricks);
    });
  });

  describe('Bridge: declarerVulnerable survives the round-trip', () => {
    // Regression: reconstruct dropped HandState.declarerVulnerable, so remote
    // Bridge bots (which reason over the reconstructed view) scored every
    // vulnerable board with non-vulnerable payoffs.
    for (const boardNumber of [1, 2, 3, 7]) {
      it(`board ${boardNumber}: seated + spectator reconstructions match the engine`, () => {
        const hand = bridgeContractHand(boardNumber, 7);
        expect(hand.phase.kind).toBe('playing');
        expect(typeof hand.declarerVulnerable).toBe('boolean');

        const seat = hand.contract!.declarer;
        const seatedView = projectHandFor(hand, seat);
        const seatedR = reconstructStateFromPlayerView(seatedView);
        expect(seatedR.declarerVulnerable).toBe(hand.declarerVulnerable);

        const specR = reconstructStateFromSpectatorView(projectForSpectator(hand));
        expect(specR.declarerVulnerable).toBe(hand.declarerVulnerable);
      });
    }

    it('covers a genuinely vulnerable declaring side (not just the false case)', () => {
      // Board 7 is Both-vulnerable, so whoever declares is vulnerable.
      const hand = bridgeContractHand(7, 7);
      expect(hand.declarerVulnerable).toBe(true);
      const r = reconstructStateFromPlayerView(projectHandFor(hand, hand.contract!.declarer));
      expect(r.declarerVulnerable).toBe(true);
    });
  });

  describe('reconstructStateFromSpectatorView', () => {
    it('all seat hands become placeholder arrays of the right length', () => {
      const { hand } = fixtureHand();
      const view = projectForSpectator(hand);
      const r = reconstructStateFromSpectatorView(view);
      const flippedId = hand.trump.flippedCard!.id;
      for (const seat of [0, 1, 2, 3] as const) {
        expect(r.hands[seat].length).toBe(hand.hands[seat].length);
        for (const card of r.hands[seat]) {
          // The public Whist flipped card is the one real card, with the dealer.
          if (seat === hand.dealer && card.id === flippedId) continue;
          expect(card.id.startsWith('__placeholder-')).toBe(true);
        }
      }
      expect(r.hands[hand.dealer].at(-1)?.id).toBe(flippedId);
    });

    it('public scaffold passes through verbatim', () => {
      const { hand } = fixtureHand();
      const view = projectForSpectator(hand);
      const r = reconstructStateFromSpectatorView(view);
      expect(r.handNumber).toBe(hand.handNumber);
      expect(r.dealer).toBe(hand.dealer);
      expect(r.trump).toEqual(hand.trump);
      expect(r.completedTricks).toEqual(hand.completedTricks);
    });
  });

  describe('placeholderCard', () => {
    it('produces a stable jester-shaped card with __placeholder id', () => {
      const c = placeholderCard(7);
      expect(c.suit).toBe('jester');
      expect(c.rank).toBe(0);
      expect(c.id).toBe('__placeholder-7');
    });
  });
});
