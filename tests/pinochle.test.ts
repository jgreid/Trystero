// Pinochle and the seams it needs: the 48-card doubled pack (ten next below
// the ace, the first of two identical cards wins), the auction in points
// (from 250 in tens, a pass is final, the stuck dealer), the bidder naming
// trumps, the exchange in two turns (partner passes four, the bidder passes
// four back: `PassingProtocol.again`), the meld table (`GameDef.meld`,
// `HandState.melds`), the strict rule of play (`mustFollowTrumpAndHead`) and
// its "modern" house rule, the count of the tricks and the scoring (made, set,
// meld lost, the nines kept, not on the board: `GameDef.settledBeforePlay`),
// the match rule (the bidders go out first), the wire (the meld is public, a
// pass is told only to the seat it went to), determinization, and the bots.
import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../src/core/engine.js';
import { fallbackMove, randomLegalCall } from '../src/core/botMove.js';
import type { Call, Card, CompletedTrick, HandState, MatchState, MeldShow, SeatIndex, SeatTuple, StandardSuit, Suit } from '../src/core/types.js';
import { pinochle } from '../src/games/index.js';
import {
  CLASSIC_COUNT,
  MELD_VALUES,
  MODERN_PLAY,
  NO_PASSING,
  PINOCHLE_AUCTION,
  PINOCHLE_RANKING,
  TRICK_POINTS,
  counterValue,
  meldOf,
  notOnTheBoard,
  pinochleHandScores,
  trickPoints,
} from '../src/modules/pinochle.js';
import { protocolLegalCalls } from '../src/modules/auction.js';
import { buildDeck } from '../src/modules/deck.js';
import { determinize } from '../src/modules/determinize.js';
import { mulberry32 } from '../src/modules/prng.js';
import { determineWinner } from '../src/modules/trickWinner.js';
import { forecasterBot, randomBot, tacticianBot } from '../src/bots/index.js';
import { bestTrump, pinochleCall, pinochleReturn, pinochleSend } from '../src/bots/pinochleBot.js';
import { playMatch } from '../src/sim/runner.js';
import { parseClientMessage } from '../src/wire/schema.js';
import { projectForSpectator, projectHandFor } from '../src/wire/view.js';
import { reconstructStateFromPlayerView } from '../src/wire/reconstruct.js';

const SEATS = [0, 1, 2, 3] as const satisfies readonly SeatIndex[];
/** A card of the doubled pack: `copy` 0 or 1 tells the two apart. */
const c = (suit: StandardSuit, rank: number, copy = 0): Card => ({ suit, rank, id: `${suit}-${rank}-c${copy}` });
const A = 14;
const K = 13;
const Q = 12;
const J = 11;
const rules = (on: Readonly<Record<string, boolean>> = {}): MatchState => makeMatch(pinochle, { houseRules: on });
const deal = (seed = 1, match: MatchState = rules()): HandState => dealHand(pinochle, match, mulberry32(seed));
const pass: Call = { kind: 'pass' };
const bid = (points: number): Call => ({ kind: 'bid', level: points, strain: 'notrump' });
const toCall = (s: HandState): SeatIndex => {
  if (s.phase.kind !== 'auction') throw new Error('not in the auction');
  return s.phase.toCall;
};
const call = (s: HandState, k: Call): HandState => applyMove(pinochle, s, { kind: 'call', seat: toCall(s), call: k });
const calls = (s: HandState, ...ks: readonly Call[]): HandState => ks.reduce(call, s);
const legalNow = (s: HandState): readonly string[] => {
  if (s.phase.kind !== 'auction') throw new Error('not in the auction');
  return protocolLegalCalls(PINOCHLE_AUCTION, s.phase, toCall(s) % 2 === 0 ? 0 : 1, pinochle.partnerships!, s.houseRules).map((k) =>
    k.kind === 'bid' ? String(k.level) : k.kind,
  );
};
const name = (s: HandState, suit: StandardSuit): HandState => {
  if (s.phase.kind !== 'trumpSelection') throw new Error('not naming');
  return applyMove(pinochle, s, { kind: 'trumpCall', seat: s.phase.toAct, call: { kind: 'name', suit } });
};
/** Who is to pass now (one seat at a time). */
const passer = (s: HandState): SeatIndex => {
  if (s.phase.kind !== 'passing') throw new Error('not passing');
  const open = SEATS.filter((seat) => s.phase.kind === 'passing' && s.phase.pass.selections[seat] === null);
  expect(open).toHaveLength(1);
  return open[0]!;
};
const passCards = (s: HandState, cards: readonly Card[]): HandState => applyMove(pinochle, s, { kind: 'passSelect', seat: passer(s), cards });
/** West (the seat left of dealer South) opens 250 and the rest pass: West is the bidder, East the partner. */
const westBids = (s: HandState = deal(), points = 250): HandState => calls(s, bid(points), pass, pass, pass);

describe('the pack, the deal and the auction', () => {
  it('48 cards, two of each from nine to ace, every one its own card', () => {
    const deck = buildDeck(pinochle.deck);
    expect(deck).toHaveLength(48);
    expect(new Set(deck.map((d) => d.id)).size).toBe(48);
    expect(deck.filter((d) => d.suit === 'spades' && d.rank === Q)).toHaveLength(2);
    expect(Math.min(...deck.map((d) => d.rank))).toBe(9);
  });

  it('deals twelve each and opens on the dealer’s left', () => {
    const s = deal();
    expect(s.hands.map((h) => h.length)).toEqual([12, 12, 12, 12]);
    expect(toCall(s)).toBe((s.dealer + 1) % 4);
  });

  it('bids start at 250, go up in tens, and must beat the last', () => {
    const s = deal();
    expect(legalNow(s).slice(0, 3)).toEqual(['pass', '250', '260']);
    const after = call(s, bid(270));
    expect(legalNow(after).slice(0, 2)).toEqual(['pass', '280']);
    expect(() => call(after, bid(270))).toThrow();
    expect(() => call(after, bid(285))).toThrow();
    expect(() => call(s, bid(240))).toThrow();
  });

  it('a pass is final: the auction goes round the seats still in until three are out', () => {
    let s = calls(deal(), bid(250), pass, bid(260));
    const second = toCall(s); // the dealer
    s = call(s, bid(270));
    expect(toCall(s)).toBe((second + 1) % 4);
    s = call(s, bid(280));
    // North passed earlier and is stepped over: East is next.
    expect(toCall(s)).toBe((second + 3) % 4);
    s = call(s, pass);
    expect(s.phase.kind).toBe('auction');
    expect(toCall(s)).toBe(second);
    s = call(s, bid(290));
    s = call(s, pass);
    expect(s.phase.kind).toBe('trumpSelection');
    expect(s.contract).toMatchObject({ level: 290, declarer: second, trumpToName: true });
  });

  it('the dealer is stuck at 250 when the others pass, and the fallback move bids it', () => {
    const s = calls(deal(), pass, pass, pass);
    expect(toCall(s)).toBe(s.dealer);
    expect(legalNow(s)).toEqual(['250']);
    expect(fallbackMove(pinochle, s, s.dealer)).toMatchObject({ kind: 'call', call: { kind: 'bid', level: 250 } });
  });
});

describe('naming trumps and the exchange', () => {
  it('the bidder names, the partner passes four across, the bidder passes four back, then the meld is shown and the bidder leads', () => {
    const won = westBids();
    const bidder = won.contract!.declarer;
    const partner = ((bidder + 2) % 4) as SeatIndex;
    expect(() => applyMove(pinochle, won, { kind: 'trumpCall', seat: partner, call: { kind: 'name', suit: 'hearts' } })).toThrow();
    const named = name(won, 'hearts');
    expect(named.trump.suit).toBe('hearts');
    expect(named.contract).toMatchObject({ strain: 'hearts' });
    expect(named.melds).toBeUndefined();
    expect(passer(named)).toBe(partner);
    const sent = named.hands[partner].slice(0, 4);
    const mid = passCards(named, sent);
    expect(mid.hands[bidder]).toHaveLength(16);
    expect(mid.hands[partner]).toHaveLength(8);
    expect(passer(mid)).toBe(bidder);
    // Any four go back: here two of the cards that came and two of the bidder's own.
    const back = [sent[0]!, sent[1]!, ...named.hands[bidder].slice(0, 2)];
    const play = passCards(mid, back);
    expect(play.phase.kind).toBe('playing');
    expect(play.hands.map((h) => h.length)).toEqual([12, 12, 12, 12]);
    expect(play.phase.kind === 'playing' && play.phase.currentPlayer).toBe(bidder);
    expect(play.melds).toBeDefined();
    for (const seat of SEATS) expect(play.melds![seat]).toEqual(meldOf(play.hands[seat], 'hearts'));
  });

  it('a pass must be four cards of the passer’s own', () => {
    const named = name(westBids(), 'spades');
    const hand = named.hands[passer(named)];
    expect(() => passCards(named, hand.slice(0, 3))).toThrow();
    expect(() => passCards(named, [...hand.slice(0, 3), named.hands[0][0]!])).toThrow();
  });

  it('house rule: no passing, and the hand goes from the naming to the play', () => {
    const named = name(westBids(deal(1, rules({ [NO_PASSING]: true }))), 'spades');
    expect(named.phase.kind).toBe('playing');
    expect(named.melds).toBeDefined();
  });
});

describe('the meld', () => {
  const points = (hand: readonly Card[], trump: StandardSuit = 'spades') => meldOf(hand, trump).points;
  const run = (suit: StandardSuit, copy = 0) => [A, 10, K, Q, J].map((r) => c(suit, r, copy));

  it('a run is 150, and its king and queen are not a royal marriage as well', () => {
    expect(points(run('spades'))).toBe(MELD_VALUES.run);
    expect(points(run('hearts'))).toBe(MELD_VALUES.marriage);
  });

  it('a spare king or queen beside the run adds to it, and two runs are 1500', () => {
    expect(points([...run('spades'), c('spades', K, 1)])).toBe(190);
    expect(points([...run('spades'), c('spades', K, 1), c('spades', Q, 1)])).toBe(230);
    expect(points([...run('spades'), ...run('spades', 1)])).toBe(1500);
  });

  it('marriages: 40 in trumps, 20 elsewhere, two of a suit count twice; each nine of trumps is 10', () => {
    expect(points([c('spades', K), c('spades', Q)])).toBe(40);
    expect(points([c('clubs', K), c('clubs', Q), c('clubs', K, 1), c('clubs', Q, 1)])).toBe(40);
    expect(points([c('clubs', K), c('clubs', K, 1), c('clubs', Q)])).toBe(20);
    expect(points([c('spades', 9), c('spades', 9, 1), c('hearts', 9)])).toBe(20);
  });

  it('pinochle is the queen of spades with the jack of diamonds: 40, and 300 for both pairs', () => {
    expect(points([c('spades', Q), c('diamonds', J)], 'hearts')).toBe(40);
    expect(points([c('spades', Q), c('diamonds', J), c('spades', Q, 1), c('diamonds', J, 1)], 'hearts')).toBe(300);
    expect(points([c('spades', Q), c('spades', Q, 1), c('diamonds', J)], 'hearts')).toBe(40);
  });

  it('arounds: one of each suit, 100 / 80 / 60 / 40, and ten times that for all eight', () => {
    const around = (rank: number, copy = 0) => (['clubs', 'diamonds', 'hearts', 'spades'] as const).map((s) => c(s, rank, copy));
    // Trump is named where the kings and queens make no marriage of it.
    expect(points(around(A))).toBe(100);
    expect(points(around(J))).toBe(40);
    expect(points([...around(A), ...around(A, 1)])).toBe(1000);
    expect(points(around(A).slice(0, 3))).toBe(0);
  });

  it('a card serves one meld of each type: the queen of spades in a marriage, a pinochle and queens around', () => {
    const hand = [c('spades', Q), c('spades', K), c('diamonds', J), c('hearts', Q), c('diamonds', Q), c('clubs', Q)];
    const m = meldOf(hand, 'hearts');
    expect(m.items.map((i) => i.name).sort()).toEqual(['Marriage', 'Pinochle', 'Queens around']);
    expect(m.points).toBe(20 + 40 + 60);
    // The cards laid down: each once, however many melds it is in.
    expect(m.cards).toHaveLength(6);
    expect(new Set(m.cards.map((x) => x.id)).size).toBe(6);
  });

  it('the auction’s note prices the hand in each suit', () => {
    expect(PINOCHLE_AUCTION.handNote!([...run('hearts'), c('spades', 9)])).toBe('Your meld · ♣ 20 · ♦ 20 · ♥ 150 · ♠ 30');
  });
});

/** A hand in play: `trick` on the table so far, `hand` held by the seat to play. */
function inPlay(hand: readonly Card[], trick: readonly Card[], trump: StandardSuit = 'spades', on: Readonly<Record<string, boolean>> = {}): { s: HandState; seat: SeatIndex } {
  const base = name(westBids(deal(1, rules({ [NO_PASSING]: true, ...on }))), trump);
  const seat = (trick.length % 4) as SeatIndex;
  const hands = SEATS.map((x) => (x === seat ? hand : base.hands[x])) as unknown as HandState['hands'];
  const plays = trick.map((card, i) => ({ seat: i as SeatIndex, card }));
  const s: HandState = { ...base, hands, phase: { kind: 'playing', trick: { leadSuit: (trick[0]?.suit ?? null) as Suit | null, plays }, currentPlayer: seat, tricksPlayed: 0 } };
  return { s, seat };
}
const legalIds = (hand: readonly Card[], trick: readonly Card[], trump: StandardSuit = 'spades', on: Readonly<Record<string, boolean>> = {}): readonly string[] => {
  const { s, seat } = inPlay(hand, trick, trump, on);
  return pinochle.legalMoves(s, seat).map((x) => `${x.rank}${x.suit[0]}`);
};

describe('the play', () => {
  it('the ten ranks next below the ace, and of two identical cards the first played wins', () => {
    const rank = (r: number) => PINOCHLE_RANKING.rankValue(c('hearts', r), 'spades');
    expect([A, 10, K, Q, J, 9].map(rank)).toEqual([...[A, 10, K, Q, J, 9].map(rank)].sort((a, b) => b - a));
    const plays = [
      { seat: 0 as SeatIndex, card: c('hearts', K) },
      { seat: 1 as SeatIndex, card: c('hearts', 10, 0) },
      { seat: 2 as SeatIndex, card: c('hearts', 10, 1) },
      { seat: 3 as SeatIndex, card: c('hearts', Q) },
    ];
    expect(determineWinner(plays, 'hearts', 'spades', PINOCHLE_RANKING)).toBe(1);
  });

  it('follow suit and head the trick when you can', () => {
    const hand = [c('hearts', A), c('hearts', Q), c('hearts', 9), c('clubs', A)];
    expect(legalIds(hand, [c('hearts', K)])).toEqual(['14h']);
    // Nothing beats the ace: any heart, but still a heart.
    expect(legalIds(hand.slice(1), [c('hearts', A)])).toEqual(['12h', '9h']);
    // The same card does not beat the one already played.
    expect(legalIds([c('hearts', K, 1), c('hearts', 9)], [c('hearts', K)])).toEqual(['13h', '9h']);
  });

  it('a side suit that has been trumped need not be headed', () => {
    const hand = [c('hearts', A), c('hearts', 9)];
    expect(legalIds(hand, [c('hearts', K), c('spades', 9)])).toEqual(['14h', '9h']);
  });

  it('out of the suit led you must trump, and beat a trump already played if you can', () => {
    const hand = [c('spades', A), c('spades', 9), c('clubs', A)];
    expect(legalIds(hand, [c('hearts', K)])).toEqual(['14s', '9s']);
    expect(legalIds(hand, [c('hearts', K), c('spades', J)])).toEqual(['14s']);
    expect(legalIds([c('spades', 9), c('clubs', A)], [c('hearts', K), c('spades', J)])).toEqual(['9s']);
    // With neither the suit nor a trump, anything.
    expect(legalIds([c('clubs', A), c('diamonds', 9)], [c('hearts', K)])).toEqual(['14c', '9d']);
  });

  it('a trump lead must be headed under either rule', () => {
    const hand = [c('spades', A), c('spades', 9)];
    expect(legalIds(hand, [c('spades', K)])).toEqual(['14s']);
    expect(legalIds(hand, [c('spades', K)], 'spades', { [MODERN_PLAY]: true })).toEqual(['14s']);
  });

  it('house rule: only trumps must be beaten', () => {
    const on = { [MODERN_PLAY]: true };
    expect(legalIds([c('hearts', A), c('hearts', 9)], [c('hearts', K)], 'spades', on)).toEqual(['14h', '9h']);
    // Still bound to trump when void, but not to overtrump.
    expect(legalIds([c('spades', A), c('spades', 9), c('clubs', A)], [c('hearts', K), c('spades', J)], 'spades', on)).toEqual(['14s', '9s']);
  });
});

const NO_MELD: MeldShow = { cards: [], points: 0, items: [] };
const meldWorth = (points: number, nines = 0): MeldShow => ({
  cards: [],
  points,
  items: [
    ...Array.from({ length: nines }, () => ({ name: 'Nine of trumps', points: 10, cards: [c('spades', 9)] })),
    ...(points > nines * 10 ? [{ name: 'Run', points: points - nines * 10, cards: [] }] : []),
  ],
});
/**
 * A played-out hand: West (seat 1) bid `level`; the bidders won tricks holding
 * `bidderTens` ten-point cards and (when `lastToBidders`) the last trick.
 */
function finished(level: number, melds: SeatTuple<MeldShow>, bidderTens: number, lastToBidders = true, on: Readonly<Record<string, boolean>> = {}): HandState {
  const base = name(westBids(deal(1, rules({ [NO_PASSING]: true, ...on })), level), 'spades');
  const trick = (winner: SeatIndex, tens: number): CompletedTrick =>
    ({
      plays: SEATS.map((seat, i) => ({ seat, card: i < tens ? c('hearts', A) : c('hearts', 9) })),
      winner,
      leadSuit: 'hearts',
      trumpSuit: 'spades',
    }) satisfies CompletedTrick;
  // Twelve tricks, 24 ten-point cards: the bidders' in tricks West won, the rest in tricks South won.
  const tricks: CompletedTrick[] = [];
  let mine = bidderTens;
  let theirs = 24 - bidderTens;
  for (let i = 0; i < 11; i++) {
    const bidders = i % 2 === 0;
    const tens = Math.min(4, bidders ? mine : theirs);
    if (bidders) mine -= tens;
    else theirs -= tens;
    tricks.push(trick(bidders ? 1 : 0, tens));
  }
  // What is left over rides on the last trick, to whoever takes it.
  expect(lastToBidders ? theirs : mine).toBe(0);
  tricks.push(trick(lastToBidders ? 1 : 0, lastToBidders ? mine : theirs));
  return { ...base, melds, completedTricks: tricks };
}
const meldTable = (ns: number, ew: number, ewNines = 0, nsNines = 0): SeatTuple<MeldShow> => [meldWorth(ns, nsNines), meldWorth(ew, ewNines), NO_MELD, NO_MELD];

describe('the count and the scoring', () => {
  it('aces, tens and kings count ten each and the last trick ten: 250 a hand, under either count', () => {
    const deck = buildDeck(pinochle.deck);
    expect(deck.reduce((a, d) => a + counterValue(d), 0) + 10).toBe(TRICK_POINTS);
    expect(deck.reduce((a, d) => a + counterValue(d, { [CLASSIC_COUNT]: true }), 0) + 10).toBe(TRICK_POINTS);
    expect(counterValue(c('hearts', Q))).toBe(0);
    expect(counterValue(c('hearts', Q), { [CLASSIC_COUNT]: true })).toBe(3);
    expect(counterValue(c('hearts', A), { [CLASSIC_COUNT]: true })).toBe(11);
  });

  it('a bot-played hand shares out exactly 250', () => {
    const r = playMatch(pinochle, [tacticianBot, tacticianBot, tacticianBot, tacticianBot], 7, { handCap: 3, keepHands: true });
    for (const h of r.handStates ?? []) {
      if (h.completedTricks.length === 0) continue;
      const [a, b] = trickPoints(h);
      expect(a + b).toBe(TRICK_POINTS);
    }
  });

  it('made: the bidders score their meld and their tricks, and so do the defenders', () => {
    const s = finished(300, meldTable(60, 120), 18);
    expect(trickPoints(s)).toEqual([60, 190]);
    expect(pinochleHandScores(s)).toMatchObject({ made: true, saved: true, scores: [120, 310] });
    const result = pinochle.scoring(s);
    expect([...result.handScores]).toEqual([120, 310, 120, 310]);
  });

  it('set: a point short costs the whole bid, and the meld with it', () => {
    const s = finished(320, meldTable(60, 120), 18);
    expect(pinochleHandScores(s)).toMatchObject({ made: false, scores: [120, -320] });
  });

  it('defenders who take no point lose their meld, all but their nines of trumps', () => {
    const s = finished(300, meldTable(80, 120, 0, 2), 24);
    expect(trickPoints(s)).toEqual([0, 250]);
    expect(pinochleHandScores(s)).toMatchObject({ made: true, saved: false, scores: [20, 370] });
  });

  it('the last trick alone is a point: it saves the defenders’ meld', () => {
    const s = finished(250, meldTable(80, 120), 24, false);
    expect(trickPoints(s)).toEqual([10, 240]);
    expect(pinochleHandScores(s)).toMatchObject({ saved: true, scores: [90, 360] });
  });

  it('not on the board: a bid past the meld and all 250 is scored without play', () => {
    const won = westBids(deal(1, rules({ [NO_PASSING]: true })), 1000);
    const s = name(won, 'spades');
    expect(notOnTheBoard(s)).toBe(true);
    expect(s.phase.kind).toBe('scoring');
    expect(s.completedTricks).toHaveLength(0);
    const scored = pinochleHandScores(s)!;
    expect(scored).toMatchObject({ unplayed: true, made: false });
    expect(scored.scores[1]).toBe(-1000);
    // The defenders keep their meld: there were no tricks to take a point in.
    expect(scored.scores[0]).toBe(scored.meld[0]);
  });
});

describe('the match', () => {
  const scored = (s: HandState): HandState => ({ ...s, phase: { kind: 'scoring', result: pinochle.scoring(s) } });
  const after = (scores: readonly [number, number, number, number], s: HandState): MatchState =>
    finalizeHand(pinochle, scored(s), { ...rules(), cumulativeScores: scores });

  it('first side to 1500 wins', () => {
    const m = after([900, 1200, 900, 1200], finished(300, meldTable(60, 120), 18));
    expect([...m.cumulativeScores]).toEqual([1020, 1510, 1020, 1510]);
    expect(m.winners).toEqual([1, 3]);
  });

  it('when both sides get there on one hand the bidders win, even with the lower score', () => {
    const m = after([1450, 1200, 1450, 1200], finished(300, meldTable(60, 120), 18));
    expect([...m.cumulativeScores]).toEqual([1570, 1510, 1570, 1510]);
    expect(m.winners).toEqual([1, 3]);
  });

  it('a set bid can hand the match to the defenders, and otherwise it goes on', () => {
    expect(after([1400, 1200, 1400, 1200], finished(320, meldTable(60, 120), 18)).winners).toEqual([0, 2]);
    expect(after([0, 0, 0, 0], finished(300, meldTable(60, 120), 18)).winners).toBeNull();
  });

  it('bot matches finish with a partnership as the winner, at every level of bot', () => {
    for (const bots of [
      [randomBot, randomBot, randomBot, randomBot],
      [tacticianBot, randomBot, tacticianBot, randomBot],
      [tacticianBot, tacticianBot, tacticianBot, tacticianBot],
    ]) {
      const r = playMatch(pinochle, bots, 3);
      expect(r.decided).toBe(true);
      expect([...r.winners].sort()).toEqual(r.winners[0]! % 2 === 0 ? [0, 2] : [1, 3]);
    }
  });

  it('every house rule plays through', () => {
    for (const on of [{ [NO_PASSING]: true }, { [MODERN_PLAY]: true }, { [CLASSIC_COUNT]: true }]) {
      const r = playMatch(pinochle, [tacticianBot, tacticianBot, tacticianBot, tacticianBot], 11, { houseRules: on, handCap: 4 });
      expect(r.hands).toBeGreaterThan(0);
    }
  });
});

describe('the bots', () => {
  const run = [A, 10, K, Q, J].map((r) => c('hearts', r));
  const strong = [...run, c('hearts', 9), c('hearts', A, 1), c('spades', A), c('clubs', A), c('diamonds', A), c('spades', Q), c('diamonds', J)];
  const weak = [9, J].flatMap((r) => (['clubs', 'diamonds', 'hearts', 'spades'] as const).map((s) => c(s, r))).concat([c('clubs', 9, 1), c('diamonds', 9, 1), c('hearts', Q), c('spades', J, 1)]);
  /** The auction as the seat to call sees it, holding `hand`. */
  const holding = (s: HandState, hand: readonly Card[]) => {
    const seat = toCall(s);
    const hands = SEATS.map((x) => (x === seat ? hand : s.hands[x])) as unknown as HandState['hands'];
    return { state: { ...s, hands }, def: pinochle, seat, rng: mulberry32(1) };
  };

  it('bids a run with aces around, in the suit of the run', () => {
    expect(strong).toHaveLength(12);
    expect(bestTrump(strong).suit).toBe('hearts');
    const k = pinochleCall(holding(deal(), strong));
    expect(k).toEqual(bid(250));
    // Pushed, it goes on: the hand is worth far more than the opening bid.
    const pushed = pinochleCall(holding(calls(deal(), bid(250), bid(300)), strong));
    expect(pushed).toEqual(bid(310));
  });

  it('passes a hand of nines and jacks, and bids 250 when stuck with it', () => {
    expect(weak).toHaveLength(12);
    expect(pinochleCall(holding(deal(), weak))).toEqual(pass);
    expect(pinochleCall(holding(calls(deal(), pass, pass, pass), weak))).toEqual(bid(250));
  });

  it('the partner sends trumps and aces; the bidder sends back four that cost no meld', () => {
    const partner = [c('hearts', A), c('hearts', 10), c('hearts', 9), c('spades', A), c('clubs', 9), c('clubs', J), c('diamonds', 9), c('diamonds', Q), c('spades', 9), c('spades', J), c('clubs', Q), c('diamonds', J, 1)];
    const sent = pinochleSend(partner, 'hearts');
    expect(sent).toHaveLength(4);
    expect(sent.filter((x) => x.suit === 'hearts').length).toBeGreaterThanOrEqual(2);
    expect(sent.some((x) => x.rank === 9 && x.suit !== 'hearts')).toBe(false);
    const sixteen = [...strong, c('clubs', 9), c('clubs', J), c('diamonds', 9), c('spades', 9)];
    const back = pinochleReturn(sixteen, 'hearts');
    expect(back).toHaveLength(4);
    const kept = sixteen.filter((x) => !back.some((b) => b.id === x.id));
    expect(meldOf(kept, 'hearts').points).toBe(meldOf(sixteen, 'hearts').points);
  });

  it('the Random bot bids only the least it may', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = deal(seed);
      const k = randomLegalCall({ state: s, def: pinochle, seat: toCall(s), rng: mulberry32(seed) });
      expect(k.kind === 'pass' || (k.kind === 'bid' && k.level === 250)).toBe(true);
    }
  });

  it('the Forecaster plays whole hands with legal moves', () => {
    const r = playMatch(pinochle, [forecasterBot, tacticianBot, forecasterBot, tacticianBot], 5, { handCap: 1 });
    expect(r.hands).toBeGreaterThan(0);
  });
});

describe('on the wire and in a bot’s head', () => {
  const named = name(westBids(), 'hearts');
  const bidder = named.contract!.declarer;
  const partner = ((bidder + 2) % 4) as SeatIndex;
  const sent = named.hands[partner].slice(0, 4);
  const mid = passCards(named, sent);
  const play = passCards(mid, mid.hands[bidder].slice(0, 4));

  it('a pass is told to the seat it went to while the answer is owed, and to nobody else', () => {
    const forBidder = projectHandFor(mid, bidder);
    expect(forBidder.passesToMe).toEqual([{ from: partner, cards: sent }]);
    expect(forBidder.hand).toHaveLength(16);
    for (const seat of SEATS.filter((x) => x !== bidder && x !== partner)) {
      const text = JSON.stringify(projectHandFor(mid, seat));
      for (const card of sent) expect(text).not.toContain(`"${card.id}"`);
    }
    for (const card of sent) expect(JSON.stringify(projectForSpectator(mid))).not.toContain(`"${card.id}"`);
    // The bidder's client rebuilds who sent what.
    expect(reconstructStateFromPlayerView(forBidder).passLog?.[partner]).toEqual({ to: bidder, cards: sent });
    // Once play starts the cards are just cards in the hand.
    expect(projectHandFor(play, bidder).passesToMe).toBeUndefined();
  });

  it('the meld is public: every seat and the spectators see all four', () => {
    for (const seat of SEATS) expect(projectHandFor(play, seat).melds).toEqual(play.melds);
    expect(projectForSpectator(play).melds).toEqual(play.melds);
    expect(reconstructStateFromPlayerView(projectHandFor(play, 0)).melds).toEqual(play.melds);
    // Before the showing there is nothing to see.
    expect(projectHandFor(mid, 0).melds).toBeUndefined();
  });

  it('a determinized world keeps every card shown in meld in the hand that showed it', () => {
    const seat = 0 as SeatIndex;
    const rebuilt = reconstructStateFromPlayerView(projectHandFor(play, seat));
    for (let i = 0; i < 20; i++) {
      const world = determinize(pinochle, rebuilt, seat, mulberry32(50 + i));
      for (const other of SEATS) {
        expect(world.hands[other]).toHaveLength(12);
        for (const card of play.melds![other].cards) expect(world.hands[other].some((h) => h.id === card.id)).toBe(true);
      }
      expect(new Set(world.hands.flat().map((h) => h.id)).size).toBe(48);
    }
  });

  it('the schema takes a bid in points and refuses one past the ladder', () => {
    const msg = (move: unknown) => parseClientMessage({ kind: 'move', playerId: 'p-1', seq: 0, basedOnStateVersion: 0, move });
    expect(msg({ kind: 'call', seat: 0, call: { kind: 'bid', level: 250, strain: 'notrump' } }).ok).toBe(true);
    expect(msg({ kind: 'call', seat: 0, call: { kind: 'bid', level: 1000, strain: 'notrump' } }).ok).toBe(true);
    expect(msg({ kind: 'call', seat: 0, call: { kind: 'bid', level: 1010, strain: 'notrump' } }).ok).toBe(false);
    expect(msg({ kind: 'call', seat: 0, call: { kind: 'bid', level: 250.5, strain: 'notrump' } }).ok).toBe(false);
  });
});
