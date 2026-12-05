// Determinization: hand-size preservation, void respect and specials when the
// search bots sample the unseen cards.
import { describe, expect, it } from 'vitest';
import type { Card, HandState, SeatIndex } from '../src/core/types.js';
import { determinize } from '../src/modules/determinize.js';
import { mulberry32 } from '../src/modules/prng.js';
import { hearts, sloppySeconds, wizard } from '../src/games/index.js';
import { buildDeck } from '../src/modules/deck.js';
import { card, playingState } from './fixtures.js';

function withCompletedTricks(
  hand: readonly Card[],
  oppCount: number,
  completedTricks: HandState['completedTricks'],
  trumpSuit: Card['suit'] | null = null,
): HandState {
  return {
    ...playingState({
      hand,
      oppHandSizes: [hand.length, oppCount, oppCount, oppCount],
      trumpSuit,
    }),
    completedTricks,
  };
}

describe('determinize: hand sizes', () => {
  it('preserves perspective hand and fills opponents to their target sizes', () => {
    const deck = buildDeck(sloppySeconds.deck);
    const myHand = deck.slice(0, 13);
    const state = playingState({
      hand: myHand,
      oppHandSizes: [13, 13, 13, 13],
    });
    const det = determinize(sloppySeconds, state, 0 as SeatIndex, mulberry32(1));
    expect(det.hands[0]).toHaveLength(13);
    expect(det.hands[1]).toHaveLength(13);
    expect(det.hands[2]).toHaveLength(13);
    expect(det.hands[3]).toHaveLength(13);
  });

  it('opponents never share cards with perspective', () => {
    const deck = buildDeck(sloppySeconds.deck);
    const myHand = deck.slice(0, 13);
    const state = playingState({
      hand: myHand,
      oppHandSizes: [13, 13, 13, 13],
    });
    const det = determinize(sloppySeconds, state, 0 as SeatIndex, mulberry32(2));
    const myIds = new Set(myHand.map((c) => c.id));
    for (const seat of [1, 2, 3] as const) {
      for (const c of det.hands[seat]) {
        expect(myIds.has(c.id)).toBe(false);
      }
    }
  });

  it('all 52 cards accounted for across the four hands', () => {
    const deck = buildDeck(sloppySeconds.deck);
    const myHand = deck.slice(0, 13);
    const state = playingState({
      hand: myHand,
      oppHandSizes: [13, 13, 13, 13],
    });
    const det = determinize(sloppySeconds, state, 0 as SeatIndex, mulberry32(3));
    const allIds = new Set<string>();
    for (const h of det.hands) for (const c of h) allIds.add(c.id);
    expect(allIds.size).toBe(52);
  });
});

describe('determinize: void respect', () => {
  it('does not deal voided suits to opponents (with inferred voids)', () => {
    const deck = buildDeck(sloppySeconds.deck);
    const myHand = deck.slice(0, 12);
    const completedTricks: HandState['completedTricks'] = [
      {
        plays: [
          { seat: 0 as SeatIndex, card: card('hearts', 5) },
          { seat: 1 as SeatIndex, card: card('clubs', 4) },
          { seat: 2 as SeatIndex, card: card('hearts', 14) },
          { seat: 3 as SeatIndex, card: card('hearts', 9) },
        ],
        leadSuit: 'hearts',
        trumpSuit: null,
        winner: 2 as SeatIndex,
      },
    ];
    const state: HandState = {
      ...withCompletedTricks(myHand, 12, completedTricks),
      wonCards: [[], [], [card('hearts', 5), card('clubs', 4), card('hearts', 14), card('hearts', 9)], []],
    };
    const det = determinize(sloppySeconds, state, 0 as SeatIndex, mulberry32(7));
    expect(det.hands[1].some((c) => c.suit === 'hearts')).toBe(false);
  });
});

describe('determinize: Wizard specials', () => {
  it('handles Wizard deck (60 cards) without throwing on specials', () => {
    const deck = buildDeck(wizard.deck);
    const myHand = deck.slice(0, 7);
    const state = playingState({
      hand: myHand,
      oppHandSizes: [7, 7, 7, 7],
      trumpSuit: 'spades',
    });
    const det = determinize(wizard, state, 0 as SeatIndex, mulberry32(13));
    let total = 0;
    for (const h of det.hands) total += h.length;
    expect(total).toBe(28);
  });
});

describe('determinize: Hearts pre-pass', () => {
  it('handles Hearts hand in passing phase', () => {
    const deck = buildDeck(hearts.deck);
    const myHand = deck.slice(0, 13);
    const base = playingState({
      hand: myHand,
      oppHandSizes: [13, 13, 13, 13],
    });
    const state: HandState = {
      ...base,
      phase: {
        kind: 'passing',
        pass: { direction: 'left', selections: [null, null, null, null] },
      },
    };
    const det = determinize(hearts, state, 0 as SeatIndex, mulberry32(101));
    expect(det.hands[0]).toHaveLength(13);
    expect(det.hands[1]).toHaveLength(13);
  });
});

describe('determinize: Whist flipped trump', () => {
  it('seats the flipped card with the dealer when perspective is not dealer', async () => {
    const { dealHand, makeMatch } = await import('../src/core/engine.js');
    const { whist } = await import('../src/games/index.js');
    // Arrange dealer=1 so perspective=0 != dealer.
    const base = makeMatch(whist);
    const match = { ...base, handNumber: 4, dealer: 0 as SeatIndex };
    const state = dealHand(whist, match, mulberry32(42));
    expect(state.dealer).toBe(1);
    const flipped = state.trump.flippedCard;
    expect(flipped).toBeDefined();
    expect(state.hands[1].some((c) => c.id === flipped!.id)).toBe(true);
    // Determinizations from seat 0 must give the dealer the flipped card.
    for (let i = 0; i < 20; i++) {
      const det = determinize(whist, state, 0 as SeatIndex, mulberry32(100 + i));
      expect(det.hands[1].some((c) => c.id === flipped!.id)).toBe(true);
      // And the flipped card must not also be in seat 0's hand.
      expect(det.hands[0].some((c) => c.id === flipped!.id)).toBe(false);
      // Hand sizes preserved.
      expect(det.hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    }
  });

  it('keeps the flipped card in our hand when perspective IS dealer', async () => {
    const { dealHand, makeMatch } = await import('../src/core/engine.js');
    const { whist } = await import('../src/games/index.js');
    // Arrange dealer=0 so perspective=0 == dealer.
    const base = makeMatch(whist);
    const match = { ...base, handNumber: 4, dealer: 3 as SeatIndex };
    const state = dealHand(whist, match, mulberry32(13));
    expect(state.dealer).toBe(0);
    const flipped = state.trump.flippedCard;
    expect(flipped).toBeDefined();
    expect(state.hands[0].some((c) => c.id === flipped!.id)).toBe(true);
    const det = determinize(whist, state, 0 as SeatIndex, mulberry32(7));
    expect(det.hands[0].some((c) => c.id === flipped!.id)).toBe(true);
    // Opponents must NOT have the flipped card.
    for (const s of [1, 2, 3] as const) {
      expect(det.hands[s].some((c) => c.id === flipped!.id)).toBe(false);
    }
  });
});

describe('determinize: Whist flipped trump over a reconstructed wire view (K5)', async () => {
  const { applyMove, dealHand, makeMatch } = await import('../src/core/engine.js');
  const { whist, diminishingWhist: dw } = await import('../src/games/index.js');
  const { withHouseRules } = await import('../src/sim/runner.js');
  // Diminishing Whist turns its trump from the stock by default; its
  // dealer-keeps-trump house rule is the Whist-family path this test covers.
  const diminishingWhist = withHouseRules(dw, { dealerKeepsTrump: true });
  const { projectHandFor } = await import('../src/wire/view.js');
  const { reconstructStateFromPlayerView } = await import('../src/wire/reconstruct.js');
  const roundTrip = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;

  for (const def of [whist, diminishingWhist]) {
    for (const dealer of [0, 1, 2, 3] as const) {
      it(`${def.id}, dealer ${dealer}: every seat's wire-fed sample seats the flipped card with the dealer`, () => {
        // Past the first hand the dealer rotates left from `match.dealer`.
        const match = { ...makeMatch(def), handNumber: 1, dealer: ((dealer + 3) % 4) as SeatIndex };
        const state = dealHand(def, match, mulberry32(500 + dealer));
        expect(state.dealer).toBe(dealer);
        const flipped = state.trump.flippedCard!;
        expect(state.trump.flippedCardHolder).toBe(dealer);
        for (const seat of [0, 1, 2, 3] as const) {
          const view = roundTrip(projectHandFor(state, seat));
          expect(view.trump.flippedCardHolder).toBe(dealer);
          const rebuilt = reconstructStateFromPlayerView(view);
          for (let i = 0; i < 10; i++) {
            const det = determinize(def, rebuilt, seat, mulberry32(900 + 10 * seat + i));
            expect(det.hands[dealer].some((c) => c.id === flipped.id)).toBe(true);
            expect(det.hands.map((h) => h.length)).toEqual(state.hands.map((h) => h.length));
            const ids = det.hands.flat().map((c) => c.id);
            expect(new Set(ids).size).toBe(ids.length);
            expect(ids.some((id) => id.startsWith('__placeholder'))).toBe(false);
          }
        }
      });
    }
  }

  it('once the dealer has played the flipped card, samples no longer seat it anywhere', () => {
    const match = { ...makeMatch(whist), handNumber: 1, dealer: 3 as SeatIndex };
    let state = dealHand(whist, match, mulberry32(77));
    const dealer = state.dealer;
    const flipped = state.trump.flippedCard!;
    // Play the hand forward until the dealer plays the flipped card.
    let guard = 60;
    while (guard-- > 0 && state.phase.kind === 'playing') {
      const turn = state.phase.currentPlayer;
      const legal = whist.legalMoves(state, turn);
      const card =
        turn === dealer ? (legal.find((c) => c.id === flipped.id) ?? legal[0]!) : legal[0]!;
      state = applyMove(whist, state, { kind: 'play', seat: turn, card });
      if (card.id === flipped.id) break;
    }
    expect(state.hands[dealer].some((c) => c.id === flipped.id)).toBe(false);
    const seat = ((dealer + 1) % 4) as SeatIndex;
    const rebuilt = reconstructStateFromPlayerView(roundTrip(projectHandFor(state, seat)));
    const det = determinize(whist, rebuilt, seat, mulberry32(5));
    expect(det.hands.flat().some((c) => c.id === flipped.id)).toBe(false);
    expect(det.hands.map((h) => h.length)).toEqual(state.hands.map((h) => h.length));
  });
});

describe('determinize: failure counter', () => {
  it('exposes a monotonic counter that resets cleanly', async () => {
    const { getDeterminizeFailures, resetDeterminizeFailures } = await import(
      '../src/modules/determinize.js'
    );
    resetDeterminizeFailures();
    expect(getDeterminizeFailures()).toBe(0);
    const deck = buildDeck(sloppySeconds.deck);
    determinize(
      sloppySeconds,
      playingState({ hand: deck.slice(0, 13) }),
      0 as SeatIndex,
      mulberry32(7),
    );
    expect(getDeterminizeFailures()).toBeGreaterThanOrEqual(0);
    resetDeterminizeFailures();
    expect(getDeterminizeFailures()).toBe(0);
  });

  it('increments + throws on an infeasible CSP (all opponents void in every suit)', async () => {
    // Construct a state where memory inference forces every opponent void in
    // every standard suit by stitching together four completed tricks: each
    // trick led by seat 0 in a different suit, with seats 1/2/3 sloughing
    // off-suit. computeTableMemory will then mark all three opponents void in
    // all four suits, leaving zero legal cards for them in the determinized
    // world — the constraint deal is unsatisfiable.
    const { getDeterminizeFailures, resetDeterminizeFailures, determinize: det } =
      await import('../src/modules/determinize.js');
    const myHand: Card[] = [card('clubs', 2), card('diamonds', 2), card('hearts', 2), card('spades', 2)];
    const tricksByLead: Array<{ lead: 'clubs' | 'diamonds' | 'hearts' | 'spades'; cards: readonly [Card, Card, Card, Card] }> = [
      { lead: 'clubs',    cards: [card('clubs', 3, 't0a'),    card('diamonds', 3, 't0b'), card('hearts', 3, 't0c'),   card('spades', 3, 't0d')] },
      { lead: 'diamonds', cards: [card('diamonds', 4, 't1a'), card('hearts', 4, 't1b'),   card('spades', 4, 't1c'),   card('clubs', 4, 't1d')] },
      { lead: 'hearts',   cards: [card('hearts', 5, 't2a'),   card('spades', 5, 't2b'),   card('clubs', 5, 't2c'),    card('diamonds', 5, 't2d')] },
      { lead: 'spades',   cards: [card('spades', 6, 't3a'),   card('clubs', 6, 't3b'),    card('diamonds', 6, 't3c'), card('hearts', 6, 't3d')] },
    ];
    const completedTricks: HandState['completedTricks'] = tricksByLead.map(({ lead, cards }) => ({
      plays: [
        { seat: 0 as SeatIndex, card: cards[0] },
        { seat: 1 as SeatIndex, card: cards[1] },
        { seat: 2 as SeatIndex, card: cards[2] },
        { seat: 3 as SeatIndex, card: cards[3] },
      ],
      leadSuit: lead,
      trumpSuit: null,
      winner: 0 as SeatIndex,
    }));
    const state: HandState = {
      ...playingState({ hand: myHand, oppHandSizes: [4, 9, 9, 9] }),
      completedTricks,
    };

    resetDeterminizeFailures();
    expect(() => det(sloppySeconds, state, 0 as SeatIndex, mulberry32(7))).toThrow(/infeasible/);
    expect(getDeterminizeFailures()).toBe(1);
    // Multiple calls accumulate.
    expect(() => det(sloppySeconds, state, 0 as SeatIndex, mulberry32(11))).toThrow(/infeasible/);
    expect(getDeterminizeFailures()).toBe(2);
  });
});

describe('determinize: passing phase with committed selections', () => {
  // Regression: passing is simultaneous-commit but bot drivers commit
  // sequentially, so a later seat determinizes a state that already carries
  // earlier seats' committed selections — card objects from their REAL
  // hands. Carrying those into the sampled world corrupted the eventual
  // performPassSwap (wrong hand sizes, duplicate card ids) in ~59/60 worlds,
  // silently starving the Forecaster's pass optimizer of samples. Resampled
  // seats' selections must reset to null; the perspective's own stays.
  it('resets other seats’ committed pass selections; swap stays conservation-clean', async () => {
    const { applyMove, dealHand, makeMatch } = await import('../src/core/engine.js');
    const match = makeMatch(hearts);
    let state = dealHand(hearts, match, mulberry32(42));
    if (state.phase.kind !== 'passing') throw new Error('expected passing');

    // Seat 0 commits its pass first (as the sequential drivers do).
    const sel0 = state.hands[0].slice(0, 3);
    state = applyMove(hearts, state, { kind: 'passSelect', seat: 0 as SeatIndex, cards: sel0 });
    if (state.phase.kind !== 'passing') throw new Error('expected passing');
    expect(state.phase.pass.selections[0]).not.toBeNull();

    // Seat 1 determinizes: seat 0's selection must be gone, seat 1's hand kept.
    let det = determinize(hearts, state, 1 as SeatIndex, mulberry32(7));
    if (det.phase.kind !== 'passing') throw new Error('expected passing');
    expect(det.phase.pass.selections[0]).toBeNull();

    // Completing the pass in the sampled world conserves all 52 cards.
    det = applyMove(hearts, det, { kind: 'passSelect', seat: 1 as SeatIndex, cards: det.hands[1].slice(0, 3) });
    while (det.phase.kind === 'passing') {
      const next = det.phase.pass.selections.findIndex((s) => s === null);
      if (next < 0) break;
      const seat = next as SeatIndex;
      det = applyMove(hearts, det, { kind: 'passSelect', seat, cards: det.hands[seat].slice(0, 3) });
    }
    const sizes = det.hands.map((h) => h.length);
    const all = det.hands.flat().map((c) => c.id);
    expect(sizes).toEqual([13, 13, 13, 13]);
    expect(new Set(all).size).toBe(all.length);
  });

  it('keeps the perspective seat’s own committed selection', async () => {
    const { applyMove, dealHand, makeMatch } = await import('../src/core/engine.js');
    let state = dealHand(hearts, makeMatch(hearts), mulberry32(9));
    if (state.phase.kind !== 'passing') throw new Error('expected passing');
    const sel0 = state.hands[0].slice(0, 3);
    state = applyMove(hearts, state, { kind: 'passSelect', seat: 0 as SeatIndex, cards: sel0 });

    const det = determinize(hearts, state, 0 as SeatIndex, mulberry32(11));
    if (det.phase.kind !== 'passing') throw new Error('expected passing');
    expect(det.phase.pass.selections[0]).toEqual(sel0);
  });
});
