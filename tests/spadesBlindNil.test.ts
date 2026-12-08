// Spades' blind nil (canonical-rules pass, 2026-12-07; a house rule, off by
// default): who is offered it (a side at least 100 behind, the rule on), that a seat still offered
// it is shown no cards and may only bid blind or look, that looking keeps the
// seat on turn, the two-card exchange between a blind nil bidder and its
// partner (the only two seats that pass), the ±200 score, the bots' answer
// and the driver's legal fallback, and the wire schema's `blind` on a bid.

import { describe, expect, it } from 'vitest';
import type { HandState, MatchState, SeatIndex, SeatTuple } from '../src/core/types.js';
import { InvalidMoveError } from '../src/core/types.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { blindAnswer, chooseMoveForPhase, fallbackMove } from '../src/core/botMove.js';
import { mulberry32 } from '../src/modules/prng.js';
import { spades } from '../src/games/index.js';
import { BLIND_NIL_DEFICIT, SPADES_BLIND_NIL } from '../src/games/spades.js';
import { spadesNilAdjust } from '../src/modules/scoring.js';
import { projectForSpectator, projectHandFor } from '../src/wire/view.js';
import { reconstructStateFromPlayerView } from '../src/wire/reconstruct.js';
import { parseClientMessage } from '../src/wire/schema.js';
import { tacticianBot } from '../src/bots/index.js';
import { playHand } from '../src/sim/runner.js';

/** A match where seats 0 and 2 trail by `behind` (dealer 0 next, so seat 1 bids first). */
const matchBehind = (behind: number, rules: Record<string, boolean> = { [SPADES_BLIND_NIL]: true }): MatchState => ({
  ...makeMatch(spades, { houseRules: rules }),
  cumulativeScores: [100, 100 + behind, 100, 100 + behind] as SeatTuple<number>,
});
const deal = (behind: number, seed = 3, rules?: Record<string, boolean>): HandState =>
  dealHand(spades, matchBehind(behind, rules), mulberry32(seed));
const bid = (s: HandState, seat: SeatIndex, n: number, blind?: 'declare' | 'look'): HandState =>
  applyMove(spades, s, { kind: 'bid', seat, bid: n, ...(blind ? { blind } : {}) });

describe('Spades blind nil: the offer', () => {
  it('goes to both seats of a side at least 100 behind', () => {
    const s = deal(BLIND_NIL_DEFICIT);
    expect(s.blind).toEqual({ open: [true, false, true, false], declared: [false, false, false, false], behind: [100, 0, 100, 0] });
  });

  it('is not made to a side less than 100 behind, or with the house rule off', () => {
    expect(deal(BLIND_NIL_DEFICIT - 10).blind).toBeUndefined();
    expect(deal(300, 3, { [SPADES_BLIND_NIL]: false }).blind).toBeUndefined();
    // Off by default: a plain match never offers it, however far behind a side is.
    expect(deal(300, 3, {}).blind).toBeUndefined();
    expect(dealHand(spades, makeMatch(spades), mulberry32(3)).blind).toBeUndefined();
  });

  it('shows the seat no cards until it decides, and everyone that the offer stands', () => {
    const s = deal(150);
    expect(projectHandFor(s, 0).hand).toEqual([]);
    expect(projectHandFor(s, 0).handSizes).toEqual([13, 13, 13, 13]);
    expect(projectHandFor(s, 1).hand).toHaveLength(13);
    expect(projectHandFor(s, 1).blind?.open).toEqual([true, false, true, false]);
    expect(projectForSpectator(s).blind?.open).toEqual([true, false, true, false]);
    expect(reconstructStateFromPlayerView(projectHandFor(s, 0)).blind).toEqual(s.blind);
  });
});

describe('Spades blind nil: the bid', () => {
  it('lets an offered seat only bid blind or look; looking keeps it on turn and turns the cards over', () => {
    let s = bid(deal(150), 1, 3);
    expect(s.phase).toMatchObject({ kind: 'bidding', bidder: 2 });
    expect(() => bid(s, 2, 4)).toThrow(InvalidMoveError);
    s = bid(s, 2, 0, 'look');
    expect(s.phase).toMatchObject({ kind: 'bidding', bidder: 2 });
    expect(s.bids[2]).toBeNull();
    expect(s.blind?.open).toEqual([true, false, false, false]);
    expect(projectHandFor(s, 2).hand).toHaveLength(13);
    // Having looked, it bids like anyone else, and cannot go back to blind.
    expect(() => bid(s, 2, 0, 'declare')).toThrow(/no blind bid/);
    s = bid(s, 2, 4);
    expect(s.bids[2]).toBe(4);
  });

  it('records a blind bid as a nil, whatever number came with it', () => {
    let s = bid(deal(150), 1, 3);
    s = bid(s, 2, 7, 'declare');
    expect(s.bids[2]).toBe(0);
    expect(s.blind?.declared).toEqual([false, false, true, false]);
    expect(s.blind?.open[2]).toBe(false);
    expect(s.phase).toMatchObject({ kind: 'bidding', bidder: 3 });
  });

  it('refuses a blind answer from a seat that was not offered one', () => {
    expect(() => bid(deal(150), 1, 0, 'declare')).toThrow(/no blind bid/);
    expect(() => bid(dealHand(spades, makeMatch(spades), mulberry32(3)), 1, 0, 'look')).toThrow(/no blind bid/);
  });
});

describe('Spades blind nil: the exchange', () => {
  /** Seat 2 bids blind nil, seat 0 looks and bids 4. */
  const afterBids = (): HandState => {
    let s = bid(deal(150), 1, 3);
    s = bid(s, 2, 0, 'declare');
    s = bid(s, 3, 3);
    s = bid(s, 0, 0, 'look');
    return bid(s, 0, 4);
  };

  it('has the blind nil bidder and its partner swap two cards; the other side passes nothing', () => {
    const s = afterBids();
    expect(s.phase.kind).toBe('passing');
    if (s.phase.kind !== 'passing') return;
    expect(s.phase.pass.direction).toBe('across');
    expect(s.phase.pass.selections).toEqual([null, [], null, []]);
    expect(() => applyMove(spades, s, { kind: 'passSelect', seat: 1, cards: s.hands[1].slice(0, 2) })).toThrow(InvalidMoveError);
    const give0 = s.hands[0].slice(0, 2);
    const give2 = s.hands[2].slice(0, 2);
    let t = applyMove(spades, s, { kind: 'passSelect', seat: 0, cards: give0 });
    t = applyMove(spades, t, { kind: 'passSelect', seat: 2, cards: give2 });
    expect(t.phase.kind).toBe('playing');
    expect(t.hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    for (const c of give0) expect(t.hands[2].some((x) => x.id === c.id)).toBe(true);
    for (const c of give2) expect(t.hands[0].some((x) => x.id === c.id)).toBe(true);
    expect(t.hands[1]).toEqual(s.hands[1]);
  });

  it('goes straight to play when nobody bid blind', () => {
    let s = bid(deal(150), 1, 3);
    s = bid(s, 2, 0, 'look');
    s = bid(s, 2, 3);
    s = bid(s, 3, 3);
    s = bid(s, 0, 0, 'look');
    s = bid(s, 0, 4);
    expect(s.phase.kind).toBe('playing');
  });

  it('the def’s suggestion sheds the bidder’s top spades and gives the partner’s lowest side cards', () => {
    const s = afterBids();
    const fromBidder = spades.passing!.suggest!(s, 2);
    const spadesHeld = s.hands[2].filter((c) => c.suit === 'spades').sort((a, b) => b.rank - a.rank);
    expect(fromBidder).toHaveLength(2);
    if (spadesHeld.length >= 2) expect(fromBidder.map((c) => c.id)).toEqual(spadesHeld.slice(0, 2).map((c) => c.id));
    const fromPartner = spades.passing!.suggest!(s, 0);
    const side = s.hands[0].filter((c) => c.suit !== 'spades');
    const lowest = Math.min(...side.map((c) => c.rank));
    expect(fromPartner).toHaveLength(2);
    expect(fromPartner[0]!.rank).toBe(lowest);
    expect(fromPartner.every((c) => c.suit !== 'spades')).toBe(true);
  });
});

describe('Spades blind nil: the score', () => {
  it('is worth 200 either way, a plain nil 100', () => {
    expect(spadesNilAdjust(0, 0, true)).toBe(200);
    expect(spadesNilAdjust(0, 2, true)).toBe(-200);
    expect(spadesNilAdjust(0, 0)).toBe(100);
    expect(spadesNilAdjust(3, 3, true)).toBe(0);
  });

  it('a whole hand with a blind nil scores it on the bidder’s side', () => {
    // Bots that all bid blind when offered: the side behind gets one blind nil.
    const eager = { ...spades, botHints: { ...spades.botHints, blindBidWhenBehind: 100 } };
    for (const seed of [1, 2, 3, 4, 5]) {
      const s = playHand(eager, [tacticianBot, tacticianBot, tacticianBot, tacticianBot], matchBehind(300), seed);
      expect(s.phase.kind).toBe('scoring');
      if (s.phase.kind !== 'scoring') continue;
      const blindSeats = ([0, 1, 2, 3] as const).filter((x) => s.blind?.declared[x]);
      expect(blindSeats).toHaveLength(1);
      const seat = blindSeats[0]!;
      const took = s.wonCards[seat].length / 4;
      expect(s.phase.result.breakdown[seat]).toMatchObject({ blindNil: true, nilBonus: took === 0 ? 200 : -200 });
      expect(s.hands.every((h) => h.length === 0)).toBe(true);
    }
  });
});

describe('Spades blind nil: bots', () => {
  it('look unless their side is far enough behind, and never both partners', () => {
    expect(blindAnswer(spades, deal(150), 2)).toBe('look');
    expect(blindAnswer(spades, deal(250), 2)).toBe('declare');
    expect(blindAnswer(spades, deal(250), 1)).toBeNull();
    let s = bid(deal(250), 1, 3);
    s = bid(s, 2, 0, 'declare');
    s = bid(s, 3, 3);
    expect(blindAnswer(spades, s, 0)).toBe('look');
  });

  it('the driver answers the offer for any bot, and the fallback looks', () => {
    const s = bid(deal(250), 1, 3);
    const ctx = { state: s, def: spades, seat: 2 as SeatIndex, rng: mulberry32(1) };
    expect(chooseMoveForPhase(tacticianBot, ctx)).toMatchObject({ kind: 'bid', blind: 'declare' });
    expect(fallbackMove(spades, s, 2)).toMatchObject({ kind: 'bid', blind: 'look' });
    expect(() => applyMove(spades, s, fallbackMove(spades, s, 2)!)).not.toThrow();
  });
});

describe('Spades blind nil: the wire', () => {
  it('a bid move may carry blind: declare or look, and nothing else', () => {
    const move = (blind: unknown) =>
      parseClientMessage({ kind: 'move', playerId: 'p2', seq: 1, basedOnStateVersion: 1, move: { kind: 'bid', seat: 2, bid: 0, blind } });
    expect(move('declare').ok).toBe(true);
    expect(move('look').ok).toBe(true);
    expect(move('peek').ok).toBe(false);
  });
});
