import { describe, expect, it } from 'vitest';
import type { Card, HandState, SeatIndex } from '../src/core/types.js';
import { determinize } from '../src/modules/determinize.js';
import { mulberry32 } from '../src/modules/prng.js';
import { hearts, sloppySeconds, wizard } from '../src/games/index.js';
import { buildDeck } from '../src/modules/deck.js';

const card = (suit: Card['suit'], rank: number, idSuffix = ''): Card => ({
  suit,
  rank,
  id: `${suit}-${rank}${idSuffix}`,
});

function freshHand(opts: {
  hand: readonly Card[];
  oppCounts: [number, number, number];
  completedTricks?: HandState['completedTricks'];
  trumpSuit?: Card['suit'] | null;
}): HandState {
  return {
    handNumber: 1,
    dealer: 0 as SeatIndex,
    hands: [opts.hand, Array(opts.oppCounts[0]).fill(null), Array(opts.oppCounts[1]).fill(null), Array(opts.oppCounts[2]).fill(null)] as unknown as readonly (readonly Card[])[],
    wonCards: [[], [], [], []],
    trump: { suit: opts.trumpSuit ?? null, ineligible: null },
    breakStatus: {},
    completedTricks: opts.completedTricks ?? [],
    bids: [null, null, null, null],
    phase: {
      kind: 'playing',
      trick: { leadSuit: null, plays: [] },
      currentPlayer: 0 as SeatIndex,
      tricksPlayed: opts.completedTricks?.length ?? 0,
    },
  };
}

describe('determinize: hand sizes', () => {
  it('preserves perspective hand and fills opponents to their target sizes', () => {
    const deck = buildDeck(sloppySeconds.deck);
    const myHand = deck.slice(0, 13);
    const state = freshHand({
      hand: myHand,
      oppCounts: [13, 13, 13],
    });
    const rng = mulberry32(1);
    const det = determinize(sloppySeconds, state, 0 as SeatIndex, rng);
    expect(det.hands[0]).toHaveLength(13);
    expect(det.hands[1]).toHaveLength(13);
    expect(det.hands[2]).toHaveLength(13);
    expect(det.hands[3]).toHaveLength(13);
  });

  it('opponents never share cards with perspective', () => {
    const deck = buildDeck(sloppySeconds.deck);
    const myHand = deck.slice(0, 13);
    const state = freshHand({ hand: myHand, oppCounts: [13, 13, 13] });
    const det = determinize(sloppySeconds, state, 0 as SeatIndex, mulberry32(2));
    const myIds = new Set(myHand.map((c) => c.id));
    for (const seat of [1, 2, 3] as const) {
      for (const c of det.hands[seat] ?? []) {
        expect(myIds.has(c.id)).toBe(false);
      }
    }
  });

  it('all 52 cards accounted for across the four hands', () => {
    const deck = buildDeck(sloppySeconds.deck);
    const myHand = deck.slice(0, 13);
    const state = freshHand({ hand: myHand, oppCounts: [13, 13, 13] });
    const det = determinize(sloppySeconds, state, 0 as SeatIndex, mulberry32(3));
    const allIds = new Set<string>();
    for (const h of det.hands) for (const c of h) allIds.add(c.id);
    expect(allIds.size).toBe(52);
  });
});

describe('determinize: void respect', () => {
  it('does not deal voided suits to opponents (with inferred voids)', () => {
    const deck = buildDeck(sloppySeconds.deck);
    const myHand = deck.slice(0, 12); // 12 cards left; one trick has played
    // Set up: seat 1 played off-suit when hearts was led → void in hearts.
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
      ...freshHand({ hand: myHand, oppCounts: [12, 12, 12], completedTricks }),
      wonCards: [[], [], [card('hearts', 5), card('clubs', 4), card('hearts', 14), card('hearts', 9)], []],
    };
    const rng = mulberry32(7);
    const det = determinize(sloppySeconds, state, 0 as SeatIndex, rng);
    // Seat 1 is void in hearts → no hearts dealt to seat 1.
    expect((det.hands[1] ?? []).some((c) => c.suit === 'hearts')).toBe(false);
  });
});

describe('determinize: Wizard specials', () => {
  it('handles Wizard deck (60 cards) without throwing on specials', () => {
    const deck = buildDeck(wizard.deck);
    const myHand = deck.slice(0, 7);
    const state = freshHand({ hand: myHand, oppCounts: [7, 7, 7], trumpSuit: 'spades' });
    const det = determinize(wizard, state, 0 as SeatIndex, mulberry32(13));
    // Sum of all hand sizes plus the 4 won (0 here) plus 4×7=28 = 28 cards.
    // Determinize fills opponents to 7×3=21 + my 7 = 28 cards distributed.
    // Remaining 32 cards = the undealt pile (including the trump-flipped card).
    let total = 0;
    for (const h of det.hands) total += h.length;
    expect(total).toBe(28);
  });
});

describe('determinize: Hearts pre-pass', () => {
  it('handles Hearts hand in passing phase', () => {
    const deck = buildDeck(hearts.deck);
    const myHand = deck.slice(0, 13);
    const state: HandState = {
      ...freshHand({ hand: myHand, oppCounts: [13, 13, 13] }),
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
