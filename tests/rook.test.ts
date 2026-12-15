// Rook (Kentucky Discard) and the seams it needs: the 41-card pack with the
// Rook Bird and a five-card nest; the auction in numbers (70 to 120 in fives,
// a pass is final, the stuck dealer, the end at 120); the nest taken and five
// cards laid away BEFORE trumps are named (`AuctionProtocol.kittyBeforeNaming`);
// the bird as the highest trump that may be played to any trick
// (`CardRanking.freeCard`) and what that does to legal moves and to the void
// inference; the two house rules (the Rook low, the Rook follows); the scoring
// (counters, the nest to the last trick, made and set, the defenders always
// scoring); the wire (the nest shown to the bidder alone, and a client that
// holds card backs reaching the same score); the sampler never dealing the
// bidder's nest to anyone; and the bots: bids, discards, whole matches.
import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { fallbackMove, randomLegalCall } from '../src/core/botMove.js';
import type { Call, Card, HandState, MatchState, SeatIndex, StandardSuit } from '../src/core/types.js';
import { rankingOf } from '../src/core/types.js';
import { rook } from '../src/games/index.js';
import {
  MAX_BID,
  MIN_BID,
  NEST_SIZE,
  ROOK_AUCTION,
  ROOK_FOLLOWS,
  ROOK_LOW,
  countersIn,
  isRook,
  rookHandScores,
  rookPoints,
} from '../src/modules/rook.js';
import { protocolLegalCalls } from '../src/modules/auction.js';
import { buildDeck } from '../src/modules/deck.js';
import { determinize } from '../src/modules/determinize.js';
import { computeTableMemory } from '../src/modules/memory.js';
import { mulberry32 } from '../src/modules/prng.js';
import { determineWinner } from '../src/modules/trickWinner.js';
import { legalTrumpCalls } from '../src/modules/trumpSelection.js';
import { forecasterBot, noviceBot, randomBot, tacticianBot } from '../src/bots/index.js';
import { bestTrump, colourToName, rookCall, rookTrumpCall } from '../src/bots/rookBot.js';
import { playMatch } from '../src/sim/runner.js';
import { parseClientMessage } from '../src/wire/schema.js';
import { projectForSpectator, projectHandFor } from '../src/wire/view.js';
import { reconstructStateFromPlayerView } from '../src/wire/reconstruct.js';
import { budget } from './fixtures.js';

const c = (suit: StandardSuit, rank: number): Card => ({ suit, rank, id: `${suit}-${rank}` });
const BIRD: Card = { suit: 'joker', rank: 15, id: 'joker-1' };
const rules = (on: Readonly<Record<string, boolean>> = {}): MatchState => makeMatch(rook, { houseRules: on });
const deal = (seed = 1, match: MatchState = rules()): HandState => dealHand(rook, match, mulberry32(seed));
const pass: Call = { kind: 'pass' };
const bid = (level: number): Call => ({ kind: 'bid', level, strain: 'notrump' });
const call = (s: HandState, k: Call): HandState => {
  if (s.phase.kind !== 'auction') throw new Error('not in the auction');
  return applyMove(rook, s, { kind: 'call', seat: s.phase.toCall, call: k });
};
const calls = (s: HandState, ...ks: readonly Call[]): HandState => ks.reduce(call, s);
const toCall = (s: HandState): SeatIndex => {
  if (s.phase.kind !== 'auction') throw new Error('not in the auction');
  return s.phase.toCall;
};
const legalNow = (s: HandState): readonly string[] => {
  if (s.phase.kind !== 'auction') throw new Error('not in the auction');
  const side = s.phase.toCall % 2 === 0 ? 0 : 1;
  return protocolLegalCalls(ROOK_AUCTION, s.phase, side, rook.partnerships!, s.houseRules).map((k) => (k.kind === 'bid' ? String(k.level) : k.kind));
};
const actor = (s: HandState): SeatIndex => {
  if (s.phase.kind !== 'trumpSelection') throw new Error('not discarding or naming');
  return s.phase.toAct;
};
const discard = (s: HandState, card: Card): HandState => applyMove(rook, s, { kind: 'trumpCall', seat: actor(s), call: { kind: 'discard', card } });
const name = (s: HandState, suit: StandardSuit): HandState => applyMove(rook, s, { kind: 'trumpCall', seat: actor(s), call: { kind: 'name', suit } });
/** The first seat bids `level`, the rest pass; the bidder lays away its first five cards and names `suit`. */
const toPlay = (s0: HandState, suit: StandardSuit, level = 70): HandState => {
  let s = calls(s0, bid(level), pass, pass, pass);
  for (let i = 0; i < NEST_SIZE; i++) s = discard(s, s.hands[actor(s)][0]!);
  return name(s, suit);
};
/** Play a hand out with a bot from wherever it stands. */
const finish = (s0: HandState): HandState => {
  let s = s0;
  for (let guard = 0; guard < 400 && s.phase.kind !== 'scoring'; guard++) {
    const seat = s.phase.kind === 'auction' ? s.phase.toCall : s.phase.kind === 'trumpSelection' ? s.phase.toAct : s.phase.kind === 'playing' ? s.phase.currentPlayer : null;
    if (seat === null) break;
    s = applyMove(rook, s, fallbackMove(rook, s, seat)!);
  }
  return s;
};
/** A playing state with chosen hands, trump and leader. */
const table = (hands: readonly (readonly Card[])[], trump: StandardSuit, leader: SeatIndex, on: Readonly<Record<string, boolean>> = {}): HandState => {
  const s = toPlay(deal(1, rules(on)), trump);
  if (s.phase.kind !== 'playing') throw new Error('expected play');
  return { ...s, hands: hands as HandState['hands'], phase: { ...s.phase, currentPlayer: leader, trick: { ...s.phase.trick, leader, plays: [], leadSuit: null } } } as HandState;
};
const play = (s: HandState, card: Card): HandState => {
  if (s.phase.kind !== 'playing') throw new Error('not playing');
  return applyMove(rook, s, { kind: 'play', seat: s.phase.currentPlayer, card });
};
const legalIds = (s: HandState, seat: SeatIndex): readonly string[] => rook.legalMoves(s, seat).map((x) => x.id);

describe('the pack, the deal and the auction', () => {
  it('41 cards: 5 to 14 in four colours and one bird, 120 points in all', () => {
    const deck = buildDeck(rook.deck);
    expect(deck).toHaveLength(41);
    expect(deck.filter(isRook)).toHaveLength(1);
    expect(Math.min(...deck.filter((x) => !isRook(x)).map((x) => x.rank))).toBe(5);
    expect(countersIn(deck)).toBe(120);
  });

  it('deals nine each and five to the nest, and opens on the dealer’s left', () => {
    const s = deal(4);
    expect(s.hands.map((h) => h.length)).toEqual([9, 9, 9, 9]);
    expect(s.kitty).toHaveLength(NEST_SIZE);
    expect(toCall(s)).toBe((s.dealer + 1) % 4);
    expect(s.standing).toEqual({ scores: [0, 0, 0, 0], target: 300 });
  });

  it('bids run from 70 to 120 in fives, each over the last', () => {
    const s = deal(2);
    expect(legalNow(s)).toEqual(['pass', ...Array.from({ length: 11 }, (_, i) => String(70 + 5 * i))]);
    expect(legalNow(call(s, bid(100)))).toEqual(['pass', '105', '110', '115', '120']);
    expect(() => call(s, bid(72))).toThrow();
    expect(() => call(s, bid(65))).toThrow();
    expect(() => call(s, bid(125))).toThrow();
  });

  it('a pass is final: the bidding goes round without the seats that passed', () => {
    const s0 = deal(2);
    const first = toCall(s0);
    const s = calls(s0, bid(70), pass, bid(75), pass);
    // Second and fourth are out: the turn is back with the first bidder, then the third.
    expect(toCall(s)).toBe(first);
    expect(toCall(call(s, bid(80)))).toBe((first + 2) % 4);
    const done = calls(s, bid(80), pass);
    expect(done.phase.kind).toBe('trumpSelection');
    expect(done.contract).toMatchObject({ level: 80, declarer: first, trumpToName: true, noDummy: true });
  });

  it('a bid of 120 ends the auction at once', () => {
    const s = calls(deal(2), bid(MAX_BID));
    expect(s.phase.kind).toBe('trumpSelection');
    expect(s.contract?.level).toBe(120);
  });

  it('the dealer is stuck at 70 when the other three pass, and the fallback move bids it', () => {
    const s = calls(deal(2), pass, pass, pass);
    expect(toCall(s)).toBe(s.dealer);
    expect(legalNow(s)).toEqual([String(MIN_BID)]);
    const move = fallbackMove(rook, s, s.dealer)!;
    expect(move).toMatchObject({ kind: 'call', call: { kind: 'bid', level: 70 } });
    expect(applyMove(rook, s, move).contract?.declarer).toBe(s.dealer);
  });
});

describe('the nest, then the trump', () => {
  it('the bidder takes the nest, lays any five away, and only then names the colour', () => {
    const s0 = deal(5);
    const bidder = toCall(s0);
    const nest = s0.kitty!;
    let s = calls(s0, bid(85), pass, pass, pass);
    expect(s.phase).toMatchObject({ kind: 'trumpSelection', toAct: bidder, awaitingDiscard: true });
    expect(s.hands[bidder]).toHaveLength(14);
    expect(nest.every((k) => s.hands[bidder].some((x) => x.id === k.id))).toBe(true);
    expect(s.trump.suit).toBeNull();
    // Nothing may be named while cards are still to be laid away, and any card may go (the bird too).
    expect(legalTrumpCalls(s, bidder).every((k) => k.kind === 'discard')).toBe(true);
    expect(legalTrumpCalls(s, bidder)).toHaveLength(14);
    const away: string[] = [];
    for (let i = 0; i < NEST_SIZE; i++) {
      const card = s.hands[bidder][0]!;
      away.push(card.id);
      s = discard(s, card);
    }
    expect(s.hands[bidder]).toHaveLength(9);
    expect(s.kitty!.map((x) => x.id)).toEqual(away);
    expect(s.phase).toMatchObject({ kind: 'trumpSelection', toAct: bidder });
    expect(legalTrumpCalls(s, bidder).map((k) => (k.kind === 'name' ? k.suit : k.kind)).sort()).toEqual(['clubs', 'diamonds', 'hearts', 'spades']);
    s = name(s, 'clubs');
    expect(s.trump.suit).toBe('clubs');
    expect(s.contract).toMatchObject({ level: 85, strain: 'clubs', declarer: bidder });
    // The dealer's left leads, whoever won the bid.
    expect(s.phase).toMatchObject({ kind: 'playing', currentPlayer: (s.dealer + 1) % 4 });
  });

  it('only the bidder discards and names', () => {
    const s = calls(deal(5), bid(85), pass, pass, pass);
    const other = ((actor(s) + 1) % 4) as SeatIndex;
    expect(legalTrumpCalls(s, other)).toEqual([]);
    expect(() => applyMove(rook, s, { kind: 'trumpCall', seat: other, call: { kind: 'name', suit: 'hearts' } })).toThrow();
  });
});

describe('the bird', () => {
  const ranking = (on: Readonly<Record<string, boolean>> = {}) => rankingOf(rook, toPlay(deal(1, rules(on)), 'hearts'));

  it('is the highest trump, over the 14', () => {
    const r = ranking();
    expect(r.effectiveSuit(BIRD, 'hearts')).toBe('hearts');
    expect(r.rankValue(BIRD, 'hearts')).toBeGreaterThan(r.rankValue(c('hearts', 14), 'hearts'));
    const plays = [
      { seat: 0 as SeatIndex, card: c('spades', 14) },
      { seat: 1 as SeatIndex, card: c('hearts', 14) },
      { seat: 2 as SeatIndex, card: BIRD },
      { seat: 3 as SeatIndex, card: c('spades', 13) },
    ];
    expect(determineWinner(plays, 'spades', 'hearts', r)).toBe(2);
  });

  it('may be played to any trick, even holding the colour led', () => {
    const s = table([[c('spades', 9)], [BIRD, c('spades', 5), c('clubs', 7)], [c('spades', 6)], [c('spades', 7)]], 'hearts', 0);
    const led = play(s, c('spades', 9));
    expect([...legalIds(led, 1)].sort()).toEqual(['joker-1', 'spades-5']);
  });

  it('follows a trump lead as a trump, and a led bird calls for trumps', () => {
    const s = table([[c('hearts', 9)], [BIRD, c('spades', 5)], [BIRD, c('hearts', 6), c('spades', 7)], [c('spades', 8)]], 'hearts', 0);
    expect(legalIds(play(s, c('hearts', 9)), 1)).toEqual(['joker-1']);
    const lead = table([[BIRD, c('clubs', 5)], [c('hearts', 6), c('spades', 7)], [c('spades', 6)], [c('spades', 8)]], 'hearts', 0);
    expect(legalIds(play(lead, BIRD), 1)).toEqual(['hearts-6']);
  });

  it('playing it on a side colour shows no void in that colour', () => {
    const s = table([[c('spades', 9), c('clubs', 5)], [BIRD, c('spades', 5)], [c('spades', 6), c('clubs', 6)], [c('spades', 7), c('clubs', 7)]], 'hearts', 0);
    let t = play(s, c('spades', 9));
    t = play(t, BIRD);
    t = play(t, c('spades', 6));
    t = play(t, c('spades', 7));
    expect(t.completedTricks[0]!.winner).toBe(1);
    expect(computeTableMemory(t, rankingOf(rook, t)).voids[1]?.spades).not.toBe(true);
  });

  it('house rule: the Rook low ranks under the 5 of trumps and still beats a side colour', () => {
    const r = ranking({ [ROOK_LOW]: true });
    expect(r.rankValue(BIRD, 'hearts')).toBeLessThan(r.rankValue(c('hearts', 5), 'hearts'));
    const plays = [
      { seat: 0 as SeatIndex, card: c('spades', 14) },
      { seat: 1 as SeatIndex, card: BIRD },
      { seat: 2 as SeatIndex, card: c('spades', 13) },
      { seat: 3 as SeatIndex, card: c('spades', 12) },
    ];
    expect(determineWinner(plays, 'spades', 'hearts', r)).toBe(1);
    expect(determineWinner([plays[0]!, plays[1]!, { seat: 2, card: c('hearts', 5) }, plays[3]!], 'spades', 'hearts', r)).toBe(2);
  });

  it('house rule: the Rook follows like any trump', () => {
    const s = table([[c('spades', 9)], [BIRD, c('spades', 5), c('clubs', 7)], [c('spades', 6)], [c('spades', 7)]], 'hearts', 0, { [ROOK_FOLLOWS]: true });
    expect(legalIds(play(s, c('spades', 9)), 1)).toEqual(['spades-5']);
  });
});

describe('the scoring', () => {
  /** A finished hand: a bid of `level` by seat `declarer`, the bidders taking `taken` of the 120. */
  const scored = (level: number, taken: number) => {
    // Search dealt hands for one that ends on the wanted count, rather than build nine tricks by hand.
    for (let seed = 1; seed < 4000; seed++) {
      const end = finish(toPlay(deal(seed), 'hearts', level));
      const side = end.contract!.declarer % 2;
      if (rookPoints(end)[side] === taken) return { end, side, other: 1 - side };
    }
    throw new Error(`no deal found with the bidders on ${taken}`);
  };

  it('the two sides share the 120, the nest going with the last trick', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const end = finish(toPlay(deal(seed), 'spades'));
      const [a, b] = rookPoints(end);
      expect(a + b).toBe(120);
      const result = rookHandScores(end)!;
      expect(result.nest).toBe(countersIn(end.kitty!));
      expect(result.nestTo).toBe(end.completedTricks[8]!.winner % 2);
    }
  });

  it('before the last trick the nest is nobody’s', () => {
    let s = toPlay(deal(3), 'spades');
    while (s.completedTricks.length < 8) s = applyMove(rook, s, fallbackMove(rook, s, s.phase.kind === 'playing' ? s.phase.currentPlayer : 0)!);
    const [a, b] = rookPoints(s);
    const inTricks = s.completedTricks.reduce((n, t) => n + countersIn(t.plays.map((p) => p.card)), 0);
    expect(a + b).toBe(inTricks);
  });

  it('a made bid scores what the side took, and the defenders theirs', () => {
    const { end, side, other } = scored(70, 85);
    const r = rookHandScores(end)!;
    expect(r.made).toBe(true);
    expect(r.scores[side]).toBe(85);
    expect(r.scores[other]).toBe(35);
    const hand = rook.scoring(end).handScores;
    expect(hand[side]).toBe(85);
    expect(hand[side + 2]).toBe(85);
    expect(hand[other]).toBe(35);
  });

  it('exactly the bid is made; five short is set, and costs the bid while the defenders keep theirs', () => {
    expect(rookHandScores(scored(85, 85).end)!.made).toBe(true);
    const { end, side, other } = scored(90, 85);
    const r = rookHandScores(end)!;
    expect(r.made).toBe(false);
    expect(r.scores[side]).toBe(-90);
    expect(r.scores[other]).toBe(35);
  });
});

describe('the match', () => {
  it('is to 300, with 200 and 500 offered', () => {
    expect(rook.defaultTargetScore).toBe(300);
    expect(rook.targetScorePresets).toEqual([200, 300, 500]);
  });

  it('bot matches finish with a partnership as the winner, at every level of bot, under every house rule', () => {
    for (const bot of [randomBot, noviceBot, tacticianBot]) {
      for (const on of [{}, { [ROOK_LOW]: true }, { [ROOK_FOLLOWS]: true }]) {
        const run = playMatch(rook, [bot, bot, bot, bot], 11, { houseRules: on });
        expect(run.decided).toBe(true);
        expect([...run.winners].sort()).toSatisfy((w: number[]) => w.join() === '0,2' || w.join() === '1,3');
      }
    }
  });

  it('the Forecaster plays a whole match with legal moves', () => {
    const run = playMatch(rook, [forecasterBot, tacticianBot, forecasterBot, tacticianBot], 5, { targetScore: 200 });
    expect(run.decided).toBe(true);
  }, budget(120_000));
});

describe('the bots', () => {
  const ctx = (state: HandState, seat: SeatIndex) => ({ state, def: rook, seat, rng: mulberry32(1) });

  it('a hand full of trumps with the bird bids on over 90; a hand with nothing lets it go', () => {
    const strong = [BIRD, c('hearts', 14), c('hearts', 13), c('hearts', 12), c('hearts', 11), c('hearts', 10), c('spades', 14), c('clubs', 14), c('diamonds', 14)];
    const weak = [c('hearts', 6), c('hearts', 7), c('spades', 6), c('spades', 8), c('clubs', 6), c('clubs', 9), c('diamonds', 7), c('diamonds', 8), c('diamonds', 9)];
    expect(bestTrump(strong).suit).toBe('hearts');
    expect(bestTrump(strong).expected).toBeGreaterThan(bestTrump(weak).expected + 30);
    const s = call(deal(1), bid(90));
    const seat = toCall(s);
    const holding = (hand: readonly Card[]): HandState => ({ ...s, hands: s.hands.map((h, i) => (i === seat ? hand : h)) }) as unknown as HandState;
    expect(rookCall(ctx(holding(strong), seat))).toMatchObject({ kind: 'bid', level: 95 });
    expect(rookCall(ctx(holding(weak), seat))).toEqual(pass);
  });

  it('bids the least it may when stuck, and never outside the legal calls', () => {
    const s = calls(deal(2), pass, pass, pass);
    expect(rookCall(ctx(s, s.dealer))).toMatchObject({ kind: 'bid', level: 70 });
    for (let seed = 1; seed <= 60; seed++) {
      let st = deal(seed);
      while (st.phase.kind === 'auction') {
        const k = rookCall(ctx(st, st.phase.toCall));
        expect(legalNow(st)).toContain(k.kind === 'bid' ? String(k.level) : k.kind);
        st = call(st, k);
      }
    }
  });

  it('keeps the bird and its trumps, lays five away and names its longest colour', () => {
    for (let seed = 1; seed <= 60; seed++) {
      let s = calls(deal(seed), bid(80), pass, pass, pass);
      const bidder = actor(s);
      const held = s.hands[bidder];
      for (let i = 0; i < NEST_SIZE; i++) s = applyMove(rook, s, { kind: 'trumpCall', seat: bidder, call: rookTrumpCall(ctx(s, bidder)) });
      const named = rookTrumpCall(ctx(s, bidder));
      expect(named.kind).toBe('name');
      const suit = (named as { suit: StandardSuit }).suit;
      expect(suit).toBe(colourToName(s.hands[bidder]));
      if (held.some(isRook)) expect(s.hands[bidder].some(isRook)).toBe(true);
      // No trump is laid away while a side card could go instead.
      const trumpsHeld = held.filter((x) => x.suit === suit).length;
      expect(s.hands[bidder].filter((x) => x.suit === suit).length).toBe(Math.min(trumpsHeld, 9 - (held.some(isRook) ? 1 : 0)));
    }
  });

  it('the Random bot bids only the least it may, never a wild 120', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = deal(seed);
      const k = randomLegalCall({ state: s, def: rook, seat: toCall(s), rng: mulberry32(seed) });
      expect(k.kind === 'pass' || (k.kind === 'bid' && k.level === MIN_BID)).toBe(true);
    }
  });
});

describe('what a seat may know', () => {
  it('the wire shows the nest to the bidder alone, and never during the auction', () => {
    const s0 = deal(6);
    const nestIds = s0.kitty!.map((x) => x.id);
    for (const seat of [0, 1, 2, 3] as SeatIndex[]) {
      const view = projectHandFor(s0, seat);
      expect(view.kitty).toEqual({ count: 5 });
      for (const id of nestIds) if (!s0.hands[seat].some((x) => x.id === id)) expect(JSON.stringify(view).includes(`"${id}"`)).toBe(false);
    }
    const s = toPlay(s0, 'clubs');
    const bidder = s.contract!.declarer;
    const away = s.kitty!.map((x) => x.id);
    for (const seat of [0, 1, 2, 3] as SeatIndex[]) {
      const view = projectHandFor(s, seat);
      if (seat === bidder) expect(view.kitty?.cards?.map((x) => x.id)).toEqual(away);
      else {
        expect(view.kitty).toEqual({ count: 5 });
        for (const id of away) expect(JSON.stringify(view).includes(`"${id}"`)).toBe(false);
      }
    }
    const watching = JSON.stringify(projectForSpectator(s));
    for (const id of away) expect(watching.includes(`"${id}"`)).toBe(false);
  });

  it('a client holding five card backs for the nest reaches the same score as the server', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const end = finish(toPlay(deal(seed), 'diamonds'));
      const truth = rookHandScores(end)!;
      for (const seat of [0, 1, 2, 3] as SeatIndex[]) {
        const rebuilt = reconstructStateFromPlayerView(projectHandFor(end, seat));
        expect(rookHandScores(rebuilt)).toEqual(truth);
      }
    }
  });

  it('the bidder’s samples never deal out the cards it laid away; another seat’s samples leave five unseen', () => {
    const s = toPlay(deal(7), 'spades');
    const bidder = s.contract!.declarer;
    const away = new Set(s.kitty!.map((x) => x.id));
    const other = ((bidder + 1) % 4) as SeatIndex;
    for (let i = 0; i < 25; i++) {
      const mine = determinize(rook, s, bidder, mulberry32(i));
      expect(mine.hands.flat().some((x) => away.has(x.id))).toBe(false);
      expect(mine.kitty!.map((x) => x.id)).toEqual([...away]);
      const theirs = determinize(rook, s, other, mulberry32(i));
      const dealt = new Set(theirs.hands.flat().map((x) => x.id));
      expect(theirs.kitty).toHaveLength(5);
      expect(theirs.kitty!.some((x) => dealt.has(x.id))).toBe(false);
      expect(dealt.size).toBe(36);
    }
  });

  it('the schema takes a bid to 120 and a named colour', () => {
    const msg = (move: unknown) => parseClientMessage({ kind: 'move', playerId: 'p-1', seq: 0, basedOnStateVersion: 0, move });
    expect(msg({ kind: 'call', seat: 0, call: { kind: 'bid', level: 120, strain: 'notrump' } }).ok).toBe(true);
    expect(msg({ kind: 'trumpCall', seat: 0, call: { kind: 'name', suit: 'clubs' } }).ok).toBe(true);
  });
});
