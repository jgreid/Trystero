// Constructive game/slam bidding. The point of the improved bidder: a
// partnership with the values reaches GAME instead of dying in a partscore.
// These lock in the core sequences — responder captaincy (jump to game, limit
// raise, 1NT/2NT raises) and opener rebids that show the strength the opening
// hid (accept an invitation, drive game with extras).

import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { mulberry32 } from '../src/modules/prng.js';
import { bridge } from '../src/games/bridge.js';
import { bridgeBidder, highCardPoints } from '../src/bots/bridgeBidder.js';
import type {
  Call,
  Card,
  HandState,
  Level,
  SeatedCall,
  SeatIndex,
  StandardSuit,
  Strain,
} from '../src/core/types.js';

/** Build a 13-card hand from explicit ranks per suit (clubs, diamonds, hearts, spades). */
function hand(clubs: number[], diamonds: number[], hearts: number[], spades: number[]): Card[] {
  const out: Card[] = [];
  const add = (suit: StandardSuit, ranks: number[]): void => {
    for (const r of ranks) out.push({ suit, rank: r, id: `${suit}-${r}` });
  };
  add('clubs', clubs);
  add('diamonds', diamonds);
  add('hearts', hearts);
  add('spades', spades);
  if (out.length !== 13) throw new Error(`hand has ${out.length} cards, need 13`);
  return out;
}

const bid = (level: Level, strain: Strain): Call => ({ kind: 'bid', level, strain });
const pass = (): Call => ({ kind: 'pass' });
const seatedBid = (seat: SeatIndex, level: Level, strain: Strain): SeatedCall => ({ seat, call: bid(level, strain) });
const seatedPass = (seat: SeatIndex): SeatedCall => ({ seat, call: pass() });

interface AuctionOpts {
  readonly hands: readonly Card[][];
  readonly seat: SeatIndex;
  readonly toCall: SeatIndex;
  readonly calls?: readonly SeatedCall[];
  readonly standingBid?: { level: Level; strain: Strain; by: SeatIndex } | null;
}

function auctionState(opts: AuctionOpts): HandState {
  const base = dealHand(bridge, makeMatch(bridge), mulberry32(1));
  return {
    ...base,
    hands: opts.hands as unknown as HandState['hands'],
    phase: {
      kind: 'auction',
      toCall: opts.toCall,
      calls: opts.calls ?? [],
      standingBid: opts.standingBid ?? null,
      doubling: 'none',
      consecutivePasses: 0,
    },
  } as HandState;
}

const call = (opts: AuctionOpts): Call =>
  bridgeBidder({ state: auctionState(opts), def: bridge, seat: opts.seat, rng: mulberry32(1) });

// Partner is seat 0; responder is seat 2. A one-of-a-suit opening + a pass.
const opened = (level: Level, strain: Strain): SeatedCall[] => [seatedBid(0, level, strain), seatedPass(1)];
const sbOf = (level: Level, strain: Strain): { level: Level; strain: Strain; by: SeatIndex } =>
  ({ level, strain, by: 0 as SeatIndex });

describe('bridgeBidder — opening the strong balanced hands', () => {
  it('opens 2NT on a balanced 20–21', () => {
    const h = hand([14, 13, 5], [14, 11, 5], [13, 9, 4], [14, 12, 8, 3]); // 21 HCP, 4-3-3-3
    expect(highCardPoints(h)).toBe(21);
    expect(call({ hands: [h, [], [], []], seat: 0, toCall: 0 })).toEqual(bid(2, 'notrump'));
  });

  it('still opens one-of-a-suit on a balanced 18–19 (out of the 1NT/2NT ranges)', () => {
    const h = hand([14, 13, 5, 2], [14, 9, 5], [13, 9, 4], [14, 8, 3]); // 18 HCP, longest = clubs
    expect(highCardPoints(h)).toBe(18);
    const c = call({ hands: [h, [], [], []], seat: 0, toCall: 0 });
    expect(c).toEqual(bid(1, 'clubs'));
  });
});

describe('bridgeBidder — responder reaches game', () => {
  it('forces to game with Jacoby 2NT on four-card support and 13+ HCP', () => {
    // Partner opened 1♥. Responder: 4 hearts, 13 HCP, no shortness → 2NT, game forcing.
    const h = hand([9, 7, 5], [13, 6, 2], [13, 12, 5, 2], [14, 11, 3]); // ♥KQ, ♦K, ♠AJ = 13
    expect(highCardPoints(h)).toBe(13);
    const c = call({ hands: [[], [], h, []], seat: 2, toCall: 2, calls: opened(1, 'hearts'), standingBid: sbOf(1, 'hearts') });
    expect(c).toEqual(bid(2, 'notrump'));
  });

  it('jumps to 4 of a major with three-card support and game values', () => {
    // Partner opened 1♥. Responder: 3 hearts, 13 HCP → straight to game (the raise for no slam interest).
    const h = hand([9, 7, 5, 4], [13, 6, 2], [13, 12, 5], [14, 11, 3]); // ♥KQ, ♦K, ♠AJ = 13
    expect(highCardPoints(h)).toBe(13);
    const c = call({ hands: [[], [], h, []], seat: 2, toCall: 2, calls: opened(1, 'hearts'), standingBid: sbOf(1, 'hearts') });
    expect(c).toEqual(bid(4, 'hearts'));
  });

  it('makes a limit (invitational) raise with a fit and 10–12', () => {
    // Partner opened 1♠. Responder: 3 spades, 10 HCP → 3♠ invitational.
    const h = hand([11, 7, 3], [12, 9, 6], [14, 8, 5, 3], [13, 7, 4]); // ♣J ♦Q ♥A ♠K = 10, 3 spades
    expect(highCardPoints(h)).toBe(10);
    const c = call({ hands: [[], [], h, []], seat: 2, toCall: 2, calls: opened(1, 'spades'), standingBid: sbOf(1, 'spades') });
    expect(c).toEqual(bid(3, 'spades'));
  });

  it('raises partner\'s 1NT to 3NT with game values and no four-card major', () => {
    const h = hand([14, 9, 5, 2], [13, 8, 4], [12, 7, 3], [11, 6, 2]); // 10 HCP, no 4-card major
    expect(highCardPoints(h)).toBe(10);
    const after1NT: SeatedCall[] = [seatedBid(0, 1, 'notrump'), seatedPass(1)];
    const c = call({ hands: [[], [], h, []], seat: 2, toCall: 2, calls: after1NT, standingBid: sbOf(1, 'notrump') });
    expect(c).toEqual(bid(3, 'notrump'));
  });

  it('raises partner\'s 2NT to 3NT with a smattering of values', () => {
    const h = hand([12, 7, 5], [13, 8, 4], [9, 6, 3], [11, 7, 5, 2]); // 6 HCP
    expect(highCardPoints(h)).toBe(6);
    const after2NT: SeatedCall[] = [seatedBid(0, 2, 'notrump'), seatedPass(1)];
    const c = call({ hands: [[], [], h, []], seat: 2, toCall: 2, calls: after2NT, standingBid: sbOf(2, 'notrump') });
    expect(c).toEqual(bid(3, 'notrump'));
  });

  it('does not overreach: a 9-count with no fit responds a non-game 1NT', () => {
    // Partner opened 1♠; responder has 9 HCP, two spades, no biddable new suit
    // above spades → a natural 1NT response, not a hung game.
    const h = hand([13, 7, 4, 3, 2], [12, 9, 5], [11, 8, 6], [13, 5]); // ♣K ♦Q ♥J ♠K = 9, 2 spades
    expect(highCardPoints(h)).toBe(9);
    const c = call({ hands: [[], [], h, []], seat: 2, toCall: 2, calls: opened(1, 'spades'), standingBid: sbOf(1, 'spades') });
    expect(c).toEqual(bid(1, 'notrump'));
  });
});

describe('bridgeBidder — opener shows the strength the opening hid', () => {
  it('accepts a limit raise with a sound opener', () => {
    // 1♥ – (P) – 3♥ (limit) – (P); opener has 13+ and drives game.
    const calls: SeatedCall[] = [...opened(1, 'hearts'), seatedBid(2, 3, 'hearts'), seatedPass(3)];
    const sb = { level: 3 as Level, strain: 'hearts' as Strain, by: 2 as SeatIndex };
    const h = hand([9, 4, 3], [14, 6], [14, 13, 7, 5, 2], [12, 8, 4]); // ♦A ♥AK ♠Q = 13, 5 hearts
    expect(highCardPoints(h)).toBe(13);
    const c = call({ hands: [h, [], [], []], seat: 0, toCall: 0, calls, standingBid: sb });
    expect(c).toEqual(bid(4, 'hearts'));
  });

  it('drives to game over a single raise with a big hand', () => {
    // 1♠ – (P) – 2♠ (single raise) – (P); opener has 20 and bids game.
    const calls: SeatedCall[] = [...opened(1, 'spades'), seatedBid(2, 2, 'spades'), seatedPass(3)];
    const sb = { level: 2 as Level, strain: 'spades' as Strain, by: 2 as SeatIndex };
    const h = hand([13, 8, 3], [14, 9, 6], [14, 4], [14, 13, 12, 7, 5]); // ♣K ♦A ♥A ♠AKQ = 20, 5 spades
    expect(highCardPoints(h)).toBe(20);
    const c = call({ hands: [h, [], [], []], seat: 0, toCall: 0, calls, standingBid: sb });
    expect(c).toEqual(bid(4, 'spades'));
  });

  it('passes a single raise with a dead minimum (no phantom game)', () => {
    // 1♠ – (P) – 2♠ – (P); opener has a flat 13 → pass, do not hang a game.
    const calls: SeatedCall[] = [...opened(1, 'spades'), seatedBid(2, 2, 'spades'), seatedPass(3)];
    const sb = { level: 2 as Level, strain: 'spades' as Strain, by: 2 as SeatIndex };
    const h = hand([13, 8, 3], [12, 9, 6], [13, 4], [14, 11, 9, 7, 5]); // ♣K ♦Q ♥K ♠AJ = 13, 5 spades
    expect(highCardPoints(h)).toBe(13);
    const c = call({ hands: [h, [], [], []], seat: 0, toCall: 0, calls, standingBid: sb });
    expect(c).toEqual(pass());
  });
});

describe('bridgeBidder — always returns a legal call', () => {
  it('never produces an illegal or below-the-standing-bid call across random auctions', () => {
    // Fuzz: deal, run four bots, assert every call is legal and the auction ends.
    for (let seed = 0; seed < 200; seed++) {
      let state = dealHand(bridge, makeMatch(bridge), mulberry32(seed * 31 + 1));
      let safety = 80;
      while (state.phase.kind === 'auction' && safety-- > 0) {
        const seat = state.phase.toCall;
        const c = bridgeBidder({ state, def: bridge, seat, rng: mulberry32(seed + seat) });
        // A bid must strictly exceed the standing bid.
        if (c.kind === 'bid') {
          const sb = state.phase.standingBid;
          if (sb) {
            const strainOrder = ['clubs', 'diamonds', 'hearts', 'spades', 'notrump'];
            const higher = c.level > sb.level || (c.level === sb.level && strainOrder.indexOf(c.strain) > strainOrder.indexOf(sb.strain));
            expect(higher, `seed ${seed}: ${c.level}${c.strain} over ${sb.level}${sb.strain}`).toBe(true);
          }
        }
        state = applyMove(bridge, state, { kind: 'call', seat, call: c });
      }
      expect(state.phase.kind).not.toBe('auction'); // terminated within the safety cap
    }
  });
});

describe('bridgeBidder — limit raises are a real invitation', () => {
  it('declines a limit raise with a flat dead-minimum opener', () => {
    // 1♥ – (P) – 3♥ (limit, 10–12) – (P); opener is a flat 13 with no
    // shortness → ~23 combined, not game values. The old game(13) threshold
    // was satisfied by every opener by construction, so limit raises played
    // identically to game raises.
    const calls: SeatedCall[] = [...opened(1, 'hearts'), seatedBid(2, 3, 'hearts'), seatedPass(3)];
    const sb = { level: 3 as Level, strain: 'hearts' as Strain, by: 2 as SeatIndex };
    const h = hand([13, 7, 4], [12, 9, 6], [14, 11, 8, 5], [13, 8, 2]); // ♣K ♦Q ♥AJ ♠K = 13, 4-3-3-3
    expect(highCardPoints(h)).toBe(13);
    const c = call({ hands: [h, [], [], []], seat: 0, toCall: 0, calls, standingBid: sb });
    expect(c).toEqual(pass());
  });
});

describe('bridgeBidder — accepted minor invitations land in GAME', () => {
  it('accepts opener\'s 3♣ invite with 3NT (balanced), not a 4♣ partscore', () => {
    // 1♣ – (P) – 2♣ – (P) – 3♣ (invite) – (P); responder has 9 balanced.
    // 4♣ is a dead partscore (opener passes it); game is 3NT or 5♣.
    const calls: SeatedCall[] = [
      ...opened(1, 'clubs'),
      seatedBid(2, 2, 'clubs'),
      seatedPass(3),
      seatedBid(0, 3, 'clubs'),
      seatedPass(1),
    ];
    const sb = { level: 3 as Level, strain: 'clubs' as Strain, by: 0 as SeatIndex };
    const h = hand([13, 9, 4], [12, 8, 3], [13, 7, 2], [11, 6, 5, 2]); // 9 HCP, 3-3-3-4
    expect(highCardPoints(h)).toBe(9);
    const c = call({ hands: [[], [], h, []], seat: 2, toCall: 2, calls, standingBid: sb });
    expect(c).toEqual(bid(3, 'notrump'));
  });

  it('accepts opener\'s raise of a new minor with 3NT (balanced), not 4♣', () => {
    // 1♠ – (P) – 2♣ – (P) – 3♣ (raise) – (P); responder 11 balanced → 3NT.
    const calls: SeatedCall[] = [
      ...opened(1, 'spades'),
      seatedBid(2, 2, 'clubs'),
      seatedPass(3),
      seatedBid(0, 3, 'clubs'),
      seatedPass(1),
    ];
    const sb = { level: 3 as Level, strain: 'clubs' as Strain, by: 0 as SeatIndex };
    const h = hand([14, 12, 8, 5], [13, 7, 3], [12, 9, 4], [10, 6, 2]); // 11 HCP, 4-3-3-3
    expect(highCardPoints(h)).toBe(11);
    const c = call({ hands: [[], [], h, []], seat: 2, toCall: 2, calls, standingBid: sb });
    expect(c).toEqual(bid(3, 'notrump'));
  });
});
