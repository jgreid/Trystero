// Reconstruct tests. Cover both the seated and spectator paths so the
// shared reconstruction helper (consumed by LocalClient + the browser's
// useRemoteMatch hook) keeps the trust boundary intact.

import { describe, expect, it } from 'vitest';
import { whist } from '../../src/games/index.js';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { projectForSpectator, projectHandFor } from '../../src/wire/index.js';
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

      // Own hand survives by content equality.
      expect(reconstructed.hands[1]).toEqual(hand.hands[1]);

      // Other seats are placeholder arrays of the right length.
      for (const seat of [0, 2, 3] as const) {
        expect(reconstructed.hands[seat].length).toBe(hand.hands[seat].length);
        for (const card of reconstructed.hands[seat]) {
          expect(card.id.startsWith('__placeholder-')).toBe(true);
        }
      }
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

  describe('reconstructStateFromSpectatorView', () => {
    it('all seat hands become placeholder arrays of the right length', () => {
      const { hand } = fixtureHand();
      const view = projectForSpectator(hand);
      const r = reconstructStateFromSpectatorView(view);
      for (const seat of [0, 1, 2, 3] as const) {
        expect(r.hands[seat].length).toBe(hand.hands[seat].length);
        for (const card of r.hands[seat]) {
          expect(card.id.startsWith('__placeholder-')).toBe(true);
        }
      }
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
