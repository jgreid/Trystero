// Under the Rose at the table (src/games/underTheRose.ts) and the three engine
// seams it brought: sealed bids (`BiddingProtocol.sealed`), open hands
// (`GameDef.openHands`) and the call (`GameDef.challenge`, the `challenge`
// move). What these tests hold:
//   - the deal: seven each at every table size, every bid stamped sealed,
//     every hand marked open;
//   - what a seat is told: its own bid and nobody else's, on the hand and in
//     the bidding phase's own copy, for players and for spectators; every
//     hand; every call; all bids once the hand is scored; and a state rebuilt
//     from a view holds the same;
//   - the call's legality: on the lead only, not at the first trick, once a
//     seat a hand, never oneself, never a bid already face up, never a number
//     already named wrong;
//   - the call's result: right breaks the seal, and the stake passes between
//     the two seats (it sums to nothing over the table);
//   - no peeking: a bot is handed `sealedFor`, and what each level bids, plays
//     and calls does not change when the other seats' sealed bids do;
//   - whole matches at three to six seats, every bot level, with no illegal
//     move (the driver would substitute one silently, so the test applies the
//     bot's own choice).
// The paper test's own modules are held by tests/underTheRose.test.ts.
import { describe, expect, it } from 'vitest';
import '../src/bots/allBotKits.js';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../src/core/engine.js';
import { chooseMoveForPhase, sealedFor } from '../src/core/botMove.js';
import type { GameDef, HandState, Move, SeatIndex } from '../src/core/types.js';
import { challengeOpen, struckBid } from '../src/core/types.js';
import { underTheRose } from '../src/games/index.js';
import { mulberry32 } from '../src/modules/prng.js';
import { BOTS } from '../src/bots/index.js';
import { actorOf } from '../src/sim/runner.js';
import { projectForSpectator, projectHandFor } from '../src/wire/view.js';
import { reconstructStateFromPlayerView } from '../src/wire/reconstruct.js';
import { parseClientMessage } from '../src/wire/schema.js';

const def = underTheRose;
const deal = (seed = 1, d: GameDef = def): HandState => dealHand(d, makeMatch(d), mulberry32(seed));

/** Every seat bids `bids[seat]`, in turn. */
function bidAll(s: HandState, bids: readonly number[], d: GameDef = def): HandState {
  while (s.phase.kind === 'bidding') {
    const seat = s.phase.bidder;
    s = applyMove(d, s, { kind: 'bid', seat, bid: bids[seat]! });
  }
  return s;
}

/** Play legal cards (the first each seat may play) until `tricks` are complete. */
function playTricks(s: HandState, tricks: number, d: GameDef = def): HandState {
  while (s.phase.kind === 'playing' && s.completedTricks.length < tricks) {
    const seat = s.phase.currentPlayer;
    const card = d.legalMoves(s, seat)[0]!;
    s = applyMove(d, s, { kind: 'play', seat, card });
  }
  return s;
}

const leader = (s: HandState): SeatIndex => {
  if (s.phase.kind !== 'playing') throw new Error('not playing');
  return s.phase.currentPlayer;
};
const other = (s: HandState, not: SeatIndex, also?: SeatIndex): SeatIndex => ([0, 1, 2, 3] as const).find((x) => x !== not && x !== also)!;

describe('Under the Rose: the deal', () => {
  it('deals seven each at three to six seats, seals every bid and opens every hand', () => {
    for (const n of [3, 4, 5, 6] as const) {
      const d = def.forSeats!(n);
      const s = deal(n, d);
      const held = s.hands.filter((h) => h.length > 0);
      expect(held.length).toBe(n);
      expect(held.every((h) => h.length === 7)).toBe(true);
      expect(s.openHands).toBe(true);
      expect(s.hiddenBids?.filter(Boolean).length).toBe(n);
      expect(s.trump).not.toBeNull();
    }
  });
});

describe('Under the Rose: what a seat is told', () => {
  it('shows a seat its own bid and nobody else’s while the bidding runs', () => {
    let s = deal(2);
    const first = (s.phase as { bidder: SeatIndex }).bidder;
    s = applyMove(def, s, { kind: 'bid', seat: first, bid: 3 });
    const second = (s.phase as { bidder: SeatIndex }).bidder;
    const mine = projectHandFor(s, first);
    const theirs = projectHandFor(s, second);
    const watcher = projectForSpectator(s);
    expect(mine.bids[first]).toBe(3);
    expect((mine.phase as { bids: readonly unknown[] }).bids[first]).toBe(3);
    for (const v of [theirs, watcher]) {
      expect(v.bids[first]).toBeNull();
      expect((v.phase as { bids: readonly unknown[] }).bids[first]).toBeNull();
      expect(JSON.stringify(v.bids)).not.toContain('3');
    }
  });

  it('shows every hand to every seat and to a spectator', () => {
    const s = bidAll(deal(3), [1, 2, 3, 0]);
    for (const v of [projectHandFor(s, 0), projectHandFor(s, 2), projectForSpectator(s)]) {
      expect(v.hands?.map((h) => h.map((c) => c.id))).toEqual(s.hands.map((h) => h.map((c) => c.id)));
    }
  });

  it('keeps the seals through the play and shows every bid when the hand is scored', () => {
    let s = bidAll(deal(4), [1, 2, 3, 0]);
    s = playTricks(s, 3);
    expect(projectHandFor(s, 0).bids).toEqual([1, null, null, null]);
    expect(projectForSpectator(s).bids).toEqual([null, null, null, null]);
    s = playTricks(s, 7);
    expect(s.phase.kind).toBe('scoring');
    expect(projectHandFor(s, 0).bids).toEqual([1, 2, 3, 0]);
    expect(projectForSpectator(s).bids).toEqual([1, 2, 3, 0]);
  });

  it('rebuilds a hand from a view with the open hands and the calls, and the seals intact', () => {
    let s = bidAll(deal(5), [1, 2, 3, 0]);
    s = playTricks(s, 1);
    const by = leader(s);
    const target = other(s, by);
    s = applyMove(def, s, { kind: 'challenge', seat: by, target, bid: 7 });
    const seat = other(s, by, target);
    const back = reconstructStateFromPlayerView(projectHandFor(s, seat));
    expect(back.openHands).toBe(true);
    expect(back.hands.map((h) => h.map((c) => c.id))).toEqual(s.hands.map((h) => h.map((c) => c.id)));
    expect(back.challenges).toEqual(s.challenges);
    expect(back.bids.map((b, i) => (i === seat ? b : null))).toEqual(back.bids);
    expect(struckBid(back, target, 7)).toBe(true);
  });

  it('accepts the call on the wire', () => {
    const msg = { kind: 'move', playerId: 'p1', seq: 1, basedOnStateVersion: 1, move: { kind: 'challenge', seat: 0, target: 2, bid: 3 } };
    expect(parseClientMessage(msg).ok).toBe(true);
    expect(parseClientMessage({ ...msg, move: { ...msg.move, bid: -1 } }).ok).toBe(false);
    expect(parseClientMessage({ ...msg, move: { ...msg.move, target: 9 } }).ok).toBe(false);
  });
});

describe('Under the Rose: the call', () => {
  const ready = (seed = 6): HandState => playTricks(bidAll(deal(seed), [1, 2, 3, 0]), 1);

  it('is not open at the first trick, and only to the seat on lead', () => {
    const s = bidAll(deal(6), [1, 2, 3, 0]);
    const first = leader(s);
    expect(challengeOpen(def, s, first)).toBeNull();
    expect(() => applyMove(def, s, { kind: 'challenge', seat: first, target: other(s, first), bid: 1 })).toThrow();
    let t = ready();
    const by = leader(t);
    expect(challengeOpen(def, t, by)?.stake).toBe(6);
    const notOnLead = other(t, by);
    expect(challengeOpen(def, t, notOnLead)).toBeNull();
    expect(() => applyMove(def, t, { kind: 'challenge', seat: notOnLead, target: by, bid: 1 })).toThrow();
    // Once a card is led the moment has passed for this trick.
    t = applyMove(def, t, { kind: 'play', seat: by, card: def.legalMoves(t, by)[0]! });
    expect(challengeOpen(def, t, leader(t))).toBeNull();
  });

  it('may not name oneself, a number that is no bid, or a number already named wrong', () => {
    const s = ready();
    const by = leader(s);
    const target = other(s, by);
    const call = (t: HandState, m: Partial<Extract<Move, { kind: 'challenge' }>>): HandState => applyMove(def, t, { kind: 'challenge', seat: by, target, bid: 7, ...m });
    expect(() => call(s, { target: by })).toThrow();
    expect(() => call(s, { bid: 8 })).toThrow();
    expect(() => call(s, { bid: 1.5 })).toThrow();
    expect(() => call(s, { bid: -1 })).toThrow();
    const wrong = call(s, {});
    expect(wrong.challenges).toEqual([{ by, target, bid: 7, right: false, stake: 6, trick: 2 }]);
    expect(wrong.hiddenBids?.[target]).toBe(true);
    // One call a seat a hand: the same seat may not call again, at this trick or a later one.
    expect(() => call(wrong, { bid: 6 })).toThrow();
    expect(challengeOpen(def, wrong, by)).toBeNull();
  });

  it('strikes a wrong number for the next caller, and takes a right bid out of reach', () => {
    let s = ready(8);
    const a = leader(s);
    const target = other(s, a);
    s = applyMove(def, s, { kind: 'challenge', seat: a, target, bid: 7 });
    // Play on until another seat leads.
    let guard = 0;
    while (s.phase.kind === 'playing' && (leader(s) === target || challengeOpen(def, s, leader(s)) === null) && guard++ < 40) {
      const seat = leader(s);
      s = applyMove(def, s, { kind: 'play', seat, card: def.legalMoves(s, seat)[0]! });
    }
    expect(s.phase.kind).toBe('playing'); // seed 8 gives a third seat the lead
    const b = leader(s);
    expect(struckBid(s, target, 7)).toBe(true);
    expect(() => applyMove(def, s, { kind: 'challenge', seat: b, target, bid: 7 })).toThrow();
    const truth = s.bids[target] as number;
    const right = applyMove(def, s, { kind: 'challenge', seat: b, target, bid: truth });
    expect(right.challenges?.at(-1)).toMatchObject({ by: b, target, bid: truth, right: true });
    expect(right.hiddenBids?.[target]).toBe(false);
    expect(projectForSpectator(right).bids[target]).toBe(truth);
    expect(challengeOpen(def, right, b)).toBeNull();
  });

  it('passes the stake between the two seats: right to the caller, wrong to the seat named', () => {
    for (const rightCall of [true, false]) {
      let s = ready(9);
      const by = leader(s);
      const target = other(s, by);
      const truth = s.bids[target] as number;
      s = applyMove(def, s, { kind: 'challenge', seat: by, target, bid: rightCall ? truth : (truth + 1) % 8 });
      s = playTricks(s, 7);
      if (s.phase.kind !== 'scoring') throw new Error('hand did not finish');
      const scores = s.phase.result.handScores;
      const done = s.completedTricks;
      const plain = s.bids.map((b, seat) => (b === done.filter((t) => t.winner === seat).length ? 10 + (b as number) : 0));
      const moved = scores.map((x, seat) => x - plain[seat]!);
      expect(moved[by]).toBe(rightCall ? 6 : -6);
      expect(moved[target]).toBe(rightCall ? -6 : 6);
      expect(moved.reduce((x, y) => x + y, 0)).toBe(0);
    }
  });
});

describe('Under the Rose: no bot reads a sealed bid', () => {
  it('sealedFor blanks every other seat’s sealed bid and leaves an exposed one', () => {
    let s = playTricks(bidAll(deal(11), [1, 2, 3, 0]), 1);
    const by = leader(s);
    const target = other(s, by);
    s = applyMove(def, s, { kind: 'challenge', seat: by, target, bid: s.bids[target] as number });
    const seat = other(s, by, target);
    const seen = sealedFor(s, seat);
    expect(seen.bids.map((b, i) => (i === seat || i === target ? b : null))).toEqual(seen.bids);
    expect(seen.bids[seat]).toBe(s.bids[seat]);
    expect(seen.bids[target]).toBe(s.bids[target]);
    const bidding = applyMove(def, deal(11), { kind: 'bid', seat: (deal(11).phase as { bidder: SeatIndex }).bidder, bid: 5 });
    const next = (bidding.phase as { bidder: SeatIndex }).bidder;
    expect((sealedFor(bidding, next).phase as { bids: readonly unknown[] }).bids.every((b) => b === null)).toBe(true);
  });

  it('every level chooses the same move whatever the other seats have sealed', () => {
    for (const id of ['novice', 'tactician', 'forecaster'] as const) {
      const bot = BOTS[id]!;
      for (let seed = 1; seed <= 6; seed++) {
        // Two tables with the same cards and the same play so far; only the other seats' sealed bids differ.
        let a = bidAll(deal(seed), [2, 2, 2, 2]);
        let guard = 0;
        while (a.phase.kind === 'playing' && guard++ < 60) {
          const seat = leader(a);
          const swap = (x: HandState): HandState => ({ ...x, bids: x.bids.map((b, i) => (i === seat || b === null ? b : (b + 3) % 8)) as unknown as HandState['bids'] });
          const pick = (x: HandState): Move | null => chooseMoveForPhase(bot, { state: x, def, seat, rng: mulberry32(seed * 100 + guard), deterministic: true });
          const one = pick(a);
          expect(pick(swap(a))).toEqual(one);
          // Move the table on with a plain legal card, so no call changes what is sealed.
          a = applyMove(def, a, { kind: 'play', seat, card: def.legalMoves(a, seat)[0]! });
        }
      }
    }
  });
});

describe('Under the Rose: whole matches', () => {
  it('plays to the end at three to six seats with every level, never an illegal move', () => {
    const levels = ['forecaster', 'tactician', 'novice', 'specialist', 'strategist', 'random'];
    for (const n of [3, 4, 5, 6] as const) {
      const d = def.forSeats!(n);
      const rng = mulberry32(40 + n);
      let match = makeMatch(d, { targetScore: 2 });
      let hands = 0;
      while (!match.winners) {
        let hand = dealHand(d, match, rng);
        while (hand.phase.kind !== 'scoring') {
          const { seat } = actorOf(hand);
          const move = chooseMoveForPhase(BOTS[levels[(seat + n) % levels.length]!]!, { state: hand, def: d, seat, rng, deterministic: true });
          if (!move) throw new Error('no move');
          hand = applyMove(d, hand, move); // throws on an illegal move
        }
        expect(hand.completedTricks.length).toBe(7);
        match = finalizeHand(d, hand, match);
        hands++;
      }
      expect(hands).toBe(2);
    }
  });
});
