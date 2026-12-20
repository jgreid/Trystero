// The Bridge bots bid as they explain (bridgeBidder.ts against bridgeExplain.ts).
// Two parts:
//  • fixed hands from the report that started this: partner opens, an opponent
//    bids over it, the player bids. The bot's reply, and the words shown for
//    each call, on the board itself (1♥ – 1NT – 2♠) and on the free bids,
//    negative doubles and forcing bids around it;
//  • the audit (bench/bridge-bid-audit.ts) over dealt boards in each system,
//    with bots only and with a player in each chair who bids off the bots'
//    book about half the time: no bot call may break the HCP range, the suit
//    lengths or the figures its own explanation gives, be labelled as the
//    wrong kind of call, or pass a call its partner's explanation calls
//    forcing. The same with the seats in bidding styles of their own
//    (Dasher, Anchor: BiddingAgreements.styles), where each call is held to
//    its caller's ranges. It also holds a ceiling on "overtaken" passes (the bot meant a
//    bid that the opponents' bidding made illegal, and passed instead), which
//    stood near 10 per 100 boards before the bots had replies to interference.

import { describe, expect, it } from 'vitest';
import { dealHand, makeMatch } from '../src/core/engine.js';
import { mulberry32 } from '../src/modules/prng.js';
import { bridge } from '../src/games/bridge.js';
import { bridgeBidder, highCardPoints } from '../src/bots/bridgeBidder.js';
import { describeCall, partnerForces } from '../src/bots/bridgeExplain.js';
import { DEFECT_KINDS, runAudit, type AuditOptions } from '../bench/bridge-bid-audit.js';
import type { Call, Card, HandState, Level, SeatedCall, SeatIndex, StandardSuit, Strain } from '../src/core/types.js';

const RANK: Record<string, number> = { A: 14, K: 13, Q: 12, J: 11, T: 10 };

/** A hand from four strings, spades first: `hand('', 'KJ752', 'AQ742', 'T92')`. */
function hand(spades: string, hearts: string, diamonds: string, clubs: string): Card[] {
  const out: Card[] = [];
  const add = (suit: StandardSuit, ranks: string): void => {
    for (const ch of ranks) {
      const rank = RANK[ch] ?? Number(ch);
      out.push({ suit, rank, id: `${suit}-${rank}` });
    }
  };
  add('spades', spades);
  add('hearts', hearts);
  add('diamonds', diamonds);
  add('clubs', clubs);
  if (out.length !== 13) throw new Error(`hand has ${out.length} cards, need 13`);
  return out;
}

const bid = (level: Level, strain: Strain): Call => ({ kind: 'bid', level, strain });
const PASS: Call = { kind: 'pass' };
const DOUBLE: Call = { kind: 'double' };

/** An auction in turn order from `dealer`. */
function auction(dealer: SeatIndex, ...calls: Call[]): SeatedCall[] {
  return calls.map((call, i) => ({ seat: ((dealer + i) % 4) as SeatIndex, call }));
}

/** The bidder's call for the seat next to speak, holding `h`. */
function callOf(h: Card[], calls: SeatedCall[]): Call {
  const seat = ((calls.at(-1)!.seat + 1) % 4) as SeatIndex;
  const base = dealHand(bridge, makeMatch(bridge), mulberry32(1));
  const hands: Card[][] = [[], [], [], []];
  hands[seat] = h;
  const lastBid = [...calls].reverse().find((c) => c.call.kind === 'bid')!;
  const sb = lastBid.call as Extract<Call, { kind: 'bid' }>;
  const doubled = calls.slice(calls.lastIndexOf(lastBid) + 1).some((c) => c.call.kind === 'double');
  let passes = 0;
  for (let i = calls.length - 1; i >= 0 && calls[i]!.call.kind === 'pass'; i--) passes++;
  const state = {
    ...base,
    hands: hands as unknown as HandState['hands'],
    phase: {
      kind: 'auction',
      toCall: seat,
      calls,
      standingBid: { level: sb.level, strain: sb.strain, by: lastBid.seat },
      doubling: doubled ? 'doubled' : 'none',
      consecutivePasses: passes,
    },
  } as HandState;
  return bridgeBidder({ state, def: bridge, seat, rng: mulberry32(1) });
}

/** The explanation of the last call of `calls`. */
const explain = (calls: SeatedCall[]) => describeCall(calls, calls.length - 1);

describe('partner opens, an opponent bids 1NT over it, the player bids two of a suit', () => {
  // The board from the report: North opened 1♥ on a 5-5 ten-count with a spade
  // void, East overcalled 1NT, South bid 2♠, and North passed without a thought.
  const north = hand('', 'KJ752', 'AQ742', 'T92');
  const toNorth = auction(2, bid(1, 'hearts'), bid(1, 'notrump'), bid(2, 'spades'), PASS);

  it("explains the player's bid as a bid to play, not as an overcall", () => {
    const meaning = explain(toNorth.slice(0, 3));
    expect(meaning.text).toMatch(/^To play: 5\+ spades/);
    expect(meaning.text).not.toMatch(/Overcall/);
    expect(meaning.minLength).toMatchObject({ spades: 5 });
    expect(meaning.forcing).not.toBe('round');
  });

  it('runs from the misfit to a second five-card suit, and says what that shows', () => {
    expect(highCardPoints(north)).toBe(10);
    expect(callOf(north, toNorth)).toEqual(bid(3, 'diamonds'));
    const meaning = explain([...toNorth, { seat: 2, call: bid(3, 'diamonds') }]);
    expect(meaning.text).toMatch(/A second suit: 5\+ diamonds, and a void or singleton in partner's spades/);
    expect(meaning.minLength).toMatchObject({ diamonds: 5 });
    expect(meaning.maxLength).toMatchObject({ spades: 1 });
  });

  it('passes with a hand that can stand spades', () => {
    const flat = hand('Q4', 'KJ752', 'AQ7', 'T92');
    expect(callOf(flat, toNorth)).toEqual(PASS);
    expect(explain([...toNorth, { seat: 2, call: PASS }]).text).toMatch(/to play/);
  });

  it('doubles their 1NT with 10+ instead', () => {
    const south = hand('KQ963', 'J4', 'K85', 'A72');
    const toSouth = toNorth.slice(0, 2);
    expect(callOf(south, toSouth)).toEqual(DOUBLE);
    expect(explain([...toSouth, { seat: 0, call: DOUBLE }])).toMatchObject({ hcp: [10, 37] });
  });
});

describe('free bids over an overcall are forcing, and the opener answers them', () => {
  // South opens 1♦, West overcalls 1♠, North bids 2♥ (5+ hearts, 10+ HCP).
  const toSouth = auction(0, bid(1, 'diamonds'), bid(1, 'spades'), bid(2, 'hearts'), PASS);

  it('explains the free bid with its length and strength, and calls it forcing', () => {
    const meaning = explain(toSouth.slice(0, 3));
    expect(meaning).toMatchObject({ hcp: [10, 37], minLength: { hearts: 5 }, forcing: 'round' });
    expect(partnerForces(toSouth, 0)).toBe(true);
  });

  it('never passes it, even on a minimum with no clear rebid', () => {
    const minimum = hand('J62', 'Q4', 'AQ853', 'K72'); // 12, no spade stopper, five diamonds
    const call = callOf(minimum, toSouth);
    expect(call.kind).toBe('bid');
  });

  it('answers a negative double with the unbid major', () => {
    const south = hand('82', 'KJ73', 'AQ985', 'K4');
    const afterDouble = auction(0, bid(1, 'diamonds'), bid(1, 'spades'), DOUBLE, PASS);
    expect(explain(afterDouble.slice(0, 3)).text).toMatch(/Negative double/);
    expect(callOf(south, afterDouble)).toEqual(bid(2, 'hearts'));
  });

  it('bids a four-card major over a 1NT overcall of partner’s 1NT as natural, with Stayman off', () => {
    const north = hand('KJ973', '84', 'Q72', '953'); // 6 HCP, five spades
    const calls = auction(0, bid(1, 'notrump'), bid(2, 'hearts'));
    expect(callOf(north, calls)).toEqual(bid(2, 'spades'));
    expect(explain([...calls, { seat: 2, call: bid(2, 'spades') }]).text).toMatch(/To play: 5\+ spades.*Stayman and transfers are off/);
  });
});

describe('the audit: every bot call against its own explanation', () => {
  const BOARDS = 1500;
  const tables: { name: string; opts: AuditOptions }[] = [
    { name: "bots only, the player's local table (Forcing 1♣ N-S, Standard E-W)", opts: { boards: BOARDS, seed: 4101, probe: false, system: 'mixed' } },
    { name: 'a player South who bids off the book, local table', opts: { boards: BOARDS, seed: 4102, probe: true, system: 'mixed' } },
    { name: 'a player West, Standard American all round', opts: { boards: BOARDS, seed: 4103, probe: true, system: 'sa', human: 1 } },
    { name: 'a player North, Standard American all round', opts: { boards: BOARDS, seed: 4104, probe: true, system: 'sa', human: 2 } },
    { name: 'a player East, Forcing 1♣ all round', opts: { boards: BOARDS, seed: 4105, probe: true, system: 'fc', human: 3 } },
    // Styled seats (BiddingAgreements.styles): each call is held to the ranges of its caller's style.
    { name: 'every seat a Dasher', opts: { boards: BOARDS, seed: 4107, probe: false, system: 'mixed', styles: ['dasher', 'dasher', 'dasher', 'dasher'] } },
    { name: 'every seat an Anchor', opts: { boards: BOARDS, seed: 4108, probe: false, system: 'mixed', styles: ['anchor', 'anchor', 'anchor', 'anchor'] } },
    { name: 'a style drawn per seat, a player South who bids off the book', opts: { boards: BOARDS, seed: 4109, probe: true, system: 'mixed', styles: 'mixed' } },
    { name: 'a style drawn per seat, a player West, Standard American all round', opts: { boards: BOARDS, seed: 4110, probe: true, system: 'sa', human: 1, styles: 'mixed' } },
  ];

  for (const { name, opts } of tables) {
    it(`finds no bot call that breaks its explanation: ${name}`, () => {
      const result = runAudit(opts);
      expect(result.boards).toBe(BOARDS);
      expect(result.botCalls).toBeGreaterThan(BOARDS * 5);
      if (opts.probe) expect(result.offBook).toBeGreaterThan(BOARDS / 4);
      const defects = result.findings.filter((f) => (DEFECT_KINDS as readonly string[]).includes(f.kind));
      expect(defects.map((f) => `${f.kind}: ${f.line}`)).toEqual([]);
    });
  }

  it('rarely passes because the opponents took the bid it meant to make', () => {
    const result = runAudit({ boards: 3000, seed: 4106, probe: false, system: 'mixed' });
    const overtaken = result.findings.filter((f) => f.kind === 'overtaken').length;
    // 9.6 per 100 boards before the replies to interference; about 2.7 now,
    // nearly all an opener with a minimum and nothing more to say.
    expect((100 * overtaken) / result.boards).toBeLessThan(5);
  });
});
