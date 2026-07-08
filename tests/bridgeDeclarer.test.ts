// Bridge declarer trump management. The declarer/dummy on lead should pull the
// defenders' trumps when it has control, but not when the short trump hand has a
// ruffing value, and never in notrump.

import { describe, expect, it } from 'vitest';
import { chooseDeclarerLead, chooseDeclarerFollow } from '../src/bots/bridgeDeclarer.js';
import { BRIDGE_PARTNERSHIPS } from '../src/games/bridge.js';
import type { Card, CompletedTrick, Contract, HandState, Strain, StandardSuit, SeatIndex } from '../src/core/types.js';

function h(clubs: number[], diamonds: number[], hearts: number[], spades: number[]): Card[] {
  const out: Card[] = [];
  const add = (suit: StandardSuit, ranks: number[]): void => {
    for (const r of ranks) out.push({ suit, rank: r, id: `${suit}-${r}` });
  };
  add('clubs', clubs); add('diamonds', diamonds); add('hearts', hearts); add('spades', spades);
  return out;
}

/** Declarer = seat 0, dummy = seat 2, on lead as declarer, suit/NT per `strain`. */
function declLead(opts: { decl: Card[]; dummy: Card[]; strain: Strain }): Card | null {
  const contract: Contract = { level: 4, strain: opts.strain, doubling: 'none', declarer: 0 as SeatIndex, dummy: 2 as SeatIndex };
  const state = {
    handNumber: 1,
    dealer: 0 as SeatIndex,
    hands: [opts.decl, [], opts.dummy, []],
    wonCards: [[], [], [], []],
    trump: { suit: opts.strain === 'notrump' ? null : (opts.strain as StandardSuit), ineligible: null },
    breakStatus: {},
    completedTricks: [],
    bids: [null, null, null, null],
    contract,
    phase: { kind: 'playing', trick: { leadSuit: null, plays: [] }, currentPlayer: 0 as SeatIndex, tricksPlayed: 0 },
  } as unknown as HandState;
  return chooseDeclarerLead(state, 0 as SeatIndex, opts.decl, BRIDGE_PARTNERSHIPS);
}

describe('bridge declarer: trump management', () => {
  it('draws trumps (highest) with a big trump fit and no ruffing value', () => {
    const decl = h([10, 8, 4], [13, 6], [14, 7, 3], [14, 13, 12, 11, 5]); // 5 trumps, no short side suit
    const dummy = h([9, 5, 3], [9, 4, 2], [8, 5, 2], [9, 7, 4, 2]);        // 4 trumps, flat → 9 total, opps 4
    const c = declLead({ decl, dummy, strain: 'spades' });
    expect(c).toMatchObject({ suit: 'spades', rank: 14 });
  });

  it('does not draw without trump control', () => {
    const decl = h([14, 10, 8, 4], [13, 6, 5], [14, 7, 3], [14, 5]);  // only 2 trumps
    const dummy = h([9, 5, 3], [9, 4, 2], [8, 5, 2], [9, 4]);          // 2 trumps → 4 ours, 9 opps
    expect(declLead({ decl, dummy, strain: 'spades' })).toBeNull();
  });

  it('does not draw when the short trump hand has a ruffing value', () => {
    const decl = h([10, 4], [13, 6], [14, 7, 3], [14, 13, 12, 11, 6, 5]); // 6 trumps
    const dummy = h([10, 9, 5, 3, 2], [9, 6, 4, 2], [8], [9, 7, 4]);       // 3 trumps + a stiff heart → ruff value
    expect(declLead({ decl, dummy, strain: 'spades' })).toBeNull();
  });

  it('never "draws trumps" in notrump', () => {
    const decl = h([10, 8, 4], [13, 6], [14, 7, 3], [14, 13, 12, 11, 5]);
    const dummy = h([9, 5, 3], [9, 4, 2], [8, 5, 2], [9, 7, 4, 2]);
    expect(declLead({ decl, dummy, strain: 'notrump' })).toBeNull();
  });
});

// ─── Notrump hold-up (rule of seven) ──────────────────────────────────────────

const heart = (rank: number): Card => ({ suit: 'hearts', rank, id: `hearts-${rank}` });
const heartTrickLedBy = (seat: SeatIndex, plays?: { seat: SeatIndex; card: Card }[]): CompletedTrick =>
  ({ plays: plays ?? [{ seat, card: heart(2) }], leadSuit: 'hearts', trumpSuit: null, winner: 0 as SeatIndex });

/** Declarer (seat 0) follows a heart led by defender seat 3, in the given strain. */
function declFollow(opts: { decl: Card[]; dummyHearts: number[]; strain: Strain; rounds?: number; declRounds?: number; leader?: SeatIndex }): Card | null {
  const contract: Contract = { level: opts.strain === 'notrump' ? 3 : 4, strain: opts.strain, doubling: 'none', declarer: 0 as SeatIndex, dummy: 2 as SeatIndex };
  const dummy = opts.dummyHearts.map(heart);
  const completedTricks = [
    ...Array.from({ length: opts.declRounds ?? 0 }, () => heartTrickLedBy(0 as SeatIndex)), // declarer-led
    ...Array.from({ length: opts.rounds ?? 0 }, () => heartTrickLedBy(1 as SeatIndex)),      // defender-led
  ];
  const state = {
    handNumber: 1, dealer: 0 as SeatIndex, hands: [opts.decl, [], dummy, []], wonCards: [[], [], [], []],
    trump: { suit: opts.strain === 'notrump' ? null : (opts.strain as StandardSuit), ineligible: null }, breakStatus: {},
    completedTricks,
    bids: [null, null, null, null], contract,
    phase: {
      kind: 'playing',
      trick: { leadSuit: 'hearts' as StandardSuit, plays: [{ seat: (opts.leader ?? 3) as SeatIndex, card: heart(6) }] },
      currentPlayer: 0 as SeatIndex,
      tricksPlayed: completedTricks.length,
    },
  } as unknown as HandState;
  return chooseDeclarerFollow(state, 0 as SeatIndex, opts.decl, BRIDGE_PARTNERSHIPS);
}

describe('bridge declarer: notrump hold-up (rule of seven)', () => {
  it('ducks with a lone ace on the first round (combined 5 → hold up twice)', () => {
    const decl = h([10, 8, 4], [13, 6, 2], [14, 5, 3], [9, 7]); // ♥ A 5 3
    expect(declFollow({ decl, dummyHearts: [7, 4], strain: 'notrump' })).toMatchObject({ suit: 'hearts', rank: 3 });
  });

  it('takes the ace once the hold-up count is used up', () => {
    const decl = h([10, 8, 4], [13, 6, 2], [14, 5, 3], [9, 7]);
    // combined 5 → hold up 2; two heart rounds already played → win now.
    expect(declFollow({ decl, dummyHearts: [7, 4], strain: 'notrump', rounds: 2 })).toBeNull();
  });

  it('does not hold up with a second stopper (a king in the combined holding)', () => {
    const decl = h([10, 8, 4], [13, 6, 2], [14, 5, 3], [9, 7]);
    expect(declFollow({ decl, dummyHearts: [13, 4], strain: 'notrump' })).toBeNull(); // ♥K in dummy
  });

  it('does not hold up in a suit contract', () => {
    const decl = h([10, 8, 4], [13, 6, 2], [14, 5, 3], [9, 7]);
    expect(declFollow({ decl, dummyHearts: [7, 4], strain: 'spades' })).toBeNull();
  });

  it('does not hold up when partner (declarer side) led the suit', () => {
    const decl = h([10, 8, 4], [13, 6, 2], [14, 5, 3], [9, 7]);
    expect(declFollow({ decl, dummyHearts: [7, 4], strain: 'notrump', leader: 2 as SeatIndex })).toBeNull();
  });

  it('counts only defender-led rounds toward the hold-up (a declarer-led round does not consume one)', () => {
    const decl = h([10, 8, 4], [13, 6, 2], [14, 5, 3], [9, 7]);
    // Current combined 5 + the heart declarer contributed to the declarer-led
    // round = original 6 → hold up once. Zero DEFENDER-led rounds so far, so we
    // must still duck; a buggy counter that consumed the declarer-led round
    // (roundsPlayed = 1 ≥ 1) would take the ace here.
    expect(declFollow({ decl, dummyHearts: [7, 4], strain: 'notrump', declRounds: 1 }))
      .toMatchObject({ suit: 'hearts', rank: 3 });
  });

  it('takes the ace on schedule when past rounds depleted the combined holding', () => {
    // A54 opposite 763: original combined 6 → rule of seven says duck exactly
    // once. After one real defender-led round (declarer played the 4, dummy the
    // 3), the hands are A5 / 76. The old code recomputed the hold-up count
    // from the CURRENT combined length (7 − 4 = 3 rounds), so the declarer
    // kept ducking until the ace was bare instead of winning round 2.
    const decl = h([10, 8, 4], [13, 6, 2], [14, 5], [9, 7]); // ♥ A 5 left
    const round1 = heartTrickLedBy(1 as SeatIndex, [
      { seat: 1 as SeatIndex, card: heart(12) },
      { seat: 2 as SeatIndex, card: heart(3) },
      { seat: 3 as SeatIndex, card: heart(2) },
      { seat: 0 as SeatIndex, card: heart(4) },
    ]);
    const contract: Contract = { level: 3, strain: 'notrump', doubling: 'none', declarer: 0 as SeatIndex, dummy: 2 as SeatIndex };
    const state = {
      handNumber: 1, dealer: 0 as SeatIndex, hands: [decl, [], [heart(7), heart(6)], []], wonCards: [[], [], [], []],
      trump: { suit: null, ineligible: null }, breakStatus: {},
      completedTricks: [round1],
      bids: [null, null, null, null], contract,
      phase: {
        kind: 'playing',
        trick: { leadSuit: 'hearts' as StandardSuit, plays: [{ seat: 1 as SeatIndex, card: heart(11) }] },
        currentPlayer: 0 as SeatIndex,
        tricksPlayed: 1,
      },
    } as unknown as HandState;
    expect(chooseDeclarerFollow(state, 0 as SeatIndex, decl, BRIDGE_PARTNERSHIPS)).toBeNull();
  });
});
