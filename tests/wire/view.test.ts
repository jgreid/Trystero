// PlayerView projection tests.
//
// The projection MUST hide opponents' hand contents while preserving public
// state. These tests pin down the trust boundary.

import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, makeMatch } from '../../src/core/engine.js';
import { determinize } from '../../src/modules/determinize.js';
import { reconstructStateFromPlayerView } from '../../src/wire/reconstruct.js';
import { mulberry32 } from '../../src/modules/prng.js';
import {
  hearts,
  sloppySeconds,
  whist,
} from '../../src/games/index.js';
import { projectForSpectator, projectHandFor, projectMatch } from '../../src/wire/view.js';
import type { SeatIndex } from '../../src/core/types.js';

describe('projectHandFor: hides opponents', () => {
  it('reveals only the perspective seat\'s hand', () => {
    const state = dealHand(whist, makeMatch(whist), mulberry32(1));
    const view = projectHandFor(state, 2 as SeatIndex);
    expect(view.seat).toBe(2);
    expect(view.hand).toEqual(state.hands[2]);
    // The view doesn't have a `hands[opp]` field — only `handSizes`.
    expect(view.handSizes).toEqual([13, 13, 13, 13]);
  });

  it('reveals card counts for every seat', () => {
    const state = dealHand(sloppySeconds, makeMatch(sloppySeconds), mulberry32(2));
    const view = projectHandFor(state, 0 as SeatIndex);
    expect(view.handSizes.reduce((a, b) => a + b, 0)).toBe(52);
  });

  it('preserves trump, completedTricks, bids', () => {
    const state = dealHand(whist, makeMatch(whist), mulberry32(3));
    const view = projectHandFor(state, 0 as SeatIndex);
    expect(view.trump).toEqual(state.trump);
    expect(view.completedTricks).toEqual(state.completedTricks);
    expect(view.bids).toEqual(state.bids);
  });
});

describe('projectHandFor: passing phase', () => {
  it('reveals own selection in full; masks others as awaiting/committed', () => {
    const state = dealHand(hearts, makeMatch(hearts), mulberry32(4));
    expect(state.phase.kind).toBe('passing');
    if (state.phase.kind !== 'passing') return;

    // Pre-selection: everyone awaiting.
    {
      const view = projectHandFor(state, 0 as SeatIndex);
      if (view.phase.kind !== 'passing') throw new Error('expected passing');
      expect(view.phase.selections[0]).toEqual({ state: 'awaiting' });
      expect(view.phase.selections[1]).toEqual({ state: 'awaiting' });
    }

    // After seat 1 commits, seat 0's view sees seat 1 as 'committed' (not the cards).
    const seat1Pass = state.hands[1].slice(0, 3);
    const newSelections: typeof state.phase.pass.selections = [
      null, seat1Pass, null, null,
    ];
    const after: typeof state = {
      ...state,
      phase: {
        kind: 'passing',
        pass: { ...state.phase.pass, selections: newSelections },
      },
    };

    const view = projectHandFor(after, 0 as SeatIndex);
    if (view.phase.kind !== 'passing') throw new Error('expected passing');
    expect(view.phase.selections[1]).toEqual({ state: 'committed' });
    // The actual cards are NOT in the view.
    const serialized = JSON.stringify(view.phase.selections[1]);
    for (const card of seat1Pass) {
      expect(serialized.includes(card.id)).toBe(false);
    }
  });

  it('seat 1 sees its own selection in full when committed', () => {
    const state = dealHand(hearts, makeMatch(hearts), mulberry32(5));
    if (state.phase.kind !== 'passing') return;
    const seat1Pass = state.hands[1].slice(0, 3);
    const after: typeof state = {
      ...state,
      phase: {
        kind: 'passing',
        pass: { ...state.phase.pass, selections: [null, seat1Pass, null, null] },
      },
    };
    const view = projectHandFor(after, 1 as SeatIndex);
    if (view.phase.kind !== 'passing') throw new Error('expected passing');
    expect(view.phase.selections[1]).toEqual({ state: 'visible', cards: seat1Pass });
  });
});

describe('projectForSpectator: read-only view', () => {
  it('emits a spectator-kinded view with no hand field', () => {
    const state = dealHand(whist, makeMatch(whist), mulberry32(11));
    const view = projectForSpectator(state);
    expect(view.kind).toBe('spectator');
    expect('hand' in view).toBe(false);
    expect('seat' in view).toBe(false);
    expect(view.handSizes).toEqual([13, 13, 13, 13]);
  });

  it('preserves trump, completed tricks, bids, breakStatus', () => {
    const state = dealHand(whist, makeMatch(whist), mulberry32(12));
    const view = projectForSpectator(state);
    expect(view.trump).toEqual(state.trump);
    expect(view.completedTricks).toEqual(state.completedTricks);
    expect(view.bids).toEqual(state.bids);
    expect(view.breakStatus).toEqual(state.breakStatus);
  });

  it('masks every passing selection — never reveals card contents', () => {
    const state = dealHand(hearts, makeMatch(hearts), mulberry32(13));
    if (state.phase.kind !== 'passing') return;
    const seat0Pass = state.hands[0].slice(0, 3);
    const seat2Pass = state.hands[2].slice(0, 3);
    const after: typeof state = {
      ...state,
      phase: {
        kind: 'passing',
        pass: {
          ...state.phase.pass,
          selections: [seat0Pass, null, seat2Pass, null],
        },
      },
    };
    const view = projectForSpectator(after);
    if (view.phase.kind !== 'passing') throw new Error('expected passing');
    expect(view.phase.selections[0].state).toBe('committed');
    expect(view.phase.selections[1].state).toBe('awaiting');
    expect(view.phase.selections[2].state).toBe('committed');
    expect(view.phase.selections[3].state).toBe('awaiting');
    const serialized = JSON.stringify(view.phase.selections);
    for (const card of [...seat0Pass, ...seat2Pass]) {
      expect(serialized.includes(card.id)).toBe(false);
    }
  });
});

describe('projectMatch: public match view', () => {
  it('preserves all match fields verbatim', () => {
    const match = makeMatch(sloppySeconds);
    const view = projectMatch(match);
    expect(view).toEqual({
      defId: match.defId,
      targetScore: match.targetScore,
      cumulativeScores: match.cumulativeScores,
      handNumber: match.handNumber,
      dealer: match.dealer,
      winners: match.winners,
      // Sloppy Seconds declares a house rule, so the match carries its rules.
      houseRules: match.houseRules,
    });
  });

  it('omits aux when absent and carries it (Spades bags) when present', () => {
    const plain = projectMatch(makeMatch(sloppySeconds));
    expect('aux' in plain).toBe(false);

    const withBags = projectMatch({ ...makeMatch(sloppySeconds), aux: { bags: [3, 7] } });
    expect(withBags.aux).toEqual({ bags: [3, 7] });
  });
});

describe("the viewer's own Hearts pass (C9)", () => {
  // A Hearts hand just after the pass swap: every seat passed its first three cards.
  function afterPass() {
    let s = dealHand(hearts, makeMatch(hearts), mulberry32(12));
    for (const seat of [0, 1, 2, 3] as const) {
      s = applyMove(hearts, s, { kind: 'passSelect', seat, cards: s.hands[seat].slice(0, 3) });
    }
    expect(s.phase.kind).toBe('playing');
    expect(s.passLog).toBeDefined();
    return s;
  }

  it("each seat sees its own pass and nobody else's; spectators see none", () => {
    const s = afterPass();
    for (const seat of [0, 1, 2, 3] as const) {
      const view = projectHandFor(s, seat);
      expect(view.ownPass).toEqual(s.passLog![seat]);
      // No other seat's pass is in the view anywhere.
      const text = JSON.stringify(view);
      for (const other of [0, 1, 2, 3] as const) {
        if (other === seat) continue;
        const theirs = s.passLog![other]!;
        const received = theirs.to === seat; // the viewer holds those cards now: already in its hand
        if (!received) for (const c of theirs.cards) {
          if (s.hands[seat].some((h) => h.id === c.id)) continue;
          expect(text.includes(`"${c.id}"`)).toBe(false);
        }
      }
    }
    expect('ownPass' in projectForSpectator(s)).toBe(false);
    // Before the swap there is nothing to project.
    const dealt = dealHand(hearts, makeMatch(hearts), mulberry32(12));
    expect('ownPass' in projectHandFor(dealt, 0)).toBe(false);
  });

  it("a remote bot's determinization seats the cards it passed with their recipient", () => {
    const s = afterPass();
    const seat = 0 as SeatIndex;
    const rebuilt = reconstructStateFromPlayerView(projectHandFor(s, seat));
    expect(rebuilt.passLog?.[seat]).toEqual(s.passLog![seat]);
    expect(rebuilt.passLog?.filter((p) => p !== null)).toHaveLength(1);
    const { to, cards } = s.passLog![seat]!;
    for (let i = 0; i < 20; i++) {
      const world = determinize(hearts, rebuilt, seat, mulberry32(100 + i));
      for (const c of cards) expect(world.hands[to].some((h) => h.id === c.id)).toBe(true);
    }
  });
});
