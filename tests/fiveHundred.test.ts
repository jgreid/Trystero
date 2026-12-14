// Five Hundred: the 43-card deck and the kitty, the joker-and-bowers ranking
// (and the joker in no-trumps), the auction where a pass is final, the
// declarer's kitty exchange through the engine, Avondale scoring with the
// slam, the match rule that only a made bid wins (defenders stop at 490, −500
// loses), the bots' calls and discards, and the wire: the kitty never leaves
// the server and the declarer's partner is not a dummy.

import { describe, expect, it } from 'vitest';
import type { AuctionPhase, Call, Card, HandState, SeatIndex, SeatTuple } from '../src/core/types.js';
import { InvalidMoveError, controllerOf } from '../src/core/types.js';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../src/core/engine.js';
import { chooseMoveForPhase, fallbackMove } from '../src/core/botMove.js';
import { buildDeck } from '../src/modules/deck.js';
import { mulberry32 } from '../src/modules/prng.js';
import { determineWinner } from '../src/modules/trickWinner.js';
import { protocolLegalCalls } from '../src/modules/auction.js';
import { legalTrumpCalls } from '../src/modules/trumpSelection.js';
import {
  FIVE_HUNDRED_43,
  FIVE_HUNDRED_RANKING,
  bidValue,
  contractScore,
  fiveHundredCapped,
  fiveHundredFinalize,
  isFiveHundredAuctionComplete,
  isLegalFiveHundredCall,
  nextFiveHundredCaller,
} from '../src/modules/fiveHundred.js';
import { fiveHundred } from '../src/games/index.js';
import { BOTS, randomBot, tacticianBot, forecasterBot } from '../src/bots/index.js';
import { fiveHundredCall, fiveHundredDiscard } from '../src/bots/fiveHundredBidder.js';
import { projectForSpectator, projectHandFor } from '../src/wire/view.js';
import { reconstructStateFromPlayerView } from '../src/wire/reconstruct.js';
import { parseClientMessage } from '../src/wire/schema.js';
import { card, playMatchResult } from './fixtures.js';

const S = (n: number): SeatIndex => n as SeatIndex;
const deal = (seed: number): HandState => dealHand(fiveHundred, makeMatch(fiveHundred), mulberry32(seed));
const bid = (level: number, strain: Extract<Call, { kind: 'bid' }>['strain']): Call =>
  ({ kind: 'bid', level, strain }) as Call;
const PASS: Call = { kind: 'pass' };
const callOn = (s: HandState, c: Call): HandState => {
  if (s.phase.kind !== 'auction') throw new Error(`expected auction, got ${s.phase.kind}`);
  return applyMove(fiveHundred, s, { kind: 'call', seat: s.phase.toCall, call: c });
};
const auction = (s: HandState): AuctionPhase => {
  if (s.phase.kind !== 'auction') throw new Error(`expected auction, got ${s.phase.kind}`);
  return s.phase;
};
/** The first caller bids `c`; everyone else passes. */
const soleBid = (s: HandState, c: Call): HandState => {
  let st = callOn(s, c);
  while (st.phase.kind === 'auction') st = callOn(st, PASS);
  return st;
};
const JOKER: Card = { suit: 'joker', rank: 15, id: 'joker-1' };

describe('fiveHundred: the deck and the deal', () => {
  it('builds 43 cards: 5 to ace in every suit, the red fours and one joker', () => {
    const deck = buildDeck(FIVE_HUNDRED_43);
    expect(deck).toHaveLength(43);
    expect(new Set(deck.map((c) => c.id)).size).toBe(43);
    expect(deck.filter((c) => c.rank === 4).map((c) => c.id).sort()).toEqual(['diamonds-4', 'hearts-4']);
    expect(deck.filter((c) => c.suit === 'joker')).toEqual([JOKER]);
    expect(deck.some((c) => c.rank < 4)).toBe(false);
  });

  it('deals ten each and sets three aside as the kitty, which no hand holds', () => {
    const s = deal(1);
    expect(s.hands.map((h) => h.length)).toEqual([10, 10, 10, 10]);
    expect(s.kitty).toHaveLength(3);
    const held = new Set(s.hands.flat().map((c) => c.id));
    expect(s.kitty!.some((c) => held.has(c.id))).toBe(false);
    expect(auction(s).toCall).toBe((s.dealer + 1) % 4);
  });
});

describe('fiveHundred: the joker and the bowers', () => {
  const R = FIVE_HUNDRED_RANKING;
  it('ranks the joker over the right bower over the left bower over the ace, all trumps', () => {
    const order = [JOKER, card('hearts', 11), card('diamonds', 11), card('hearts', 14), card('hearts', 13)];
    for (const c of order) expect(R.effectiveSuit(c, 'hearts')).toBe('hearts');
    const values = order.map((c) => R.rankValue(c, 'hearts'));
    expect([...values].sort((a, b) => b - a)).toEqual(values);
  });

  it('in no-trumps the joker is its own suit that wins any trick it is played to', () => {
    expect(R.effectiveSuit(JOKER, null)).toBe('joker');
    // Jacks are only jacks without a trump.
    expect(R.effectiveSuit(card('diamonds', 11), null)).toBe('diamonds');
    const plays = [
      { seat: S(0), card: card('spades', 14) },
      { seat: S(1), card: JOKER },
      { seat: S(2), card: card('spades', 13) },
      { seat: S(3), card: card('spades', 5) },
    ];
    expect(determineWinner(plays, 'spades', null, R)).toBe(1);
    expect(determineWinner(plays, 'spades', null)).toBe(0); // the standard ranking knows no joker
  });

  it('in no-trumps the joker may be played only when void in the suit led, and a led joker frees the others', () => {
    const s0 = soleBid(deal(4), bid(6, 'notrump'));
    expect(s0.phase.kind).toBe('trumpSelection');
    // Put the joker and a spade in seat 1's hand and lead a spade at it.
    const base: HandState = {
      ...s0,
      trump: { suit: null, ineligible: null },
      hands: [[card('spades', 14)], [JOKER, card('spades', 6)], [card('hearts', 9)], [card('clubs', 9)]],
      phase: { kind: 'playing', trick: { leadSuit: 'spades', plays: [{ seat: S(0), card: card('spades', 14) }] }, currentPlayer: S(1), tricksPlayed: 0 },
    };
    expect(fiveHundred.legalMoves(base, S(1)).map((c) => c.id)).toEqual(['spades-6']);
    const void_: HandState = { ...base, hands: [base.hands[0], [JOKER, card('hearts', 6)], base.hands[2], base.hands[3]] };
    expect(fiveHundred.legalMoves(void_, S(1)).map((c) => c.id).sort()).toEqual(['hearts-6', 'joker-1']);
    const led: HandState = {
      ...base,
      phase: { kind: 'playing', trick: { leadSuit: 'joker', plays: [{ seat: S(1), card: JOKER }] }, currentPlayer: S(2), tricksPlayed: 0 },
      hands: [[card('spades', 14), card('hearts', 5)], [card('spades', 6)], [card('hearts', 9), card('clubs', 5)], [card('clubs', 9)]],
    };
    expect(fiveHundred.legalMoves(led, S(2))).toHaveLength(2);
  });

  it('with a trump the joker follows trump, so it must be played to a trump lead when it is the only trump', () => {
    const s0 = soleBid(deal(5), bid(6, 'clubs'));
    const st: HandState = {
      ...s0,
      trump: { suit: 'clubs', ineligible: null },
      hands: [[card('clubs', 14)], [JOKER, card('hearts', 6)], [card('hearts', 9)], [card('hearts', 10)]],
      phase: { kind: 'playing', trick: { leadSuit: 'clubs', plays: [{ seat: S(0), card: card('clubs', 14) }] }, currentPlayer: S(1), tricksPlayed: 0 },
    };
    expect(fiveHundred.legalMoves(st, S(1)).map((c) => c.id)).toEqual(['joker-1']);
  });
});

describe('fiveHundred: the auction', () => {
  it('values bids on the Avondale table', () => {
    expect(bidValue(6, 'spades')).toBe(40);
    expect(bidValue(6, 'notrump')).toBe(120);
    expect(bidValue(7, 'hearts')).toBe(200);
    expect(bidValue(8, 'clubs')).toBe(260);
    expect(bidValue(10, 'notrump')).toBe(520);
  });

  it('a pass is final: the passed seat is skipped and may not bid again', () => {
    let s = deal(2);
    const first = auction(s).toCall;
    s = callOn(s, PASS);
    s = callOn(s, bid(6, 'hearts'));
    s = callOn(s, bid(7, 'spades'));
    s = callOn(s, bid(7, 'clubs'));
    // Round two skips the seat that passed.
    expect(auction(s).toCall).toBe((first + 1) % 4);
    const phaseForPassed: AuctionPhase = { ...auction(s), toCall: first };
    expect(isLegalFiveHundredCall(phaseForPassed, bid(10, 'notrump'))).toBe(false);
    expect(isLegalFiveHundredCall(phaseForPassed, PASS)).toBe(true);
  });

  it('a bid must be worth more than the standing bid; no doubles, no levels outside 6 to 10', () => {
    let s = deal(3);
    s = callOn(s, bid(7, 'hearts')); // 200
    const p = auction(s);
    expect(isLegalFiveHundredCall(p, bid(7, 'diamonds'))).toBe(false); // 180
    expect(isLegalFiveHundredCall(p, bid(7, 'hearts'))).toBe(false);
    expect(isLegalFiveHundredCall(p, bid(7, 'notrump'))).toBe(true); // 220
    expect(isLegalFiveHundredCall(p, bid(8, 'spades'))).toBe(true); // 240
    expect(isLegalFiveHundredCall(p, { kind: 'double' })).toBe(false);
    expect(isLegalFiveHundredCall(auction(deal(3)), bid(5, 'notrump'))).toBe(false);
    expect(isLegalFiveHundredCall(auction(deal(3)), bid(1, 'spades'))).toBe(false);
    expect(() => callOn(s, bid(7, 'diamonds'))).toThrow(InvalidMoveError);
    const legal = protocolLegalCalls(fiveHundred.auction!, p, 0, fiveHundred.partnerships!);
    expect(legal[0]).toEqual(PASS);
    expect(legal.slice(1).every((c) => c.kind === 'bid' && bidValue(c.level, c.strain) > 200)).toBe(true);
  });

  it('ends when three seats have passed after a bid; the last bidder declares and the partner is no dummy', () => {
    const s0 = deal(6);
    const declarer = auction(s0).toCall;
    const s = soleBid(s0, bid(7, 'diamonds'));
    expect(s.contract).toMatchObject({ level: 7, strain: 'diamonds', declarer, dummy: (declarer + 2) % 4, noDummy: true });
    expect(s.trump.suit).toBe('diamonds');
    expect(controllerOf(s, S((declarer + 2) % 4))).toBe((declarer + 2) % 4);
  });

  it('all four passing throws the hand in, scoring nothing', () => {
    let s = deal(7);
    for (let i = 0; i < 4; i++) s = callOn(s, PASS);
    expect(s.phase.kind).toBe('scoring');
    if (s.phase.kind !== 'scoring') return;
    expect(s.phase.result.handScores).toEqual([0, 0, 0, 0]);
    expect(s.phase.result.breakdown[0]).toMatchObject({ passedOut: true });
  });

  it('next caller and completion follow the passes', () => {
    const p: AuctionPhase = {
      kind: 'auction',
      toCall: S(2),
      calls: [
        { seat: S(1), call: bid(6, 'hearts') },
        { seat: S(2), call: PASS },
        { seat: S(3), call: PASS },
      ],
      standingBid: { level: 6, strain: 'hearts', by: S(1) },
      doubling: 'none',
      consecutivePasses: 2,
    };
    expect(nextFiveHundredCaller(p)).toBe(0);
    expect(isFiveHundredAuctionComplete(p)).toBe(false);
    expect(isFiveHundredAuctionComplete({ ...p, calls: [...p.calls, { seat: S(0), call: PASS }] })).toBe(true);
  });
});

describe('fiveHundred: the kitty', () => {
  it('the declarer takes the kitty, discards three one at a time, then leads', () => {
    const s0 = deal(8);
    const declarer = auction(s0).toCall;
    const kitty = s0.kitty!;
    let s = soleBid(s0, bid(6, 'notrump'));
    expect(s.phase).toMatchObject({ kind: 'trumpSelection', toAct: declarer, awaitingDiscard: true, discards: 3 });
    expect(s.hands[declarer]).toHaveLength(13);
    expect(kitty.every((k) => s.hands[declarer].some((c) => c.id === k.id))).toBe(true);
    expect(legalTrumpCalls(s, declarer)).toHaveLength(13);
    expect(legalTrumpCalls(s, S((declarer + 1) % 4))).toEqual([]);
    const discarded: string[] = [];
    for (let i = 0; i < 3; i++) {
      const c = s.hands[declarer][i]!;
      discarded.push(c.id);
      s = applyMove(fiveHundred, s, { kind: 'trumpCall', seat: declarer, call: { kind: 'discard', card: c } });
    }
    expect(s.hands[declarer]).toHaveLength(10);
    expect(s.kitty!.map((c) => c.id)).toEqual(discarded);
    expect(s.phase).toMatchObject({ kind: 'playing', currentPlayer: declarer });
    expect(s.maker).toBe(declarer);
  });

  it('every bot discards legally, three times, and the Tactician keeps its trumps and the joker', () => {
    const s0 = deal(9);
    const declarer = auction(s0).toCall;
    let s = soleBid(s0, bid(6, 'spades'));
    for (const bot of [randomBot, tacticianBot, forecasterBot]) {
      const move = chooseMoveForPhase(bot, { state: s, def: fiveHundred, seat: declarer, rng: mulberry32(1) });
      expect(() => applyMove(fiveHundred, s, move!)).not.toThrow();
    }
    const isTrump = (c: Card) => FIVE_HUNDRED_RANKING.effectiveSuit(c, 'spades') === 'spades';
    for (let i = 0; i < 3; i++) {
      const call = fiveHundredDiscard(s, declarer);
      if (call.kind !== 'discard') throw new Error('expected a discard');
      // A trump goes only when nothing else is left to shed.
      if (isTrump(call.card)) expect(s.hands[declarer].every(isTrump)).toBe(true);
      s = applyMove(fiveHundred, s, { kind: 'trumpCall', seat: declarer, call });
    }
    expect(s.phase.kind).toBe('playing');
    expect(s.kitty!.some((c) => c.id === 'joker-1')).toBe(false);
  });
});

describe('fiveHundred: scoring', () => {
  it('made scores the bid, set loses it, all ten on a small bid scores 250', () => {
    expect(contractScore({ level: 7, strain: 'hearts' }, 7)).toBe(200);
    expect(contractScore({ level: 7, strain: 'hearts' }, 6)).toBe(-200);
    expect(contractScore({ level: 7, strain: 'spades' }, 10)).toBe(250);
    expect(contractScore({ level: 8, strain: 'notrump' }, 10)).toBe(320);
  });

  it('pays the declaring side its contract and the defenders 10 a trick, both partners alike', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const r = playMatchResult(fiveHundred, [tacticianBot, tacticianBot, tacticianBot, tacticianBot], seed, 1);
      expect(r.scores[0]).toBe(r.scores[2]);
      expect(r.scores[1]).toBe(r.scores[3]);
    }
  });
});

describe('fiveHundred: the match', () => {
  const contracted = (declarer: SeatIndex): HandState =>
    ({ ...deal(1), contract: { level: 6, strain: 'hearts', doubling: 'none', declarer, dummy: S((declarer + 2) % 4), noDummy: true } }) as HandState;
  const run = (cumulative: SeatTuple<number>, handScores: SeatTuple<number>, declarer: SeatIndex) =>
    fiveHundredFinalize({ aux: undefined, hand: contracted(declarer), handScores, cumulative, targetScore: 500 });

  it('stops the defenders at 490: only a made bid wins', () => {
    const out = run([520, 300, 520, 300], [40, 100, 40, 100], S(1));
    // Seats 0/2 defended: their trick points stop at 490.
    expect(out.scoreDelta).toEqual([-30, 0, -30, 0]);
    expect(out.winners).toBeUndefined();
  });

  it('records what the cap held back for the hand summary, for that hand only', () => {
    const out = run([520, 300, 520, 300], [40, 100, 40, 100], S(1));
    expect(fiveHundredCapped(out.aux)).toEqual([-30, 0, -30, 0]);
    const next = fiveHundredFinalize({
      aux: out.aux,
      hand: contracted(S(1)),
      handScores: [20, 100, 20, 100],
      cumulative: [400, 500, 400, 500],
      targetScore: 500,
    });
    expect(fiveHundredCapped(next.aux)).toBeNull();
    expect(next.aux).toEqual({});
  });

  it('never takes back points a side already had', () => {
    const out = run([490, 300, 490, 300], [0, 100, 0, 100], S(1));
    expect(out.scoreDelta).toEqual([0, 0, 0, 0]);
  });

  it('a side at −500 loses (out the back door)', () => {
    const out = run([-520, 40, -520, 40], [-200, 40, -200, 40], S(0));
    expect(out.winners).toEqual([1, 3]);
  });

  it('a made bid to 500 wins; a side pushed past 500 by trick points does not', () => {
    // Seat 1 declares 7♥ and takes `tricks`; the other six or so go to seats 0/2.
    const scored = (tricks: number): HandState => {
      const filler = (n: number): Card[] => Array.from({ length: 4 * n }, (_, i) => card('spades', 100 + i, `-${n}-${i}`));
      const s: HandState = {
        ...deal(11),
        contract: { level: 7, strain: 'hearts', doubling: 'none', declarer: S(1), dummy: S(3), noDummy: true },
        wonCards: [filler(10 - tricks), filler(tricks), [], []],
        // Scoring counts the tricks themselves (a misère's are three cards each).
        completedTricks: Array.from({ length: 10 }, (_, i) => ({
          plays: [],
          leadSuit: null,
          trumpSuit: 'hearts' as const,
          winner: S(i < tricks ? 1 : 0),
        })),
      };
      return { ...s, phase: { kind: 'scoring', result: fiveHundred.scoring(s) } };
    };
    const at = (scores: SeatTuple<number>) => ({ ...makeMatch(fiveHundred), cumulativeScores: scores });
    const made = finalizeHand(fiveHundred, scored(8), at([400, 320, 400, 320]));
    expect(made.cumulativeScores).toEqual([420, 520, 420, 520]);
    expect([...made.winners!].sort()).toEqual([1, 3]);
    const set = finalizeHand(fiveHundred, scored(4), at([450, 320, 450, 320]));
    expect(set.cumulativeScores).toEqual([490, 120, 490, 120]);
    expect(set.winners).toBeNull();
  });

  it('bot matches end, and the winners are one partnership', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const r = playMatchResult(fiveHundred, [tacticianBot, tacticianBot, tacticianBot, tacticianBot], seed);
      expect(r.decided).toBe(true);
      expect([[0, 2], [1, 3]]).toContainEqual([...r.winners].sort());
    }
  });
});

describe('fiveHundred: the bots bid', () => {
  it('the bidder opens a strong hand and passes a weak one', () => {
    const s0 = deal(12);
    const seat = auction(s0).toCall;
    const strong: Card[] = [JOKER, card('hearts', 11), card('diamonds', 11), card('hearts', 14), card('hearts', 13), card('hearts', 12), card('hearts', 10), card('spades', 14), card('clubs', 14), card('diamonds', 14)];
    const weak: Card[] = [card('spades', 5), card('spades', 7), card('clubs', 6), card('clubs', 8), card('diamonds', 5), card('diamonds', 9), card('hearts', 5), card('hearts', 7), card('spades', 9), card('clubs', 10)];
    const withHand = (h: Card[]): HandState => ({ ...s0, hands: s0.hands.map((x, i) => (i === seat ? h : x)) as unknown as SeatTuple<readonly Card[]> });
    const strongCall = fiveHundredCall({ state: withHand(strong), def: fiveHundred, seat, rng: mulberry32(1) });
    expect(strongCall.kind).toBe('bid');
    if (strongCall.kind === 'bid') expect(strongCall.level).toBeGreaterThanOrEqual(8);
    expect(fiveHundredCall({ state: withHand(weak), def: fiveHundred, seat, rng: mulberry32(1) })).toEqual(PASS);
  });

  it('every bot makes a legal call in every auction state, and the driver default is legal', () => {
    for (let seed = 1; seed <= 12; seed++) {
      let s = deal(seed);
      let guard = 0;
      while (s.phase.kind === 'auction' && guard++ < 40) {
        const seat = s.phase.toCall;
        for (const bot of Object.values(BOTS)) {
          const move = chooseMoveForPhase(bot, { state: s, def: fiveHundred, seat, rng: mulberry32(seed) });
          expect(move?.kind).toBe('call');
          expect(() => applyMove(fiveHundred, s, move!)).not.toThrow();
        }
        const fb = fallbackMove(fiveHundred, s, seat);
        expect(() => applyMove(fiveHundred, s, fb!)).not.toThrow();
        s = applyMove(fiveHundred, s, chooseMoveForPhase(randomBot, { state: s, def: fiveHundred, seat, rng: mulberry32(seed * 7 + guard) })!);
      }
      expect(s.phase.kind).not.toBe('auction');
    }
  });
});

describe('fiveHundred: on the wire', () => {
  it('shows the discards to the declarer alone (wire v15), and exposes no dummy after the opening lead', () => {
    const s0 = deal(13);
    const declarer = auction(s0).toCall;
    // During the auction nobody is sent the kitty, only that three cards lie there.
    for (const seat of [0, 1, 2, 3] as SeatIndex[]) {
      const view = projectHandFor(s0, seat);
      expect(view.kitty).toEqual({ count: 3 });
      for (const c of s0.kitty!) expect(JSON.stringify(view).includes(`"${c.id}"`)).toBe(false);
    }
    let s = soleBid(s0, bid(6, 'hearts'));
    for (let i = 0; i < 3; i++) {
      s = applyMove(fiveHundred, s, { kind: 'trumpCall', seat: declarer, call: fiveHundredDiscard(s, declarer) });
    }
    const discardIds = s.kitty!.map((c) => c.id);
    s = applyMove(fiveHundred, s, { kind: 'play', seat: declarer, card: fiveHundred.legalMoves(s, declarer)[0]! });
    expect(s.exposedSeat ?? null).toBeNull();
    for (const seat of [0, 1, 2, 3] as SeatIndex[]) {
      const view = projectHandFor(s, seat);
      const text = JSON.stringify(view);
      if (seat === declarer) {
        // Its own discards: the declarer laid them away and may remember them.
        expect(view.kitty?.cards?.map((c) => c.id)).toEqual(discardIds);
      } else {
        expect(view.kitty).toEqual({ count: 3 });
        for (const id of discardIds) expect(text.includes(`"${id}"`)).toBe(false);
      }
    }
    const spectator = projectForSpectator(s);
    expect(spectator.kitty).toEqual({ count: 3 });
    for (const id of discardIds) expect(JSON.stringify(spectator).includes(`"${id}"`)).toBe(false);
    expect(spectator.dummySeat).toBeNull();
    // Another seat's reconstruction carries the contract (no dummy) and three card backs.
    const rebuilt = reconstructStateFromPlayerView(projectHandFor(s, S((declarer + 1) % 4)));
    expect(rebuilt.contract?.noDummy).toBe(true);
    expect(rebuilt.kitty).toHaveLength(3);
    expect(rebuilt.kitty!.every((c) => c.id.startsWith('__placeholder'))).toBe(true);
    expect(reconstructStateFromPlayerView(projectHandFor(s, declarer)).kitty!.map((c) => c.id)).toEqual(discardIds);
  });

  it('the schema accepts a joker play and bids to 10; the server, not the schema, rejects 11', () => {
    const move = (m: unknown) => parseClientMessage({ kind: 'move', playerId: 'p', seq: 0, basedOnStateVersion: 0, move: m });
    expect(move({ kind: 'play', seat: 0, card: JOKER }).ok).toBe(true);
    expect(move({ kind: 'call', seat: 0, call: { kind: 'bid', level: 10, strain: 'notrump' } }).ok).toBe(true);
    // The schema is one for every game, and Pinochle bids in points (to 1000):
    // an eleven is well-formed, and Five Hundred's own auction refuses it.
    expect(move({ kind: 'call', seat: 0, call: { kind: 'bid', level: 1001, strain: 'notrump' } }).ok).toBe(false);
    const phase: AuctionPhase = { kind: 'auction', toCall: 0, calls: [], standingBid: null, doubling: 'none', consecutivePasses: 0 };
    expect(fiveHundred.auction!.isLegalCall(phase, { kind: 'bid', level: 11, strain: 'notrump' }, 0)).toBe(false);
  });
});

describe('Five Hundred def edges (deal guard, leader without a contract)', () => {
  it('refuses a deal that leaves no full kitty', () => {
    const deck = buildDeck(fiveHundred.deck);
    const empty: SeatTuple<readonly Card[]> = [[], [], [], []];
    expect(() =>
      fiveHundred.initialHandState({ deck, hands: empty, dealer: 0, handSize: 10, handNumber: 1, dealt: deck.length - 2, houseRules: {}, scores: [0, 0, 0, 0], targetScore: 500 }),
    ).toThrow(/no kitty/);
  });

  it('the declarer leads; with no contract, the seat after the dealer', () => {
    const empty: SeatTuple<readonly Card[]> = [[], [], [], []];
    const base = { hands: empty, dealer: 3 as SeatIndex, firstBidder: () => 0 as SeatIndex, hookRule: false };
    expect(fiveHundred.firstLeader({ ...base, contract: null })).toBe(0);
    const contract = { declarer: 2 as SeatIndex } as unknown as Parameters<typeof fiveHundred.firstLeader>[0]['contract'];
    expect(fiveHundred.firstLeader({ ...base, contract })).toBe(2);
  });
});
