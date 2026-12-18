// Under the Rose's paper test (src/modules/underTheRose.ts, src/bots/rosePlay.ts,
// src/bots/roseReader.ts): a proposed game that is not at the table. These
// tests hold the bench's numbers to the things they rest on:
//   - the rules as written: the deal, the stake at each trick, the hand score;
//   - the fast trick play on bit masks is a second copy of the engine's rules,
//     so random hands are replayed card by card against modules/trickWinner.ts
//     and the follow-suit rule;
//   - no peeking: a seat is handed its own bid and the public belief, so what
//     it plays must not change when the other seats' sealed bids do;
//   - live calls (the second paper test): a seat calls at most once and never
//     at a trick with no stake, a broken seal is not called again, and the
//     points move as the rule says (between the two seats, or from the bank);
//   - the reader is a belief (weights that sum to one), a forced card tells it
//     nothing, and over a fixed set of deals play moves weight toward the
//     true bid.
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../src/modules/prng.js';
import { determineWinner } from '../src/modules/trickWinner.js';
import { dealRose, roseScore, roseStake } from '../src/modules/underTheRose.js';
import { ROSE_SUITS, cloneRose, roseBids, roseCard, roseLegal, rosePlayCard, rosePos, type RosePos } from '../src/bots/rosePlay.js';
import { ROSE_DEFAULTS, observe, playRoseHand, rosePrior, strayBid, type RoseCallRule } from '../src/bots/roseReader.js';
import type { Card, SeatIndex } from '../src/core/types.js';

const table = (seed: number, seats = 4, cards = 7): { pos: RosePos; hands: readonly (readonly Card[])[]; trump: Card['suit'] } => {
  const d = dealRose(seats, cards, mulberry32(seed));
  return { pos: rosePos(d.hands, d.turned.suit, 0), hands: d.hands, trump: d.turned.suit };
};

describe('Under the Rose: the rules', () => {
  it('deals seven each from one pack and turns the next card', () => {
    const d = dealRose(4, 7, mulberry32(3));
    const ids = [...d.hands.flat().map((c) => c.id), d.turned.id];
    expect(d.hands.map((h) => h.length)).toEqual([7, 7, 7, 7]);
    expect(new Set(ids).size).toBe(29);
    expect(() => dealRose(6, 9, mulberry32(1))).toThrow();
  });

  it('stakes the tricks still to play, and nothing at the first trick', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((t) => roseStake(t))).toEqual([0, 6, 5, 4, 3, 2, 1, 0]);
    expect(roseStake(1, 7, 1)).toBe(7);
  });

  it('scores ten and a point a trick for an exact bid, nothing for a miss', () => {
    expect(roseScore(0, 0)).toBe(10);
    expect(roseScore(3, 3)).toBe(13);
    expect(roseScore(3, 2)).toBe(0);
    expect(roseScore(3, 4)).toBe(0);
  });
});

describe('Under the Rose: the fast trick play agrees with the engine', () => {
  it('follows suit and awards every trick as modules/trickWinner.ts does', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const seats = 3 + (seed % 4);
      const { pos, hands, trump } = table(seed, seats);
      const byNumber = new Map(hands.flat().map((c) => [roseCard(c), c]));
      const held = hands.map((h) => new Set(h.map(roseCard)));
      const rng = mulberry32(seed * 31);
      const p = cloneRose(pos);
      while (p.left > 0) {
        const leader = p.leader;
        const plays: { seat: SeatIndex; card: Card }[] = [];
        for (let i = 0; i < seats; i++) {
          const seat = p.turn;
          const legal = roseLegal(p, seat);
          // The follow-suit rule, from the cards themselves.
          const led = plays[0]?.card.suit;
          const mine = [...held[seat]!];
          const inSuit = led === undefined ? [] : mine.filter((c) => byNumber.get(c)!.suit === led);
          expect([...legal].sort((a, b) => a - b)).toEqual((inSuit.length > 0 ? inSuit : mine).sort((a, b) => a - b));
          const c = legal[rng.nextInt(legal.length)]!;
          held[seat]!.delete(c);
          plays.push({ seat: seat as SeatIndex, card: byNumber.get(c)! });
          rosePlayCard(p, c);
        }
        expect(p.leader).toBe(determineWinner(plays, plays[0]!.card.suit, trump));
        expect(plays[0]!.seat).toBe(leader);
      }
      expect(p.won.reduce((a, b) => a + b, 0)).toBe(7);
    }
  });

  it('names the suits in the order the masks use', () => {
    expect(ROSE_SUITS).toEqual(['clubs', 'diamonds', 'hearts', 'spades']);
  });
});

describe('Under the Rose: no seat sees another seat\'s sealed bid', () => {
  it('plays the same cards up to the first card that could differ, whatever the others sealed', () => {
    // The first leader's opening card is chosen before anyone has played: with the same
    // public belief and its own bid unchanged, it cannot depend on the other bids.
    for (let seed = 1; seed <= 12; seed++) {
      const { pos } = table(seed);
      const bids = roseBids(pos, 12, mulberry32(seed), 0.1);
      const prior = rosePrior(bids, 0.3);
      const first = (sealed: readonly number[]): number =>
        playRoseHand(pos, sealed, prior, ROSE_DEFAULTS, mulberry32(seed + 100), mulberry32(seed + 200)).plays[0]!.card;
      const mine = bids.natural[0]!;
      expect(first([mine, 0, 0, 0])).toBe(first([mine, 7, 3, 5]));
    }
  });

  it('is a function of its seeds: the same seeds give the same hand', () => {
    const { pos } = table(5);
    const bids = roseBids(pos, 12, mulberry32(5), 0.1);
    const prior = rosePrior(bids, 0.3);
    // The belief the seats play on is the reader's, so the reader's draws do reach the play;
    // what must hold is that the same seeds give the same hand.
    const a = playRoseHand(pos, bids.natural, prior, ROSE_DEFAULTS, mulberry32(1), mulberry32(2));
    const b = playRoseHand(pos, bids.natural, prior, ROSE_DEFAULTS, mulberry32(1), mulberry32(2));
    expect(a.plays).toEqual(b.plays);
    expect(a.won).toEqual(b.won);
  });
});

describe('Under the Rose: the reader', () => {
  it('starts as weights that sum to one, heaviest on the natural bid', () => {
    const { pos } = table(9);
    const bids = roseBids(pos, 12, mulberry32(9), 0.1);
    const prior = rosePrior(bids, 0.3);
    prior.forEach((w, s) => {
      expect(w.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
      expect(w.indexOf(Math.max(...w))).toBe(bids.natural[s]);
      expect(Math.abs(strayBid(bids, s, 0) - bids.natural[s]!)).toBe(1);
    });
  });

  it('learns nothing from a card the seat had to play', () => {
    // Find a position where the seat on turn holds one card of the suit led.
    for (let seed = 1; seed <= 200; seed++) {
      const { pos } = table(seed);
      const p = cloneRose(pos);
      rosePlayCard(p, roseLegal(p, p.turn)[0]!);
      const legal = roseLegal(p, p.turn);
      if (legal.length !== 1) continue;
      const prior = rosePrior(roseBids(pos, 8, mulberry32(seed), 0.1), 0.3);
      expect(observe(prior, p, legal[0]!, ROSE_DEFAULTS, mulberry32(1))).toBe(prior);
      return;
    }
    throw new Error('no forced card in 200 deals');
  });

  it('a disguising seat still plays a whole legal hand, and the same one from the same seeds', () => {
    const { pos } = table(11);
    const bids = roseBids(pos, 12, mulberry32(11), 0.1);
    const opts = { ...ROSE_DEFAULTS, disguise: 0.15 };
    const run = (): ReturnType<typeof playRoseHand> => playRoseHand(pos, bids.natural, rosePrior(bids, 0.5), opts, mulberry32(3), mulberry32(4));
    const hand = run();
    expect(hand.plays).toHaveLength(28);
    expect(new Set(hand.plays.map((x) => x.card)).size).toBe(28);
    expect(hand.won.reduce((a, b) => a + b, 0)).toBe(7);
    expect(run().plays).toEqual(hand.plays);
  });

  it('puts more weight on the true bid by the fifth trick than before the first, over 40 fixed deals', () => {
    let before = 0;
    let after = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { pos } = table(seed);
      const bids = roseBids(pos, 12, mulberry32(seed), 0.1);
      const pick = mulberry32(seed * 17);
      const sealed = bids.natural.map((n, s) => (pick.next() < 0.5 ? strayBid(bids, s, pick.next()) : n));
      const hand = playRoseHand(pos, sealed, rosePrior(bids, 0.5), ROSE_DEFAULTS, mulberry32(seed + 1), mulberry32(seed + 2));
      for (const r of hand.reads) {
        if (r.trick === 1) before += r.truth;
        if (r.trick === 5) after += r.truth;
      }
      expect(hand.won.reduce((a, b) => a + b, 0)).toBe(7);
    }
    // The bench puts these at about 0.40 and 0.64 a seat; a margin of 0.1 a seat leaves room for the sample.
    expect(after / 160).toBeGreaterThan(before / 160 + 0.1);
  });
});

describe('Under the Rose: calls that are really made', () => {
  const STAKES = [0, 6, 5, 4, 3, 2, 1];
  const hands = (rule: RoseCallRule): ReturnType<typeof playRoseHand>[] =>
    Array.from({ length: 40 }, (_, i) => {
      const seed = i + 1;
      const { pos } = table(seed);
      const bids = roseBids(pos, 12, mulberry32(seed), 0.1);
      const pick = mulberry32(seed * 17);
      const sealed = bids.natural.map((n, s) => (pick.next() < 0.5 ? strayBid(bids, s, pick.next()) : n));
      return playRoseHand(pos, sealed, rosePrior(bids, 0.5), { ...ROSE_DEFAULTS, live: rule }, mulberry32(seed + 1), mulberry32(seed + 2));
    });

  it('lets a seat call once, only where there is a stake, and never a seal already broken', () => {
    const played = hands({ stakes: STAKES, wrongTimes: 1, paidBy: 'seat', margin: 0.05 });
    let calls = 0;
    let wrong = 0;
    for (const hand of played) {
      const callers = hand.calls.map((c) => c.caller);
      expect(new Set(callers).size).toBe(callers.length);
      const broken = new Set<number>();
      for (const c of hand.calls) {
        expect(c.trick).toBeGreaterThan(1);
        expect(c.stake).toBe(STAKES[c.trick - 1]);
        expect(c.target).not.toBe(c.caller);
        expect(broken.has(c.target)).toBe(false);
        if (c.right) broken.add(c.target);
        else wrong++;
        calls++;
      }
    }
    // Both kinds of call must turn up, or the checks above and below prove little.
    expect(calls).toBeGreaterThan(40);
    expect(wrong).toBeGreaterThan(5);
  });

  it('passes the stake between the two seats when the seat read pays', () => {
    for (const hand of hands({ stakes: STAKES, wrongTimes: 1, paidBy: 'seat', margin: 0.05 })) {
      const moved = hand.callPoints.reduce((a, b) => a + b, 0) + hand.targetPoints.reduce((a, b) => a + b, 0);
      expect(moved).toBe(0);
      for (const c of hand.calls) expect(Math.abs(hand.callPoints[c.caller]!)).toBe(c.stake);
    }
  });

  it('pays a right call from the bank, and charges a wrong one its multiple to the seat called', () => {
    for (const hand of hands({ stakes: STAKES, wrongTimes: 2, paidBy: 'bank', margin: 0.05 })) {
      const fromBank = hand.calls.filter((c) => c.right).reduce((a, c) => a + c.stake, 0);
      const moved = hand.callPoints.reduce((a, b) => a + b, 0) + hand.targetPoints.reduce((a, b) => a + b, 0);
      expect(moved).toBe(fromBank);
      for (const c of hand.calls) expect(hand.callPoints[c.caller]).toBe(c.right ? c.stake : -2 * c.stake);
      expect(hand.targetPoints.every((x) => x >= 0)).toBe(true);
    }
  });
});
