// Bridge defensive opening leads. Each case constructs a playing-phase state
// with a defender on lead and asserts the auction-aware lead engine picks the
// standard card — top of a sequence, partner's suit, a ruffing singleton,
// fourth-best vs notrump, and (the point of the exercise) NOT leading away from
// an honour, especially against a slam.

import { describe, expect, it } from 'vitest';
import { chooseBridgeLead } from '../src/bots/bridgeLead.js';
import { BRIDGE_PARTNERSHIPS } from '../src/games/bridge.js';
import { partnerOf } from '../src/core/types.js';
import type {
  Call, Card, Contract, Doubling, HandState, Level, SeatedCall, SeatIndex, StandardSuit, Strain,
} from '../src/core/types.js';

function hand(clubs: number[], diamonds: number[], hearts: number[], spades: number[]): Card[] {
  const out: Card[] = [];
  const add = (suit: StandardSuit, ranks: number[]): void => {
    for (const r of ranks) out.push({ suit, rank: r, id: `${suit}-${r}` });
  };
  add('clubs', clubs); add('diamonds', diamonds); add('hearts', hearts); add('spades', spades);
  if (out.length !== 13) throw new Error(`hand has ${out.length} cards, need 13`);
  return out;
}

const sBid = (seat: SeatIndex, level: Level, strain: Strain): SeatedCall =>
  ({ seat, call: { kind: 'bid', level, strain } as Call });

/** Lead by seat 0 (a defender: declarer is seat 3, dummy seat 1). */
function lead(opts: {
  hand: Card[];
  strain: Strain;
  level?: Level;
  doubling?: Doubling;
  auction?: SeatedCall[];
}): Card {
  const seat = 0 as SeatIndex;
  const declarer = 3 as SeatIndex;
  const contract: Contract = {
    level: opts.level ?? 4,
    strain: opts.strain,
    doubling: opts.doubling ?? 'none',
    declarer,
    dummy: partnerOf(declarer),
  };
  const state = {
    handNumber: 1,
    dealer: 3 as SeatIndex,
    hands: [opts.hand, [], [], []],
    wonCards: [[], [], [], []],
    trump: { suit: opts.strain === 'notrump' ? null : (opts.strain as StandardSuit), ineligible: null },
    breakStatus: {},
    completedTricks: [],
    bids: [null, null, null, null],
    contract,
    auctionRecord: opts.auction ?? [],
    phase: { kind: 'playing', trick: { leadSuit: null, plays: [] }, currentPlayer: seat, tricksPlayed: 0 },
  } as unknown as HandState;
  return chooseBridgeLead(state, seat, opts.hand, BRIDGE_PARTNERSHIPS);
}

describe('bridge opening leads', () => {
  it('leads the top of a solid honour sequence', () => {
    // ♥ K Q J is a textbook lead vs a spade contract.
    const h = hand([10, 8, 5, 3], [9, 4, 2], [13, 12, 11, 5], [9, 4]);
    const c = lead({ hand: h, strain: 'spades' });
    expect(c).toMatchObject({ suit: 'hearts', rank: 13 });
  });

  it('does not lead away from an unsupported king — picks the safe suit', () => {
    // ♥Kxx and ♦Qxx are traps; ♣ has no honour. Lead a club, never the K or Q.
    const h = hand([10, 8, 5, 3], [12, 7, 3], [13, 6, 2], [9, 4, 2]);
    const c = lead({ hand: h, strain: 'spades' });
    expect(c.suit).toBe('clubs');
    expect(c.rank).toBeLessThan(11); // a small card, not an honour
  });

  it('leads partner\'s bid suit', () => {
    // Partner (seat 2) overcalled diamonds; lead diamonds despite holding no honour there.
    const h = hand([13, 8, 4], [10, 7, 5, 3], [9, 6, 2], [8, 5, 3]);
    const c = lead({ hand: h, strain: 'notrump', level: 3, auction: [sBid(2, 2, 'diamonds')] });
    expect(c.suit).toBe('diamonds');
  });

  it('leads a small singleton for a ruff vs a suit contract', () => {
    const h = hand([11, 8, 6, 3, 2], [13, 7, 5, 2], [9, 5, 3], [4]);
    const c = lead({ hand: h, strain: 'hearts' });
    expect(c).toMatchObject({ suit: 'spades', rank: 4 });
  });

  it('leads fourth-best from the longest suit vs notrump', () => {
    const h = hand([11, 7, 4], [9, 6], [8, 4, 2], [13, 10, 7, 5, 3]);
    const c = lead({ hand: h, strain: 'notrump', level: 3 });
    expect(c).toMatchObject({ suit: 'spades', rank: 5 }); // K T 7 [5] 3 → fourth highest
  });

  it('leads a passive trump vs a slam rather than broaching an honour suit', () => {
    // ♥Kxx, ♦Qxx, ♣Axxxx all cost a trick if led; a low trump is safe.
    const h = hand([14, 8, 5, 3, 2], [12, 7, 3], [13, 6, 2], [7, 4]);
    const c = lead({ hand: h, strain: 'spades', level: 6 });
    expect(c.suit).toBe('spades'); // the trump — passive, gives nothing away
  });
});
