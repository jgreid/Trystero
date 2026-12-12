// Five Hundred's misère bids and the joker's lead at no-trumps (canonical-
// rules pass, 2026-12-07). Covers where misère and open misère rank and when
// they may be bid, the contract (the partner sits out, the hand is played
// three-handed), the open hand going face up after the first trick, the
// scoring (250 / 500 either way, nothing to the defenders), the joker rules
// (a led joker names a suit not led before; a void player must play it in a
// misère), the bots (when they bid it, what they discard, that every bot
// finishes a misère hand legally) and the wire schema.

import { describe, expect, it } from 'vitest';
import type { Call, Card, HandState, SeatIndex } from '../src/core/types.js';
import { InvalidMoveError } from '../src/core/types.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { chooseMoveForPhase, legalizeBotMove } from '../src/core/botMove.js';
import { mulberry32 } from '../src/modules/prng.js';
import { protocolLegalCalls } from '../src/modules/auction.js';
import {
  FIVE_HUNDRED_AUCTION,
  FIVE_HUNDRED_CALLS,
  MISERE_CALL,
  OPEN_MISERE_CALL,
  callRank,
  callValue,
  contractScore,
  fiveHundredNamedLead,
} from '../src/modules/fiveHundred.js';
import { fiveHundred } from '../src/games/index.js';
import { BOTS, tacticianBot } from '../src/bots/index.js';
import { fiveHundredDiscard, misereDangerCount, misereWorth } from '../src/bots/fiveHundredBidder.js';
import { projectHandFor } from '../src/wire/view.js';
import { parseClientMessage } from '../src/wire/schema.js';
import { card } from './fixtures.js';

const deal = (seed: number): HandState => dealHand(fiveHundred, makeMatch(fiveHundred), mulberry32(seed));
const bid = (level: number, strain: Extract<Call, { kind: 'bid' }>['strain']): Call => ({ kind: 'bid', level, strain }) as Call;
const PASS: Call = { kind: 'pass' };
const callOn = (s: HandState, c: Call): HandState => {
  if (s.phase.kind !== 'auction') throw new Error(`expected auction, got ${s.phase.kind}`);
  return applyMove(fiveHundred, s, { kind: 'call', seat: s.phase.toCall, call: c });
};
const legal = (s: HandState): readonly Call[] => {
  if (s.phase.kind !== 'auction') throw new Error('not an auction');
  return protocolLegalCalls(FIVE_HUNDRED_AUCTION, s.phase, 0, fiveHundred.partnerships!);
};
const has = (calls: readonly Call[], c: Call): boolean =>
  calls.some((x) => x.kind === 'bid' && c.kind === 'bid' && x.level === c.level && x.strain === c.strain && x.misere === c.misere);
const JOKER: Card = { suit: 'joker', rank: 15, id: 'joker-1' };

/** The first caller bids 7♠, the second `c`, the rest pass: the second caller's contract. */
const misereBy = (seed: number, c: Call = MISERE_CALL): { state: HandState; declarer: SeatIndex } => {
  let s = callOn(deal(seed), bid(7, 'spades'));
  if (s.phase.kind !== 'auction') throw new Error('auction ended early');
  const declarer = s.phase.toCall;
  s = callOn(s, c);
  while (s.phase.kind === 'auction') s = callOn(s, PASS);
  return { state: s, declarer };
};

/** Play a state out with one bot at every seat. */
function finish(s: HandState, botName = 'tactician', seed = 5): HandState {
  const bot = BOTS[botName]!;
  const rng = mulberry32(seed);
  let guard = 200;
  while (s.phase.kind !== 'scoring' && guard-- > 0) {
    const seat = s.phase.kind === 'trumpSelection' ? s.phase.toAct : s.phase.kind === 'playing' ? s.phase.currentPlayer : (0 as SeatIndex);
    const move = legalizeBotMove(fiveHundred, s, seat, chooseMoveForPhase(bot, { state: s, def: fiveHundred, seat, rng })!, (bad) => {
      throw new Error(`${botName} chose an illegal move: ${JSON.stringify(bad)}`);
    });
    s = applyMove(fiveHundred, s, move!);
  }
  return s;
}

describe('fiveHundred misère: the bids', () => {
  it('misère is worth 250 and ranks above every seven and below every eight', () => {
    expect(callValue(MISERE_CALL as never)).toBe(250);
    expect(callRank(MISERE_CALL as never)).toBeGreaterThan(callRank({ level: 7, strain: 'notrump' }));
    expect(callRank(MISERE_CALL as never)).toBeLessThan(callRank({ level: 8, strain: 'spades' }));
  });

  it('open misère is worth 500 and ranks between 10♦ and 10♥', () => {
    expect(callValue(OPEN_MISERE_CALL as never)).toBe(500);
    expect(callRank(OPEN_MISERE_CALL as never)).toBeGreaterThan(callRank({ level: 10, strain: 'diamonds' }));
    expect(callRank(OPEN_MISERE_CALL as never)).toBeLessThan(callRank({ level: 10, strain: 'hearts' }));
  });

  it('lists 27 bids in rank order, misère after 7NT and open misère after 10♦', () => {
    const bids = FIVE_HUNDRED_CALLS.filter((c) => c.kind === 'bid');
    expect(bids).toHaveLength(27);
    const names = bids.map((c) => (c.kind === 'bid' ? (c.misere ?? `${c.level}${c.strain[0]}`) : ''));
    expect(names.slice(9, 12)).toEqual(['7n', 'closed', '8s']);
    expect(names.slice(-4)).toEqual(['10d', 'open', '10h', '10n']);
  });

  it('misère needs a bid of seven first; open misère may open the bidding', () => {
    const fresh = deal(11);
    expect(has(legal(fresh), MISERE_CALL)).toBe(false);
    expect(has(legal(fresh), OPEN_MISERE_CALL)).toBe(true);
    const afterSix = callOn(fresh, bid(6, 'hearts'));
    expect(has(legal(afterSix), MISERE_CALL)).toBe(false);
    const afterSeven = callOn(fresh, bid(7, 'spades'));
    expect(has(legal(afterSeven), MISERE_CALL)).toBe(true);
    // Over an eight it is too late: every eight outranks it.
    expect(has(legal(callOn(fresh, bid(8, 'spades'))), MISERE_CALL)).toBe(false);
    expect(() => callOn(fresh, MISERE_CALL)).toThrow(InvalidMoveError);
  });

  it('a seven no longer beats a misère, an eight does; only 10♥ and 10NT beat an open misère', () => {
    const over = legal(callOn(callOn(deal(11), bid(7, 'spades')), MISERE_CALL));
    expect(has(over, bid(7, 'notrump'))).toBe(false);
    expect(has(over, bid(8, 'spades'))).toBe(true);
    const overOpen = legal(callOn(deal(11), OPEN_MISERE_CALL)).filter((c) => c.kind === 'bid');
    expect(overOpen).toEqual([bid(10, 'hearts'), bid(10, 'notrump')]);
  });

  it('refuses a misère spelled any other way', () => {
    const s = callOn(deal(11), bid(7, 'spades'));
    expect(() => callOn(s, { kind: 'bid', level: 9, strain: 'hearts', misere: 'closed' })).toThrow(InvalidMoveError);
  });
});

describe('fiveHundred misère: the contract', () => {
  it('is played alone at no-trumps: the partner’s cards are set aside and that seat sits out', () => {
    const { state, declarer } = misereBy(21);
    const partner = ((declarer + 2) % 4) as SeatIndex;
    expect(state.contract).toMatchObject({ declarer, misere: 'closed', noDummy: true });
    expect(state.trump.suit).toBeNull();
    expect(state.hands[partner]).toEqual([]);
    expect(state.seatsInPlay?.[partner]).toBe(false);
    // The declarer still takes the kitty and discards three.
    expect(state.phase).toMatchObject({ kind: 'trumpSelection', toAct: declarer, discards: 3 });
    expect(state.hands[declarer]).toHaveLength(13);
  });

  it('plays ten three-card tricks, the declarer leading, and scores from the tricks themselves', () => {
    const { state, declarer } = misereBy(21);
    const end = finish(state);
    expect(end.phase.kind).toBe('scoring');
    expect(end.completedTricks).toHaveLength(10);
    expect(end.completedTricks.every((t) => t.plays.length === 3)).toBe(true);
    expect(end.completedTricks[0]!.plays[0]!.seat).toBe(declarer);
    if (end.phase.kind !== 'scoring') return;
    const took = end.completedTricks.filter((t) => t.winner === declarer).length;
    const side = [declarer, ((declarer + 2) % 4) as SeatIndex];
    const others = ([0, 1, 2, 3] as SeatIndex[]).filter((x) => !side.includes(x));
    for (const x of side) expect(end.phase.result.handScores[x]).toBe(took === 0 ? 250 : -250);
    // The defenders of a misère score nothing, however many tricks they took.
    for (const x of others) expect(end.phase.result.handScores[x]).toBe(0);
    expect(end.phase.result.breakdown[declarer]).toMatchObject({ misere: 'closed', bidValue: 250, made: took === 0 });
  });

  it('scores 250 or 500 for no tricks and loses it for any', () => {
    expect(contractScore({ level: 7, strain: 'notrump', misere: 'closed' }, 0)).toBe(250);
    expect(contractScore({ level: 7, strain: 'notrump', misere: 'closed' }, 1)).toBe(-250);
    expect(contractScore({ level: 10, strain: 'notrump', misere: 'open' }, 0)).toBe(500);
    expect(contractScore({ level: 10, strain: 'notrump', misere: 'open' }, 3)).toBe(-500);
  });

  it('an open misère goes face up after the first trick, and only then', () => {
    const { state, declarer } = misereBy(22, OPEN_MISERE_CALL);
    let s = state;
    const rng = mulberry32(3);
    const step = (): void => {
      const seat = s.phase.kind === 'trumpSelection' ? s.phase.toAct : s.phase.kind === 'playing' ? s.phase.currentPlayer : declarer;
      s = applyMove(fiveHundred, s, chooseMoveForPhase(tacticianBot, { state: s, def: fiveHundred, seat, rng })!);
    };
    while (s.phase.kind !== 'playing') step();
    const defender = ((declarer + 1) % 4) as SeatIndex;
    expect(s.exposedSeat ?? null).toBeNull();
    expect(projectHandFor(s, defender).dummyHand).toBeNull();
    step();
    step();
    expect(s.exposedSeat ?? null).toBeNull(); // mid-trick: still closed
    step();
    expect(s.completedTricks).toHaveLength(1);
    expect(s.exposedSeat).toBe(declarer);
    const view = projectHandFor(s, defender);
    expect(view.dummySeat).toBe(declarer);
    expect(view.dummyHand).toHaveLength(9);
  });

  it('a closed misère never shows the declarer’s hand', () => {
    const end = finish(misereBy(21).state);
    expect(end.exposedSeat ?? null).toBeNull();
  });
});

describe('fiveHundred: the joker at no-trumps', () => {
  /** A no-trump hand in play with seat 0 on lead, holding `hand`; `ledBefore` suits already led. */
  const ntLead = (hand: readonly Card[], ledBefore: readonly Card['suit'][] = [], misere = false): HandState => {
    const base = deal(31);
    const filler = (suit: Card['suit'], n: number): Card[] => Array.from({ length: n }, (_, i) => card(suit, 5 + i));
    return {
      ...base,
      trump: { suit: null, ineligible: null },
      contract: { level: 7, strain: 'notrump', doubling: 'none', declarer: 1, dummy: 3, noDummy: true, ...(misere ? { misere: 'closed' as const } : {}) },
      hands: [hand, filler('hearts', hand.length), filler('clubs', hand.length), filler('diamonds', hand.length)],
      completedTricks: ledBefore.map((suit) => ({ plays: [], leadSuit: suit, trumpSuit: null, winner: 0 as SeatIndex })),
      phase: { kind: 'playing', trick: { leadSuit: null, plays: [] }, currentPlayer: 0, tricksPlayed: ledBefore.length },
    };
  };

  it('a led joker names a suit not led before, the leader’s longest first', () => {
    const s = ntLead([JOKER, card('hearts', 14), card('hearts', 9), card('spades', 7)], ['clubs']);
    expect(fiveHundredNamedLead(s, 0, JOKER)).toEqual(['hearts', 'spades', 'diamonds']);
    expect(fiveHundredNamedLead(s, 0, card('hearts', 14))).toBeNull();
    const t = applyMove(fiveHundred, s, { kind: 'play', seat: 0, card: JOKER, named: 'spades' });
    expect(t.phase).toMatchObject({ kind: 'playing', trick: { leadSuit: 'spades' } });
    // A suit already led may not be named, and a plain card names nothing.
    expect(() => applyMove(fiveHundred, s, { kind: 'play', seat: 0, card: JOKER, named: 'clubs' })).toThrow(/may not be named/);
    expect(() => applyMove(fiveHundred, s, { kind: 'play', seat: 0, card: card('spades', 7), named: 'hearts' })).toThrow(/names no suit/);
  });

  it('names the first choice when the move names none, and the others must follow it', () => {
    const s = ntLead([JOKER, card('hearts', 14), card('hearts', 9), card('spades', 7)]);
    const t = applyMove(fiveHundred, s, { kind: 'play', seat: 0, card: JOKER });
    expect(t.phase).toMatchObject({ kind: 'playing', trick: { leadSuit: 'hearts' }, currentPlayer: 1 });
    // Seat 1 holds only hearts: all legal. Give it a mixed hand to see the obligation.
    const mixed: HandState = { ...t, hands: [t.hands[0], [card('hearts', 6), card('clubs', 12)], t.hands[2], t.hands[3]] };
    expect(fiveHundred.legalMoves(mixed, 1).map((c) => c.id)).toEqual([card('hearts', 6).id]);
  });

  it('may not be led once all four suits have been led, except to the last trick', () => {
    const all = ['clubs', 'diamonds', 'hearts', 'spades'] as const;
    const s = ntLead([JOKER, card('spades', 7)], all);
    expect(fiveHundred.legalMoves(s, 0).map((c) => c.id)).toEqual([card('spades', 7).id]);
    const last = ntLead([JOKER], all);
    expect(fiveHundred.legalMoves(last, 0)).toEqual([JOKER]);
  });

  it('in a misère, a player with none of the suit led must play the joker; at no-trumps they need not', () => {
    const following = (misere: boolean): HandState => {
      const s = ntLead([card('hearts', 9), card('spades', 7)], [], misere);
      const led = applyMove(fiveHundred, s, { kind: 'play', seat: 0, card: card('spades', 7) });
      return { ...led, hands: [led.hands[0], [JOKER, card('hearts', 6), card('clubs', 12)], led.hands[2], led.hands[3]] };
    };
    expect(fiveHundred.legalMoves(following(true), 1)).toEqual([JOKER]);
    expect(fiveHundred.legalMoves(following(false), 1)).toHaveLength(3);
  });

  it('in a suit contract the joker is a trump and names nothing', () => {
    const s = { ...ntLead([JOKER, card('hearts', 9)]), trump: { suit: 'hearts' as const, ineligible: null } };
    expect(fiveHundredNamedLead(s, 0, JOKER)).toBeNull();
  });
});

describe('fiveHundred misère: the bots', () => {
  const safe: Card[] = [
    card('spades', 5), card('spades', 7), card('spades', 9),
    card('clubs', 5), card('clubs', 6), card('clubs', 8),
    card('hearts', 4), card('hearts', 6),
    card('diamonds', 4), card('diamonds', 5),
  ];
  const strong: Card[] = [
    card('spades', 14), card('spades', 13), card('spades', 12),
    card('clubs', 14), card('clubs', 13), card('clubs', 11),
    card('hearts', 14), card('hearts', 12),
    card('diamonds', 14), JOKER,
  ];

  it('count a hand’s dangerous cards', () => {
    expect(misereDangerCount(safe)).toBe(0);
    expect(misereDangerCount(strong)).toBeGreaterThanOrEqual(8);
    expect(misereWorth(safe, 250, false)).toBeGreaterThan(100);
    expect(misereWorth(strong, 250, false)).toBe(-Infinity);
  });

  it('nerve moves the bar: the bold bid with two dangerous cards, the cautious only with none', () => {
    const swap = (hand: readonly Card[], out: Card, into: Card): Card[] => hand.map((c) => (c.id === out.id ? into : c));
    const one = swap(safe, card('hearts', 6), card('hearts', 12));
    const two = swap(one, card('diamonds', 5), card('diamonds', 11));
    expect(misereDangerCount(one)).toBe(1);
    expect(misereDangerCount(two)).toBe(2);
    // Even nerve: one dangerous card is a bid, two are not.
    expect(misereWorth(one, 250, false)).toBeGreaterThan(0);
    expect(misereWorth(two, 250, false)).toBe(-Infinity);
    expect(misereWorth(two, 250, false, 1)).toBeGreaterThan(0);
    expect(misereWorth(one, 250, false, -1)).toBe(-Infinity);
    expect(misereWorth(safe, 250, false, -1)).toBeGreaterThan(0);
    // Nerve never takes a bid under an even chance: three dangerous cards stay unbid.
    const three = swap(two, card('clubs', 8), card('clubs', 13));
    expect(misereDangerCount(three)).toBe(3);
    expect(misereWorth(three, 250, false, 1)).toBe(-Infinity);
  });

  it('bid misère over a seven on a safe hand (open on a hand with nothing to attack), never on a strong one', () => {
    const opened = callOn(deal(41), bid(7, 'spades'));
    if (opened.phase.kind !== 'auction') throw new Error('no auction');
    const seat = opened.phase.toCall;
    const withHand = (hand: Card[]): HandState => ({ ...opened, hands: [0, 1, 2, 3].map((x) => (x === seat ? hand : opened.hands[x as SeatIndex])) as unknown as HandState['hands'] });
    const call = (hand: Card[]): Call => tacticianBot.chooseCall!({ state: withHand(hand), def: fiveHundred, seat, rng: mulberry32(1) });
    // Nothing to attack: worth showing for 500. One loose card: the closed bid.
    expect(call(safe)).toMatchObject({ kind: 'bid', misere: 'open' });
    const loose = [...safe.slice(0, 2), card('spades', 12), ...safe.slice(3)];
    expect(misereDangerCount(loose)).toBe(1);
    expect(call(loose)).toMatchObject({ kind: 'bid', misere: 'closed' });
    expect(call(strong)).not.toMatchObject({ misere: 'closed' });
    expect(call(strong)).not.toMatchObject({ misere: 'open' });
  });

  it('discard the joker and the highest cards from a misère hand', () => {
    const { state, declarer } = misereBy(21);
    const hand = [...safe, JOKER, card('hearts', 14), card('spades', 13)];
    const s: HandState = { ...state, hands: [0, 1, 2, 3].map((x) => (x === declarer ? hand : state.hands[x as SeatIndex])) as unknown as HandState['hands'] };
    expect(fiveHundredDiscard(s, declarer)).toEqual({ kind: 'discard', card: JOKER });
  });

  it('every bot plays a misère hand to the end with legal moves', () => {
    for (const name of ['random', 'saboteur', 'tactician', 'forecaster']) {
      const end = finish(misereBy(23).state, name);
      expect(end.phase.kind, name).toBe('scoring');
      const open = finish(misereBy(24, OPEN_MISERE_CALL).state, name);
      expect(open.phase.kind, name).toBe('scoring');
    }
  });
});

describe('fiveHundred misère: on the wire', () => {
  it('accepts a misère call and a named lead, and rejects junk in either', () => {
    const msg = (move: unknown) => parseClientMessage({ kind: 'move', playerId: 'p1', seq: 1, basedOnStateVersion: 1, move });
    expect(msg({ kind: 'call', seat: 1, call: MISERE_CALL }).ok).toBe(true);
    expect(msg({ kind: 'call', seat: 1, call: { kind: 'bid', level: 7, strain: 'notrump', misere: 'half' } }).ok).toBe(false);
    expect(msg({ kind: 'play', seat: 1, card: JOKER, named: 'hearts' }).ok).toBe(true);
    expect(msg({ kind: 'play', seat: 1, card: JOKER, named: 'stars' }).ok).toBe(false);
  });
});
