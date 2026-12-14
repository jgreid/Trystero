// Bid Whist and the seams it needs: the 54-card pack with two jokers and a
// six-card kitty, the one-round auction (3 to 7, uptown / downtown / no
// trump, no trump over a trump bid of the same number, the stuck dealer), the
// step where the bidder names the trump suit or the direction and then takes
// the kitty, the per-hand rankings (`GameDef.rankingFor`: downtown's order,
// the jokers as top trumps, dead jokers at no trump via `CardRanking.nullSuit`),
// the scoring (the kitty as the first book, no trump doubled, the house
// rules), the match rule (7 wins, −7 loses), the wire, and the bots: the
// bidder, the Random bot's modest bids, and whole bot-played matches.
import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../src/core/engine.js';
import { fallbackMove, randomLegalCall } from '../src/core/botMove.js';
import type { BidDirection, Call, Card, HandState, Level, MatchState, SeatIndex, StandardSuit } from '../src/core/types.js';
import { rankingOf } from '../src/core/types.js';
import { bidWhist, fiveHundred, whist } from '../src/games/index.js';
import {
  BID_WHIST_AUCTION,
  DEFENDERS_SCORE,
  DOWNTOWN_OUTRANKS,
  DOWNTOWN_RANKING,
  MINIMUM_FOUR,
  UPTOWN_RANKING,
  bidWhistContractLabel,
  bidWhistHandScores,
} from '../src/modules/bidWhist.js';
import { protocolLegalCalls } from '../src/modules/auction.js';
import { buildDeck } from '../src/modules/deck.js';
import { computeTableMemory } from '../src/modules/memory.js';
import { mulberry32 } from '../src/modules/prng.js';
import { determineWinner } from '../src/modules/trickWinner.js';
import { legalTrumpCalls } from '../src/modules/trumpSelection.js';
import { forecasterBot, randomBot, specialistBot, tacticianBot } from '../src/bots/index.js';
import { bestNoTrump, bestSuit, bidWhistCall, expectedBooks } from '../src/bots/bidWhistBot.js';
import { playMatch } from '../src/sim/runner.js';
import { parseClientMessage } from '../src/wire/schema.js';
import { projectHandFor } from '../src/wire/view.js';
import { reconstructStateFromPlayerView } from '../src/wire/reconstruct.js';

const c = (suit: Card['suit'], rank: number): Card => ({ suit, rank, id: `${suit}-${rank}` });
const LITTLE: Card = { suit: 'joker', rank: 16, id: 'joker-1' };
const BIG: Card = { suit: 'joker', rank: 17, id: 'joker-2' };
const rules = (on: Readonly<Record<string, boolean>> = {}): MatchState => makeMatch(bidWhist, { houseRules: on });
const deal = (seed = 1, match: MatchState = rules()): HandState => dealHand(bidWhist, match, mulberry32(seed));
const pass: Call = { kind: 'pass' };
const bid = (level: Level, direction?: BidDirection): Call => ({ kind: 'bid', level, strain: 'notrump', ...(direction ? { direction } : {}) });
const call = (s: HandState, k: Call): HandState => {
  if (s.phase.kind !== 'auction') throw new Error('not in the auction');
  return applyMove(bidWhist, s, { kind: 'call', seat: s.phase.toCall, call: k });
};
const calls = (s: HandState, ...ks: readonly Call[]): HandState => ks.reduce(call, s);
const legalNow = (s: HandState): readonly string[] => {
  if (s.phase.kind !== 'auction') throw new Error('not in the auction');
  const side = s.phase.toCall % 2 === 0 ? 0 : 1;
  return protocolLegalCalls(BID_WHIST_AUCTION, s.phase, side, bidWhist.partnerships!, s.houseRules).map((k) =>
    k.kind === 'bid' ? BID_WHIST_AUCTION.bidLabel!(k) : k.kind,
  );
};
const actor = (s: HandState): SeatIndex => {
  if (s.phase.kind !== 'trumpSelection') throw new Error('not naming or discarding');
  return s.phase.toAct;
};
const name = (s: HandState, suit: StandardSuit): HandState =>
  applyMove(bidWhist, s, { kind: 'trumpCall', seat: actor(s), call: { kind: 'name', suit } });
const direct = (s: HandState, direction: BidDirection): HandState =>
  applyMove(bidWhist, s, { kind: 'trumpCall', seat: actor(s), call: { kind: 'direction', direction } });
/** Discard the first six cards the bidder holds. */
const discardSix = (s: HandState): HandState => {
  let st = s;
  for (let i = 0; i < 6; i++) {
    const seat = actor(st);
    st = applyMove(bidWhist, st, { kind: 'trumpCall', seat, call: { kind: 'discard', card: st.hands[seat][0]! } });
  }
  return st;
};

/** A scored-looking hand: the bidding side (declarer and partner) won `tricks` of the twelve. */
function finished(
  tricks: number,
  level: Level,
  opts: { trump?: StandardSuit | null; direction?: BidDirection; on?: Readonly<Record<string, boolean>>; declarer?: SeatIndex } = {},
): HandState {
  const declarer = opts.declarer ?? 0;
  const trump = opts.trump === undefined ? 'spades' : opts.trump;
  const filler = [c('clubs', 2), c('clubs', 3), c('clubs', 4), c('clubs', 5)];
  const base = deal(1, rules(opts.on));
  const wonCards = [0, 1, 2, 3].map((seat) =>
    seat === declarer ? Array.from({ length: tricks }, () => filler).flat() : seat === (declarer + 1) % 4 ? Array.from({ length: 12 - tricks }, () => filler).flat() : [],
  ) as unknown as HandState['wonCards'];
  return {
    ...base,
    trump: { suit: trump, ineligible: null },
    wonCards,
    contract: {
      level,
      strain: trump ?? 'notrump',
      doubling: 'none',
      declarer,
      dummy: ((declarer + 2) % 4) as SeatIndex,
      noDummy: true,
      direction: opts.direction ?? 'up',
    },
  };
}

describe('the pack, the deal and the auction', () => {
  it('54 cards with a little and a big joker, each its own card', () => {
    const deck = buildDeck(bidWhist.deck);
    expect(deck).toHaveLength(54);
    expect(new Set(deck.map((k) => k.id)).size).toBe(54);
    expect(deck.filter((k) => k.suit === 'joker').map((k) => [k.id, k.rank])).toEqual([['joker-1', 16], ['joker-2', 17]]);
    // Five Hundred's single joker keeps its id and rank.
    expect(buildDeck(fiveHundred.deck).filter((k) => k.suit === 'joker')).toEqual([{ suit: 'joker', rank: 15, id: 'joker-1' }]);
  });

  it('deals twelve each and six to the kitty, and opens on the dealer’s left', () => {
    const s = deal();
    expect(s.hands.map((h) => h.length)).toEqual([12, 12, 12, 12]);
    expect(s.kitty).toHaveLength(6);
    expect(s.phase.kind === 'auction' && s.phase.toCall).toBe((s.dealer + 1) % 4);
    expect(legalNow(s)).toHaveLength(16);
    expect(legalNow(s).slice(0, 4)).toEqual(['pass', '3 uptown', '3 downtown', '3 no trump']);
  });

  it('a bid must outrank the last: a higher number, or no trump at the same number', () => {
    const s = call(deal(), bid(4, 'up'));
    expect(legalNow(s).slice(0, 3)).toEqual(['pass', '4 no trump', '5 uptown']);
    expect(() => call(s, bid(4, 'down'))).toThrow();
    expect(() => call(s, bid(3))).toThrow();
    const nt = call(s, bid(4));
    expect(legalNow(nt).slice(0, 2)).toEqual(['pass', '5 uptown']);
  });

  it('house rule: downtown beats uptown at the same number, and not the other way', () => {
    const on = rules({ [DOWNTOWN_OUTRANKS]: true });
    expect(legalNow(call(deal(1, on), bid(4, 'up'))).slice(0, 3)).toEqual(['pass', '4 downtown', '4 no trump']);
    expect(legalNow(call(deal(1, on), bid(4, 'down'))).slice(0, 3)).toEqual(['pass', '4 no trump', '5 uptown']);
  });

  it('one round: four calls end it, and the last bid is the contract', () => {
    const s = calls(deal(), bid(3, 'down'), pass, bid(5, 'up'), pass);
    expect(s.phase.kind).toBe('trumpSelection');
    expect(s.contract).toMatchObject({ level: 5, direction: 'up', trumpToName: true, noDummy: true, declarer: (s.dealer + 3) % 4 });
    expect(bidWhistContractLabel(s.contract!)).toBe('5 uptown');
  });

  it('a stuck dealer cannot pass, and the fallback move bids for them', () => {
    const s = calls(deal(), pass, pass, pass);
    expect(legalNow(s)[0]).toBe('3 uptown');
    expect(() => call(s, pass)).toThrow();
    expect(fallbackMove(bidWhist, s, s.dealer)).toEqual({ kind: 'call', seat: s.dealer, call: bid(3, 'up') });
  });

  it('house rule: no bids of three', () => {
    const s = deal(1, rules({ [MINIMUM_FOUR]: true }));
    expect(legalNow(s).slice(0, 2)).toEqual(['pass', '4 uptown']);
    expect(legalNow(calls(s, pass, pass, pass))[0]).toBe('4 uptown');
  });
});

describe('naming and the kitty', () => {
  it('a trump bid: the bidder names the suit, takes the kitty, discards six and leads', () => {
    const won = calls(deal(), bid(4, 'down'), pass, pass, pass);
    const bidder = won.contract!.declarer;
    expect(won.phase).toMatchObject({ kind: 'trumpSelection', toAct: bidder, namer: bidder, kittyNext: true });
    expect(legalTrumpCalls(won, bidder).map((k) => k.kind)).toEqual(['name', 'name', 'name', 'name']);
    // Nobody has seen the kitty yet.
    expect(won.hands[bidder]).toHaveLength(12);
    const named = name(won, 'hearts');
    expect(named.trump.suit).toBe('hearts');
    expect(named.contract).toMatchObject({ strain: 'hearts', direction: 'down' });
    expect(named.contract!.trumpToName).toBeUndefined();
    expect(bidWhistContractLabel(named.contract!)).toBe('4♥ downtown');
    expect(named.hands[bidder]).toHaveLength(18);
    expect(named.phase).toMatchObject({ awaitingDiscard: true, discards: 6 });
    const ready = discardSix(named);
    expect(ready.phase.kind === 'playing' && ready.phase.currentPlayer).toBe(bidder);
    expect(ready.hands[bidder]).toHaveLength(12);
    expect(ready.kitty).toHaveLength(6);
  });

  it('a no-trump bid: the bidder says uptown or downtown instead', () => {
    const won = calls(deal(), bid(3), pass, pass, pass);
    const bidder = won.contract!.declarer;
    expect(won.contract!.direction).toBeUndefined();
    expect(bidWhistContractLabel(won.contract!)).toBe('3 no trump');
    expect(legalTrumpCalls(won, bidder)).toEqual([{ kind: 'direction', direction: 'up' }, { kind: 'direction', direction: 'down' }]);
    expect(() => name(won, 'spades')).toThrow();
    const said = direct(won, 'down');
    expect(said.trump.suit).toBeNull();
    expect(said.contract).toMatchObject({ strain: 'notrump', direction: 'down' });
    expect(bidWhistContractLabel(said.contract!)).toBe('3 no trump, downtown');
    expect(said.hands[bidder]).toHaveLength(18);
    expect(rankingOf(bidWhist, said)).toBe(DOWNTOWN_RANKING);
  });

  it('only the bidder names', () => {
    const won = calls(deal(), bid(4, 'up'), pass, pass, pass);
    const other = ((won.contract!.declarer + 1) % 4) as SeatIndex;
    expect(() => applyMove(bidWhist, won, { kind: 'trumpCall', seat: other, call: { kind: 'name', suit: 'spades' } })).toThrow();
  });
});

describe('the rankings', () => {
  const seats = (cards: readonly Card[]) => cards.map((card, i) => ({ seat: i as SeatIndex, card }));

  it('uptown is the printed order; downtown keeps the ace on top and turns the rest over', () => {
    const order = (ranking: typeof UPTOWN_RANKING) =>
      [14, 13, 7, 3, 2].sort((a, b) => ranking.rankValue(c('hearts', b), 'spades') - ranking.rankValue(c('hearts', a), 'spades'));
    expect(order(UPTOWN_RANKING)).toEqual([14, 13, 7, 3, 2]);
    expect(order(DOWNTOWN_RANKING)).toEqual([14, 2, 3, 7, 13]);
  });

  it('with a trump suit the big joker beats the little joker beats the ace of trumps, either way up', () => {
    for (const ranking of [UPTOWN_RANKING, DOWNTOWN_RANKING]) {
      expect(ranking.effectiveSuit(BIG, 'spades')).toBe('spades');
      const plays = seats([c('spades', 14), LITTLE, BIG, c('spades', 2)]);
      expect(determineWinner(plays, 'spades', 'spades', ranking)).toBe(2);
      expect(determineWinner(plays.slice(0, 2), 'spades', 'spades', ranking)).toBe(1);
    }
  });

  it('downtown a two beats a king, and a low trump still beats a side-suit ace', () => {
    expect(determineWinner(seats([c('hearts', 13), c('hearts', 2), c('hearts', 9), c('hearts', 14)]), 'hearts', 'spades', DOWNTOWN_RANKING)).toBe(3);
    expect(determineWinner(seats([c('hearts', 13), c('hearts', 2), c('hearts', 9), c('hearts', 5)]), 'hearts', 'spades', DOWNTOWN_RANKING)).toBe(1);
    expect(determineWinner(seats([c('hearts', 14), c('spades', 13), c('hearts', 9), c('hearts', 5)]), 'hearts', 'spades', DOWNTOWN_RANKING)).toBe(1);
  });

  it('at no trump a joker never wins, and a led joker lets the next card set the suit', () => {
    expect(determineWinner(seats([c('hearts', 3), BIG, LITTLE, c('hearts', 2)]), 'hearts', null, UPTOWN_RANKING)).toBe(0);
    // Joker led: the lead stays open, then hearts are the suit.
    const s0 = direct(calls(deal(7), bid(3), pass, pass, pass), 'up');
    const bidder = s0.contract!.declarer;
    const next = ((bidder + 1) % 4) as SeatIndex;
    const rigged: HandState = {
      ...discardSix(s0),
      hands: [0, 1, 2, 3].map((seat) =>
        seat === bidder ? [BIG, c('clubs', 2)] : seat === next ? [c('hearts', 5), c('clubs', 9)] : seat === (bidder + 2) % 4 ? [c('hearts', 9), c('clubs', 3)] : [c('spades', 14), c('hearts', 4)],
      ) as unknown as HandState['hands'],
    };
    const led = applyMove(bidWhist, rigged, { kind: 'play', seat: bidder, card: BIG });
    expect(led.phase.kind === 'playing' && led.phase.trick.leadSuit).toBe('joker');
    // Anything may follow a led joker.
    expect(bidWhist.legalMoves(led, next).map((k) => k.id)).toEqual(['hearts-5', 'clubs-9']);
    const fixed = applyMove(bidWhist, led, { kind: 'play', seat: next, card: c('hearts', 5) });
    expect(fixed.phase.kind === 'playing' && fixed.phase.trick.leadSuit).toBe('hearts');
    const third = ((bidder + 2) % 4) as SeatIndex;
    expect(bidWhist.legalMoves(fixed, third).map((k) => k.id)).toEqual(['hearts-9']);
    const after = applyMove(bidWhist, applyMove(bidWhist, fixed, { kind: 'play', seat: third, card: c('hearts', 9) }), {
      kind: 'play',
      seat: ((bidder + 3) % 4) as SeatIndex,
      card: c('hearts', 4),
    });
    expect(after.completedTricks[0]!.winner).toBe(third);
    // The joker's leader showed no void in hearts; nobody did.
    expect(computeTableMemory(after, rankingOf(bidWhist, after)).voids.every((v) => !v.hearts)).toBe(true);
  });

  it('at no trump a joker may be played only when void in the suit led', () => {
    const s0 = discardSix(direct(calls(deal(7), bid(3), pass, pass, pass), 'up'));
    const bidder = s0.contract!.declarer;
    const next = ((bidder + 1) % 4) as SeatIndex;
    const withHands = (nextHand: readonly Card[]): HandState => ({
      ...s0,
      hands: [0, 1, 2, 3].map((seat) => (seat === bidder ? [c('hearts', 3)] : seat === next ? nextHand : [c('clubs', 3)])) as unknown as HandState['hands'],
    });
    const follow = applyMove(bidWhist, withHands([LITTLE, c('hearts', 5)]), { kind: 'play', seat: bidder, card: c('hearts', 3) });
    expect(bidWhist.legalMoves(follow, next).map((k) => k.id)).toEqual(['hearts-5']);
    const voided = applyMove(bidWhist, withHands([LITTLE, c('clubs', 5)]), { kind: 'play', seat: bidder, card: c('hearts', 3) });
    expect(bidWhist.legalMoves(voided, next).map((k) => k.id)).toEqual(['joker-1', 'clubs-5']);
  });

  it('with a trump suit a joker follows trumps', () => {
    const s0 = discardSix(name(calls(deal(7), bid(3, 'up'), pass, pass, pass), 'spades'));
    const bidder = s0.contract!.declarer;
    const next = ((bidder + 1) % 4) as SeatIndex;
    const rigged: HandState = {
      ...s0,
      hands: [0, 1, 2, 3].map((seat) => (seat === bidder ? [c('spades', 3)] : seat === next ? [LITTLE, c('hearts', 5)] : [c('clubs', 3)])) as unknown as HandState['hands'],
    };
    const led = applyMove(bidWhist, rigged, { kind: 'play', seat: bidder, card: c('spades', 3) });
    expect(bidWhist.legalMoves(led, next).map((k) => k.id)).toEqual(['joker-1']);
  });

  it('a game without a per-hand ranking is untouched', () => {
    const s = dealHand(whist, makeMatch(whist), mulberry32(1));
    expect(rankingOf(whist, s).rankValue(c('hearts', 13), null)).toBe(13);
  });
});

describe('the scoring', () => {
  it('the kitty is the first book: eight tricks make a bid of three', () => {
    expect(bidWhistHandScores(finished(8, 3))).toMatchObject({ books: 9, made: true, bidders: 3, defenders: 0 });
    expect(bidWhistHandScores(finished(7, 3))).toMatchObject({ books: 8, made: false, bidders: -3, defenders: 0 });
  });

  it('a made bid scores every book over six, whatever the bid', () => {
    expect(bidWhistHandScores(finished(10, 3))!.bidders).toBe(5);
    expect(bidWhistHandScores(finished(12, 4))).toMatchObject({ books: 13, bidders: 7 });
  });

  it('no trump counts double, made or set', () => {
    expect(bidWhistHandScores(finished(9, 4, { trump: null }))).toMatchObject({ noTrump: true, bidders: 8 });
    expect(bidWhistHandScores(finished(8, 4, { trump: null }))!.bidders).toBe(-8);
  });

  it('both partners get the side’s score and the defenders nothing', () => {
    const r = bidWhist.scoring(finished(9, 4, { declarer: 1 }));
    expect([...r.handScores]).toEqual([0, 4, 0, 4]);
    expect(r.breakdown[1]).toMatchObject({ bidders: true, made: true, books: 10, level: 4, trump: 'spades' });
    expect(r.breakdown[0]).toMatchObject({ bidders: false, books: 3 });
  });

  it('house rule: the defenders score their books over six', () => {
    const on = { [DEFENDERS_SCORE]: true };
    expect(bidWhistHandScores(finished(4, 3, { on }))).toMatchObject({ books: 5, bidders: -3, defenders: 2 });
    expect(bidWhistHandScores(finished(4, 3, { on, trump: null }))!.defenders).toBe(4);
    expect(bidWhistHandScores(finished(8, 3, { on }))!.defenders).toBe(0);
  });
});

describe('the match', () => {
  const scored = (s: HandState): HandState => ({ ...s, phase: { kind: 'scoring', result: bidWhist.scoring(s) } });
  const after = (scores: readonly [number, number, number, number], s: HandState): MatchState =>
    finalizeHand(bidWhist, scored(s), { ...rules(), cumulativeScores: scores });

  it('first side to 7 wins', () => {
    const m = after([4, 0, 4, 0], finished(8, 3));
    expect([...m.cumulativeScores]).toEqual([7, 0, 7, 0]);
    expect(m.winners).toEqual([0, 2]);
  });

  it('a side driven to −7 loses, though nobody reached 7', () => {
    const m = after([-4, 2, -4, 2], finished(5, 3));
    expect([...m.cumulativeScores]).toEqual([-7, 2, -7, 2]);
    expect(m.winners).toEqual([1, 3]);
  });

  it('otherwise the match goes on', () => {
    expect(after([3, 2, 3, 2], finished(8, 3)).winners).toBeNull();
  });

  it('bot matches finish with a partnership as the winner, at every level of bot', () => {
    for (const bots of [
      [randomBot, randomBot, randomBot, randomBot],
      [tacticianBot, randomBot, tacticianBot, randomBot],
      [tacticianBot, tacticianBot, tacticianBot, tacticianBot],
      [specialistBot, tacticianBot, specialistBot, tacticianBot],
    ]) {
      for (const seed of [3, 4]) {
        const r = playMatch(bidWhist, bots, seed);
        expect(r.decided).toBe(true);
        expect([...r.winners].sort()).toEqual(r.winners[0]! % 2 === 0 ? [0, 2] : [1, 3]);
      }
    }
  });
});

describe('the bots', () => {
  const strong = [BIG, LITTLE, c('spades', 14), c('spades', 13), c('spades', 12), c('spades', 9), c('spades', 4), c('hearts', 14), c('hearts', 13), c('diamonds', 14), c('clubs', 14), c('clubs', 5)];
  const low = [BIG, LITTLE, c('spades', 14), c('spades', 2), c('spades', 3), c('spades', 4), c('spades', 9), c('hearts', 14), c('hearts', 2), c('diamonds', 14), c('clubs', 2), c('clubs', 3)];
  const weak = [c('spades', 8), c('spades', 7), c('spades', 9), c('hearts', 8), c('hearts', 7), c('hearts', 9), c('diamonds', 8), c('diamonds', 7), c('diamonds', 9), c('clubs', 8), c('clubs', 7), c('clubs', 9)];
  const holding = (s: HandState, hand: readonly Card[]): HandState => {
    if (s.phase.kind !== 'auction') throw new Error('not in the auction');
    const seat = s.phase.toCall;
    return { ...s, hands: s.hands.map((h, i) => (i === seat ? hand : h)) as unknown as HandState['hands'] };
  };
  const ctx = (s: HandState) => ({ state: s, def: bidWhist, seat: (s.phase as { toCall: SeatIndex }).toCall, rng: mulberry32(1) });

  it('the estimate reads a hand through the direction: low cards are honours downtown', () => {
    expect(bestSuit(strong, 'up').suit).toBe('spades');
    expect(bestSuit(strong, 'up').books).toBeGreaterThan(bestSuit(strong, 'down').books);
    expect(bestSuit(low, 'down').books).toBeGreaterThan(bestSuit(low, 'up').books);
    expect(expectedBooks(strong, { direction: 'up', suit: 'spades' })).toBeGreaterThan(expectedBooks(weak, { direction: 'up', suit: 'spades' }) + 2);
    expect(bestNoTrump(low).direction).toBe('down');
  });

  it('bids a strong hand its own way up, passes a weak one, and bids the least when stuck', () => {
    const up = bidWhistCall(ctx(holding(deal(), strong)));
    expect(up).toMatchObject({ kind: 'bid', direction: 'up' });
    const down = bidWhistCall(ctx(holding(deal(), low)));
    expect(down.kind === 'bid' && down.direction !== 'up').toBe(true);
    expect(bidWhistCall(ctx(holding(call(deal(), bid(4, 'up')), weak)))).toEqual(pass);
    const stuck = bidWhistCall(ctx(holding(calls(deal(), pass, pass, pass), weak)));
    expect(stuck).toMatchObject({ kind: 'bid', level: 3 });
  });

  it('names the suit it bid on, and throws the jokers away at no trump', () => {
    const won = holding(deal(), strong);
    const seat = (won.phase as { toCall: SeatIndex }).toCall;
    const toName = calls(won, bid(4, 'up'), pass, pass, pass);
    expect(tacticianBot.chooseTrumpCall!({ state: toName, def: bidWhist, seat, rng: mulberry32(1) })).toEqual({ kind: 'name', suit: 'spades' });
    let nt = direct(calls(won, bid(3), pass, pass, pass), 'up');
    const thrown: string[] = [];
    for (let i = 0; i < 6; i++) {
      const k = tacticianBot.chooseTrumpCall!({ state: nt, def: bidWhist, seat, rng: mulberry32(1) });
      if (k.kind === 'discard') thrown.push(k.card.id);
      nt = applyMove(bidWhist, nt, { kind: 'trumpCall', seat, call: k });
    }
    expect(thrown.slice(0, 2).sort()).toEqual(['joker-1', 'joker-2']);
    expect(nt.phase.kind).toBe('playing');
  });

  it('the Random bot bids only the least it may, never a wild seven', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = deal(seed);
      const k = randomLegalCall({ state: s, def: bidWhist, seat: (s.phase as { toCall: SeatIndex }).toCall, rng: mulberry32(seed) });
      expect(k.kind === 'pass' || (k.kind === 'bid' && k.level === 3)).toBe(true);
    }
  });

  it('the Forecaster plays whole hands with legal moves', () => {
    const r = playMatch(bidWhist, [forecasterBot, tacticianBot, forecasterBot, tacticianBot], 5, { handCap: 2 });
    expect(r.hands).toBeGreaterThan(0);
  });
});

describe('on the wire', () => {
  it('the kitty stays hidden, and the contract carries the direction to the client', () => {
    const won = calls(deal(), bid(4, 'down'), pass, pass, pass);
    const bidder = won.contract!.declarer;
    const other = ((bidder + 1) % 4) as SeatIndex;
    const before = projectHandFor(won, other);
    for (const card of won.kitty!) expect(JSON.stringify(before)).not.toContain(`"${card.id}"`);
    // The bidder names before the kitty is turned: not sent it either, until it is picked up.
    const naming = projectHandFor(won, bidder);
    expect(naming.kitty).toEqual({ count: 6 });
    for (const card of won.kitty!) expect(JSON.stringify(naming)).not.toContain(`"${card.id}"`);
    const named = name(won, 'hearts');
    const view = projectHandFor(named, other);
    expect(view.contract).toMatchObject({ strain: 'hearts', direction: 'down' });
    expect(view.hand).toHaveLength(12);
    const rebuilt = reconstructStateFromPlayerView(view);
    expect(rankingOf(bidWhist, rebuilt)).toBe(DOWNTOWN_RANKING);
  });

  it('the schema takes a bid with a direction and a direction call, and refuses nonsense', () => {
    const msg = (move: unknown) => parseClientMessage({ kind: 'move', playerId: 'p-1', seq: 0, basedOnStateVersion: 0, move });
    expect(msg({ kind: 'call', seat: 0, call: { kind: 'bid', level: 4, strain: 'notrump', direction: 'down' } }).ok).toBe(true);
    expect(msg({ kind: 'trumpCall', seat: 0, call: { kind: 'direction', direction: 'up' } }).ok).toBe(true);
    expect(msg({ kind: 'call', seat: 0, call: { kind: 'bid', level: 4, strain: 'notrump', direction: 'sideways' } }).ok).toBe(false);
    expect(msg({ kind: 'trumpCall', seat: 0, call: { kind: 'direction', direction: 'sideways' } }).ok).toBe(false);
  });
});
