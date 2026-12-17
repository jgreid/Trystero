// The goal bar's words and each seat's one number (the 3.1 redesign, step 2):
// `goalLine` / `seatStat` over real deals, nudged into the states that matter
// (a Bridge contract for declarer and defender, Spades and Oh Hell bids,
// Hearts points, Euchre makers, Knockout Whist outs, whose turn it is).

import { describe, expect, it } from 'vitest';
import { goalLine, heartsPoints, seatStat, type GoalInput } from '../../src/ui/data/goalLine.js';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { GAMES } from '../../src/games/index.js';
import type { GameId } from '../../src/ui/data/gameCatalog.js';
import type { Card, HandState, SeatIndex } from '../../src/core/types.js';

const NAMES = ['You', 'West', 'North', 'East'] as const;

function input(gameId: GameId, patch: Partial<HandState> = {}, tricks: [number, number, number, number] = [0, 0, 0, 0]): GoalInput {
  const def = GAMES[gameId];
  const hand = { ...dealHand(def, makeMatch(def), mulberry32(7)), ...patch } as HandState;
  return { gameId, def, hand, viewerSeat: 0, playerNames: NAMES, tricksWon: tricks };
}

const card = (suit: Card['suit'], rank: number): Card => ({ suit, rank, id: `${suit}-${rank}` }) as Card;

describe('goalLine', () => {
  it('Bridge declarer: the contract, tricks needed, and pips toward it', () => {
    const g = input('bridge', { contract: { level: 3, strain: 'notrump', doubling: 'none', declarer: 0, dummy: 2 } }, [2, 1, 3, 0]);
    const line = goalLine(g);
    expect(line.title).toBe('3NT by you · need 9');
    expect(line.progress).toEqual({ have: 5, need: 9 });
  });

  it('Bridge defender: what it takes to set the contract', () => {
    const base = input('bridge', { contract: { level: 4, strain: 'spades', doubling: 'doubled', declarer: 1, dummy: 3 } });
    const hand = { ...base.hand, completedTricks: Array.from({ length: 5 }, () => base.hand.completedTricks[0]!) } as unknown as HandState;
    const line = goalLine({ ...base, hand, tricksWon: [1, 3, 1, 0] });
    expect(line.title).toBe('4♠X by West · set it with 4');
    expect(line.progress).toEqual({ have: 2, need: 4 });
  });

  it('auction: the title names the bid that stands and who made it, with a double', () => {
    const base = input('bridge');
    expect(base.hand.phase.kind).toBe('auction');
    expect(goalLine(base).title).toBe('Auction · no bid yet');
    const calls = [
      { seat: 0, call: { kind: 'bid', level: 1, strain: 'clubs' } },
      { seat: 1, call: { kind: 'bid', level: 1, strain: 'spades' } },
      { seat: 2, call: { kind: 'pass' } },
    ];
    const phase = { ...base.hand.phase, calls };
    expect(goalLine({ ...base, hand: { ...base.hand, phase } as unknown as HandState }).title).toBe('Auction · 1♠ by West');
    const doubled = { ...base.hand.phase, calls: [...calls, { seat: 3, call: { kind: 'pass' } }, { seat: 0, call: { kind: 'double' } }] };
    expect(goalLine({ ...base, hand: { ...base.hand, phase: doubled } as unknown as HandState }).title).toBe('Auction · 1♠ by West · doubled');
  });

  it('Bridge: vulnerability is a detail', () => {
    const g = input('bridge', { vulnerability: { ns: true, ew: false } });
    expect(goalLine(g).details).toContain('N-S vulnerable');
  });

  it('Spades: the side bid adds the partners\' bids; nil is called out', () => {
    const g = input('spades', { bids: [0, 3, 4, 2] }, [0, 1, 2, 1]);
    const line = goalLine(g);
    expect(line.title).toBe('Your side bid 4 · have 2');
    expect(line.details).toContain('You bid nil');
  });

  it('Oh Hell: exact bids, made-it and over', () => {
    expect(goalLine(input('ohHell', { bids: [2, null, null, null] }, [1, 0, 0, 0])).title).toBe('Bid: 2 · have 1 · need 1 more');
    expect(goalLine(input('ohHell', { bids: [2, null, null, null] }, [2, 0, 0, 0])).title).toBe('Bid: 2 · made it exactly, take no more');
    expect(goalLine(input('ohHell', { bids: [1, null, null, null] }, [3, 0, 0, 0])).title).toBe('Bid: 1 · over by 2');
  });

  it('Hearts: your points and hearts broken; where the queen is, at the Beginner level only', () => {
    const won = [[card('hearts', 4), card('spades', 12)], [], [], []] as unknown as HandState['wonCards'];
    const g = input('hearts', { wonCards: won, breakStatus: { heartsBroken: true } });
    const line = goalLine(g);
    expect(line.title).toBe('Avoid points · you have 14');
    // Played cards are not open information: the queen's whereabouts is a memory aid.
    expect(line.details).toContain('Hearts broken');
    expect(line.details.join(' ')).not.toMatch(/Q♠/);
    expect(goalLine({ ...g, aids: true }).details).toEqual(expect.arrayContaining(['Q♠ taken', 'Hearts broken']));
    expect(heartsPoints(won[0])).toBe(14);
  });

  it('Euchre: makers take 3, defenders euchre them with 3', () => {
    expect(goalLine(input('euchre', { maker: 2 }, [1, 0, 1, 0])).title).toBe('Your side made trump · take 3');
    expect(goalLine(input('euchre', { maker: 1 })).title).toBe("West's side made trump · euchre them with 3");
    // A lone hand (4.7): the maker's partner sits out.
    expect(goalLine(input('euchre', { maker: 0, seatsInPlay: [true, true, false, true] })).title).toBe('You go alone · take 3, all 5 score 4');
    expect(goalLine(input('euchre', { maker: 2, seatsInPlay: [false, true, true, true] })).title).toBe('North goes alone · you sit this hand out');
    expect(goalLine(input('euchre', { maker: 1, seatsInPlay: [true, true, true, false] })).title).toBe('West goes alone · euchre them with 3');
  });

  it('whose turn: yours, another seat\'s, and the declarer playing from dummy', () => {
    const g = input('whist');
    const mine = { ...g.hand, phase: { ...g.hand.phase, kind: 'playing', currentPlayer: 0 as SeatIndex } } as HandState;
    expect(goalLine({ ...g, hand: mine })).toMatchObject({ turn: 'Your turn', yourTurn: true });
    const theirs = { ...mine, phase: { ...mine.phase, currentPlayer: 3 as SeatIndex } } as HandState;
    expect(goalLine({ ...g, hand: theirs })).toMatchObject({ turn: 'East to play', yourTurn: false });
    const b = input('bridge', { contract: { level: 1, strain: 'notrump', doubling: 'none', declarer: 0, dummy: 2 } });
    const dummyTurn = { ...b.hand, exposedSeat: 2, phase: { kind: 'playing', currentPlayer: 2, trick: { leadSuit: null, plays: [] } } } as unknown as HandState;
    expect(goalLine({ ...b, hand: dummyTurn })).toMatchObject({ turn: "Your turn: play from dummy", yourTurn: true });
  });
});

describe('seatStat', () => {
  it('tricks by default, points in Hearts, bid progress in bid games, out in Knockout Whist', () => {
    expect(seatStat(input('whist', {}, [0, 2, 0, 0]), 1)).toBe('2 tricks');
    expect(seatStat(input('whist', {}, [1, 0, 0, 0]), 0)).toBe('1 trick');
    const won = [[], [card('hearts', 2), card('hearts', 9)], [], []] as unknown as HandState['wonCards'];
    expect(seatStat(input('hearts', { wonCards: won }), 1)).toBe('2 pts');
    expect(seatStat(input('ohHell', { bids: [null, 3, 0, null] }, [0, 1, 0, 0]), 1)).toBe('1 of 3');
    // "Nil" is Spades' word: an Oh Hell bid of no tricks reads as 0.
    expect(seatStat(input('ohHell', { bids: [null, 3, 0, null] }), 2)).toBe('0 of 0');
    expect(seatStat(input('knockoutWhist', { seatsInPlay: [true, false, true, true] }), 1)).toBe('out');
  });

  it('a hidden bid stays hidden', () => {
    const g = { ...input('ninetyNine', { bids: [2, 3, 1, null] }, [0, 1, 0, 0]), hiddenBid: (s: SeatIndex) => s === 1 };
    expect(seatStat(g, 1)).toBe('1 taken · bid hidden');
  });
});
