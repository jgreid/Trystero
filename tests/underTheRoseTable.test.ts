// Under the Rose at the table (src/games/underTheRose.ts) and the three engine
// seams it brought: sealed bids (`BiddingProtocol.sealed`), open hands
// (`GameDef.openHands`), the card turned face down (a pass of direction
// `'hide'`, `HandState.faceDown`) and the call (`GameDef.challenge`, the
// `challenge` move). What these tests hold:
//   - the deal: seven each at every table size, every bid stamped sealed, no
//     hand open until every seat has turned a card down, every hand open after;
//   - the face-down card: nobody but its owner is sent it or told which it
//     is, a spectator least of all, until it is played; a state rebuilt from
//     a view, or masked for a bot, holds a card back in its place;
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
//     and calls does not change when the other seats' sealed bids do, nor when
//     their face-down cards do; the card a bot turns down depends on its own
//     hand alone;
//   - the Expert's odd bid: one beside the plain number, in some hands and
//     not most;
//   - whole matches at three to six seats, every bot level, with no illegal
//     move (the driver would substitute one silently, so the test applies the
//     bot's own choice).
// The paper test's own modules are held by tests/underTheRose.test.ts.
import { describe, expect, it } from 'vitest';
import '../src/bots/allBotKits.js';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../src/core/engine.js';
import { chooseMoveForPhase, sealedFor } from '../src/core/botMove.js';
import type { Card, GameDef, HandState, Move, SeatIndex } from '../src/core/types.js';
import { challengeOpen, faceDownBack, isCardBack, struckBid } from '../src/core/types.js';
import { buildDeck } from '../src/modules/deck.js';
import { underTheRose } from '../src/games/index.js';
import { underTheRoseWith } from '../src/games/underTheRose.js';
import { ROSE_MADE_FIVE, ROSE_RIGHT_DOUBLE } from '../src/modules/underTheRose.js';
import { mulberry32 } from '../src/modules/prng.js';
import { BOTS } from '../src/bots/index.js';
import { actorOf } from '../src/sim/runner.js';
import { projectForSpectator, projectHandFor } from '../src/wire/view.js';
import { reconstructStateFromPlayerView } from '../src/wire/reconstruct.js';
import { parseClientMessage } from '../src/wire/schema.js';
import { budget } from './fixtures.js';

const def = underTheRose;
/** The hand as dealt: every seat has yet to turn a card face down. */
const dealt = (seed = 1, d: GameDef = def): HandState => dealHand(d, makeMatch(d), mulberry32(seed));

/** Every seat turns a card down: `pick(seat)` in its hand, by default its first. */
function hideAll(s: HandState, d: GameDef = def, pick: (seat: SeatIndex) => number = () => 0): HandState {
  s.hands.forEach((h, i) => {
    const seat = i as SeatIndex;
    if (h.length > 0) s = applyMove(d, s, { kind: 'passSelect', seat, cards: [h[pick(seat)]!] });
  });
  return s;
}

/** The hand at its first bid: dealt, and a card turned down by every seat. */
const deal = (seed = 1, d: GameDef = def): HandState => hideAll(dealt(seed, d), d);

/** A card that is in no hand and is not the turned one. */
function spare(s: HandState, not: readonly string[] = []): Card {
  const used = new Set([...s.hands.flat().map((c) => c.id), ...s.completedTricks.flatMap((t) => t.plays.map((p) => p.card.id)), s.trump.flippedCard?.id, ...not]);
  if (s.phase.kind === 'playing') s.phase.trick.plays.forEach((p) => used.add(p.card.id));
  return buildDeck(def.deck).find((c) => !used.has(c.id))!;
}

/** The same table with every seat but `seat` holding another card face down. */
function otherCards(s: HandState, seat: SeatIndex): HandState {
  const taken: string[] = [];
  const swaps = s.hands.map((_, i) => {
    const id = i === seat ? null : s.faceDown?.[i as SeatIndex] ?? null;
    if (id === null) return null;
    const card = spare(s, taken);
    taken.push(card.id);
    return { id, card };
  });
  return {
    ...s,
    hands: s.hands.map((h, i) => h.map((c) => (swaps[i] && c.id === swaps[i].id ? swaps[i].card : c))) as unknown as HandState['hands'],
    faceDown: s.faceDown!.map((id, i) => swaps[i]?.card.id ?? id) as unknown as NonNullable<HandState['faceDown']>,
  };
}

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
  it('deals seven each at three to six seats, seals every bid and opens the hands once every seat has turned a card down', () => {
    for (const n of [3, 4, 5, 6] as const) {
      const d = def.forSeats!(n);
      const first = dealt(n, d);
      const held = first.hands.filter((h) => h.length > 0);
      expect(held.length).toBe(n);
      expect(held.every((h) => h.length === 7)).toBe(true);
      expect(first.hiddenBids?.filter(Boolean).length).toBe(n);
      expect(first.trump).not.toBeNull();
      // A seat chooses on its own cards: no hand is open yet, to the table or on the wire.
      expect(first.phase).toMatchObject({ kind: 'passing', pass: { direction: 'hide' } });
      expect(first.openHands).toBeUndefined();
      expect(projectHandFor(first, 0).hands).toBeUndefined();
      expect(projectForSpectator(first).hands).toBeUndefined();
      const s = hideAll(first, d, (seat) => seat % 7);
      expect(s.phase.kind).toBe('bidding');
      expect(s.openHands).toBe(true);
      expect(s.hands.every((h) => h.length === 0 || h.length === 7)).toBe(true);
      expect(s.faceDown).toEqual(first.hands.map((h, seat) => (h.length > 0 ? h[seat % 7]!.id : null)));
    }
  });

  it('takes one card of the seat’s own, once', () => {
    const s = dealt(3);
    expect(() => applyMove(def, s, { kind: 'passSelect', seat: 0, cards: [s.hands[1][0]!] })).toThrow();
    expect(() => applyMove(def, s, { kind: 'passSelect', seat: 0, cards: s.hands[0].slice(0, 2) })).toThrow();
    const once = applyMove(def, s, { kind: 'passSelect', seat: 0, cards: [s.hands[0][2]!] });
    expect(() => applyMove(def, once, { kind: 'passSelect', seat: 0, cards: [s.hands[0][3]!] })).toThrow();
    // The choice made is nobody else's to see.
    expect(JSON.stringify(projectHandFor(once, 1).phase)).not.toContain(s.hands[0][2]!.id);
    expect(JSON.stringify(projectForSpectator(once).phase)).not.toContain(s.hands[0][2]!.id);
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

  it('shows every hand but its face-down card to every seat and to a spectator', () => {
    const s = bidAll(deal(3), [1, 2, 3, 0]);
    const down = s.faceDown!;
    for (const seat of [0, 2, null] as const) {
      const v = seat === null ? projectForSpectator(s) : projectHandFor(s, seat);
      // Six cards of each other seat; the viewer's own seven.
      expect(v.hands?.map((h) => h.map((c) => c.id))).toEqual(s.hands.map((h, i) => h.filter((c) => i === seat || c.id !== down[i]).map((c) => c.id)));
      expect(v.faceDown).toEqual([true, true, true, true]);
      const wire = JSON.stringify(v);
      down.forEach((id, i) => expect(wire.includes(`"${id!}"`)).toBe(i === seat));
      expect((v as { ownFaceDown?: string }).ownFaceDown).toBe(seat === null ? undefined : down[seat]);
    }
  });

  it('shows a face-down card to everyone from the play that turns it up', () => {
    let s = bidAll(deal(3), [1, 2, 3, 0]);
    let guard = 0;
    while (s.phase.kind === 'playing' && guard++ < 28) {
      const seat = leader(s);
      const held = s.faceDown![seat];
      const legal = def.legalMoves(s, seat);
      // The face-down card whenever it may be played.
      const card = legal.find((c) => c.id === held) ?? legal[0]!;
      s = applyMove(def, s, { kind: 'play', seat, card });
      if (card.id === held) {
        expect(s.faceDown![seat]).toBeNull();
        const v = projectForSpectator(s);
        expect(v.faceDown![seat]).toBe(false);
        expect(JSON.stringify(v)).toContain(`"${held}"`);
      }
    }
    expect(s.phase.kind).toBe('scoring');
    expect(s.faceDown).toEqual([null, null, null, null]);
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
    // The viewer's own cards, and every other seat's with a card back where its face-down card is.
    const masked = (h: readonly Card[], i: number): string[] => h.map((c) => (i !== seat && c.id === s.faceDown![i] ? faceDownBack(i as SeatIndex).id : c.id)).sort();
    expect(back.hands.map((h) => h.map((c) => c.id).sort())).toEqual(s.hands.map(masked));
    expect(back.faceDown).toEqual(s.faceDown!.map((id, i) => (id === null || i === seat ? id : faceDownBack(i as SeatIndex).id)));
    expect(back.hands.flat().filter(isCardBack).length).toBe(s.faceDown!.filter((id, i) => id !== null && i !== seat).length);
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

  it('sealedFor hands a bot a card back for every other seat’s face-down card', () => {
    const s = playTricks(bidAll(deal(12), [1, 2, 3, 0]), 2);
    const seen = sealedFor(s, 1);
    expect(seen.hands[1]).toEqual(s.hands[1]);
    expect(seen.faceDown![1]).toBe(s.faceDown![1]);
    s.faceDown!.forEach((id, i) => {
      if (i === 1 || id === null) return;
      expect(JSON.stringify(seen)).not.toContain(`"${id}"`);
      expect(seen.hands[i]!.filter(isCardBack).length).toBe(1);
      expect(seen.hands[i]!.length).toBe(s.hands[i]!.length);
    });
  });

  // This case and the sealed-bids one below carry a budget: 2 to 3 s plain, but under coverage 12 and 17 s on a
  // quick CI runner and past the default 30 s on a slow one (the Forecaster's sampling is the instrumented part).
  it('every level bids, plays and calls the same whatever the other seats hold face down', () => {
    for (const id of ['novice', 'tactician', 'forecaster'] as const) {
      const bot = BOTS[id]!;
      for (let seed = 1; seed <= 4; seed++) {
        let a = deal(seed);
        let guard = 0;
        while (a.phase.kind !== 'scoring' && guard++ < 60) {
          const { seat } = actorOf(a);
          const pick = (x: HandState): Move | null => chooseMoveForPhase(bot, { state: x, def, seat, rng: mulberry32(seed * 100 + guard), deterministic: true });
          expect(pick(otherCards(a, seat))).toEqual(pick(a));
          a = a.phase.kind === 'bidding' ? applyMove(def, a, { kind: 'bid', seat, bid: 2 }) : applyMove(def, a, { kind: 'play', seat, card: def.legalMoves(a, seat)[0]! });
        }
      }
    }
  }, budget(30_000));

  it('a bot turns down a card of its own, chosen on its own hand alone', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = dealt(seed);
      for (const seat of [0, 1, 2, 3] as const) {
        const move = chooseMoveForPhase(BOTS.tactician!, { state: s, def, seat, rng: mulberry32(seed), deterministic: true });
        expect(move).toMatchObject({ kind: 'passSelect', seat });
        const cards = (move as { cards: readonly Card[] }).cards;
        expect(cards.length).toBe(1);
        expect(s.hands[seat].some((c) => c.id === cards[0]!.id)).toBe(true);
        // The other seats' cards dealt round one place: the choice stands.
        const turned = { ...s, hands: s.hands.map((h, i) => (i === seat ? h : s.hands[(i + 1) % 4 === seat ? (i + 2) % 4 : (i + 1) % 4]!)) as unknown as HandState['hands'] };
        expect(chooseMoveForPhase(BOTS.tactician!, { state: turned, def, seat, rng: mulberry32(seed), deterministic: true })).toEqual(move);
      }
    }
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
  }, budget(30_000));
});

describe('Under the Rose: the Expert bluffs where it is cheap', () => {
  it('seals the Standard bot’s number or one beside it, and an odd one in some hands but not most', () => {
    let odd = 0;
    const deals = 60;
    for (let i = 0; i < deals; i++) {
      const s = deal(500 + i);
      const seat = (s.phase as { bidder: SeatIndex }).bidder;
      const plain = chooseMoveForPhase(BOTS.tactician!, { state: s, def, seat, rng: mulberry32(i), deterministic: true }) as { bid: number };
      const sly = chooseMoveForPhase(BOTS.forecaster!, { state: s, def, seat, rng: mulberry32(i * 7 + 1) }) as { bid: number };
      expect(Math.abs(sly.bid - plain.bid)).toBeLessThanOrEqual(1);
      if (sly.bid !== plain.bid) odd++;
    }
    // About one hand in three (lab/bot-experiments.md, rose-bluff-a-third): often enough to be worth catching, never the rule.
    expect(odd).toBeGreaterThan(deals * 0.15);
    expect(odd).toBeLessThan(deals * 0.55);
  });
});

describe('Under the Rose: test rules (the bench alone)', () => {
  it('plays the same game with other numbers, and tells a bot the odds it calls at', () => {
    const d = underTheRoseWith({ wrong: 2, hand: 9, made: 5, aTrick: 2, firstCall: 3, calls: 2, stake: () => 3 });
    expect(d.handSize({ seatCount: 4 } as never)).toBe(9);
    expect(d.bidding?.payoff(3, 3)).toBe(11);
    expect(d.bidding?.payoff(2, 3)).toBe(0);
    expect(d.challenge?.perSeat).toBe(2);
    expect(d.challenge?.odds?.(dealt(1, d))).toEqual({ right: 1, wrong: 2 });
    let s = bidAll(deal(6, d), [1, 2, 3, 0], d);
    s = playTricks(s, 1, d);
    expect(challengeOpen(d, s, leader(s))).toBeNull();
    s = playTricks(s, 2, d);
    const by = leader(s);
    expect(challengeOpen(d, s, by)?.stake).toBe(3);
    const target = other(s, by);
    const truth = s.bids[target] as number;
    s = applyMove(d, s, { kind: 'challenge', seat: by, target, bid: (truth + 1) % 8 });
    s = playTricks(s, 9, d);
    if (s.phase.kind !== 'scoring') throw new Error('hand did not finish');
    const rows = s.phase.result.breakdown as unknown as readonly { calling: number; called: number }[];
    expect(rows[by]!.calling).toBe(-6);
    expect(rows[target]!.called).toBe(6);
    // The game at the table is one stake either way, and stamps no other sum on a call.
    expect(def.challenge?.odds?.(dealt())).toEqual({ right: 1, wrong: 1 });
    expect(s.challenges?.[0]?.pays).toBe(6);
    const at = playTricks(bidAll(deal(9), [1, 2, 3, 0]), 1);
    const plain = applyMove(def, at, { kind: 'challenge', seat: leader(at), target: other(at, leader(at)), bid: 0 });
    expect(plain.challenges?.[0]?.pays).toBeUndefined();
  });

  it('a bot waits to be surer when a wrong call costs more', () => {
    // Over the same hands, the Standard bot calls no more often at one to three against than at evens.
    const count = (d: GameDef): number => {
      let n = 0;
      for (let seed = 1; seed <= 6; seed++) {
        let s = dealHand(d, makeMatch(d), mulberry32(seed));
        const rng = mulberry32(seed);
        while (s.phase.kind !== 'scoring') {
          const { seat } = actorOf(s);
          s = applyMove(d, s, chooseMoveForPhase(BOTS.tactician!, { state: s, def: d, seat, rng })!);
        }
        n += s.challenges?.length ?? 0;
      }
      return n;
    };
    const evens = count(underTheRoseWith({}));
    expect(evens).toBeGreaterThan(0);
    expect(count(underTheRoseWith({ wrong: 3 }))).toBeLessThan(evens);
  });
});

describe('Under the Rose: the house rule "a right call pays double"', () => {
  const on = (seed: number): HandState => {
    const m = makeMatch(def, { houseRules: { [ROSE_RIGHT_DOUBLE]: true } });
    return playTricks(bidAll(hideAll(dealHand(def, m, mulberry32(seed))), [1, 2, 3, 0]), 1);
  };

  it('is off as shipped and declared for a table to turn on', () => {
    expect(def.houseRules?.map((r) => [r.id, r.default])).toEqual([[ROSE_RIGHT_DOUBLE, false], [ROSE_MADE_FIVE, false]]);
    expect(makeMatch(def).houseRules?.[ROSE_RIGHT_DOUBLE]).toBe(false);
  });

  it('pays the caller two stakes for a right call and costs one for a wrong one', () => {
    for (const rightCall of [true, false]) {
      let s = on(9);
      const by = leader(s);
      const target = other(s, by);
      const truth = s.bids[target] as number;
      expect(challengeOpen(def, s, by)).toMatchObject({ stake: 6, wins: 12, loses: 6 });
      s = applyMove(def, s, { kind: 'challenge', seat: by, target, bid: rightCall ? truth : (truth + 1) % 8 });
      expect(s.challenges?.[0]?.pays).toBe(rightCall ? 12 : undefined);
      s = playTricks(s, 7);
      if (s.phase.kind !== 'scoring') throw new Error('hand did not finish');
      const rows = s.phase.result.breakdown as unknown as readonly { calling: number; called: number }[];
      expect(rows[by]!.calling).toBe(rightCall ? 12 : -6);
      expect(rows[target]!.called).toBe(rightCall ? -12 : 6);
    }
  });

  it('has a bot call sooner: at two to one it needs only be a third sure', () => {
    const count = (rules: Record<string, boolean>): number => {
      let n = 0;
      for (let seed = 1; seed <= 6; seed++) {
        let s = dealHand(def, makeMatch(def, { houseRules: rules }), mulberry32(seed));
        const rng = mulberry32(seed);
        while (s.phase.kind !== 'scoring') {
          const { seat } = actorOf(s);
          s = applyMove(def, s, chooseMoveForPhase(BOTS.tactician!, { state: s, def, seat, rng })!);
        }
        n += s.challenges?.length ?? 0;
      }
      return n;
    };
    expect(count({ [ROSE_RIGHT_DOUBLE]: true })).toBeGreaterThan(count({}));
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

describe('Under the Rose: the house rule "a made bid is worth 5"', () => {
  /** A whole hand played by Experts under `d`, with the house rules given. */
  const botsPlay = (d: GameDef, rules: Record<string, boolean>, seed: number): HandState => {
    let s = dealHand(d, makeMatch(d, { houseRules: rules }), mulberry32(seed));
    const rng = mulberry32(seed + 1);
    while (s.phase.kind !== 'scoring') {
      const { seat } = actorOf(s);
      s = applyMove(d, s, chooseMoveForPhase(BOTS.forecaster!, { state: s, def: d, seat, rng })!);
    }
    return s;
  };
  const rows = (s: HandState): readonly { bid: number; tricks: number; made: boolean; bidPoints: number }[] => {
    if (s.phase.kind !== 'scoring') throw new Error('hand did not finish');
    return s.phase.result.breakdown as unknown as readonly { bid: number; tricks: number; made: boolean; bidPoints: number }[];
  };

  it('is off as shipped, and the shipped game still pays 10 and a point a trick', () => {
    expect(makeMatch(def).houseRules?.[ROSE_MADE_FIVE]).toBe(false);
    expect(def.bidding?.payoff(3, 3, {})).toBe(13);
    for (const r of rows(botsPlay(def, {}, 4))) expect(r.bidPoints).toBe(r.made ? 10 + r.tricks : 0);
  });

  it('pays 5 and a point a trick for a made bid, and tells the bots so', () => {
    expect(def.bidding?.payoff(3, 3, { [ROSE_MADE_FIVE]: true })).toBe(8);
    expect(def.bidding?.payoff(3, 2, { [ROSE_MADE_FIVE]: true })).toBe(0);
    const played = rows(botsPlay(def, { [ROSE_MADE_FIVE]: true }, 4));
    expect(played.some((r) => r.made)).toBe(true);
    for (const r of played) expect(r.bidPoints).toBe(r.made ? 5 + r.tricks : 0);
  });

  it('is played by the bots exactly as the test rule the experiment measured (a made bid at 5)', () => {
    // The evidence for this rule was taken on `underTheRoseWith({ made: 5 })`; the
    // house rule must be the same game to the bots, bid for bid and card for card.
    const measured = underTheRoseWith({ made: 5 });
    for (const seed of [2, 5]) {
      const a = botsPlay(def, { [ROSE_MADE_FIVE]: true }, seed);
      const b = botsPlay(measured, {}, seed);
      expect(a.bids).toEqual(b.bids);
      expect(a.completedTricks.map((t) => t.plays.map((p) => p.card.id))).toEqual(b.completedTricks.map((t) => t.plays.map((p) => p.card.id)));
      expect(rows(a).map((r) => r.bidPoints)).toEqual(rows(b).map((r) => r.bidPoints));
    }
  });
});
