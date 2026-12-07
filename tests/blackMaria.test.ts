// Black Maria and the seams it needs: the 51-card pack (no 2♣) dealt
// seventeen each to three seats, a pass that steps over the empty fourth
// chair (right by default, left as a house rule), the penalty table (hearts
// 1, A♠ 7, K♠ 10, Q♠ 13) and its house rules (only the queen; shooting the
// moon), a low-score-wins match the empty chair can never win, the house
// rules carried on the hand and projected, and the bots: the Tactician's
// pass and play by the game's own penalty table, and whole bot-played matches,
// one of them through the server and the wire format.
import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../src/core/engine.js';
import type { Card, HandState, MatchState, SeatIndex } from '../src/core/types.js';
import { playingSeats } from '../src/core/types.js';
import { blackMaria } from '../src/games/index.js';
import { PASS_LEFT, QUEEN_ONLY, SHOOT_THE_MOON, blackMariaPenalty, blackMariaPoints } from '../src/games/blackMaria.js';
import { mulberry32 } from '../src/modules/prng.js';
import { forecasterBot, randomBot, saboteurBot, specialistBot, tacticianBot } from '../src/bots/index.js';
import { penaltyAvoidanceCard, penaltyAvoidancePass } from '../src/bots/penaltyAvoidance.js';
import { projectForSpectator, projectHandFor } from '../src/wire/view.js';
import { reconstructStateFromPlayerView } from '../src/wire/reconstruct.js';
import { playMatch, playOut, standardRngPool } from '../src/sim/runner.js';
import { passReceiver } from '../src/ui/data/seatPosition.js';
import { InProcessServer, LocalClient, fillSeatsWithBots } from '../src/server/index.js';
import type { ClientMessage, ServerMessage } from '../src/wire/types.js';

const T = tacticianBot;
const c = (suit: Card['suit'], rank: number): Card => ({ suit, rank, id: `${suit}-${rank}` });
const rules = (on: Readonly<Record<string, boolean>> = {}): MatchState => makeMatch(blackMaria, { houseRules: on });
const deal = (seed = 1, match: MatchState = rules()): HandState => dealHand(blackMaria, match, mulberry32(seed));

/** Every seat passes its first three cards. */
function passAll(s: HandState): HandState {
  for (const seat of [0, 1, 2] as const) {
    s = applyMove(blackMaria, s, { kind: 'passSelect', seat, cards: s.hands[seat].slice(0, 3) });
  }
  return s;
}

/** A scored-looking state: `won` cards per seat, everything else from a fresh deal. */
const withWon = (won: readonly [readonly Card[], readonly Card[], readonly Card[]], match = rules()): HandState => ({
  ...deal(1, match),
  wonCards: [won[0], won[1], won[2], []],
});

const HEARTS = Array.from({ length: 13 }, (_, i) => c('hearts', i + 2));
const SPADES3 = [c('spades', 14), c('spades', 13), c('spades', 12)];

describe('the table and the pack', () => {
  it('seats three and deals seventeen each from 51 cards, without the 2♣', () => {
    expect(playingSeats(blackMaria)).toEqual([0, 1, 2]);
    const s = deal();
    expect(s.hands.map((h) => h.length)).toEqual([17, 17, 17, 0]);
    const all = s.hands.flat();
    expect(new Set(all.map((x) => x.id)).size).toBe(51);
    expect(all.some((x) => x.suit === 'clubs' && x.rank === 2)).toBe(false);
  });

  it('plays seventeen three-card tricks with no trump', () => {
    const s = playOut(blackMaria, [T, T, T, T], deal(3), standardRngPool(3));
    expect(s.completedTricks).toHaveLength(17);
    expect(s.trump.suit).toBeNull();
    for (const t of s.completedTricks) expect(t.plays.map((p) => p.seat).sort()).toEqual([0, 1, 2]);
  });
});

describe('the pass', () => {
  it('goes to the right, stepping over the empty chair', () => {
    const before = deal(5);
    expect(before.phase.kind === 'passing' && before.phase.pass.direction).toBe('right');
    expect(before.phase.kind === 'passing' && before.phase.pass.selections).toEqual([null, null, null, []]);
    const after = passAll(before);
    expect(after.phase.kind).toBe('playing');
    expect(after.hands.map((h) => h.length)).toEqual([17, 17, 17, 0]);
    // Clockwise is 0 → 1 → 2, so the right-hand neighbour of 0 is 2.
    const to: Record<number, SeatIndex> = { 0: 2, 1: 0, 2: 1 };
    for (const seat of [0, 1, 2] as const) {
      const sent = before.hands[seat].slice(0, 3);
      expect(after.passLog?.[seat]?.to).toBe(to[seat]);
      for (const card of sent) expect(after.hands[to[seat]!].some((x) => x.id === card.id)).toBe(true);
    }
  });

  it('goes to the left under the house rule', () => {
    const before = deal(5, rules({ [PASS_LEFT]: true }));
    const after = passAll(before);
    const to: Record<number, SeatIndex> = { 0: 1, 1: 2, 2: 0 };
    for (const seat of [0, 1, 2] as const) expect(after.passLog?.[seat]?.to).toBe(to[seat]);
  });

  it('the UI names the same receiver as the engine', () => {
    expect([0, 1, 2].map((s) => passReceiver(s as SeatIndex, 'right', 3))).toEqual([2, 0, 1]);
    expect([0, 1, 2].map((s) => passReceiver(s as SeatIndex, 'left', 3))).toEqual([1, 2, 0]);
    // Four-handed games are unchanged.
    expect(passReceiver(0, 'right')).toBe(3);
  });
});

describe('play', () => {
  it('the player on the dealer’s left leads, and may lead a heart at once', () => {
    const s = passAll(deal(7));
    if (s.phase.kind !== 'playing') throw new Error('not playing');
    expect(s.dealer).toBe(0);
    expect(s.phase.currentPlayer).toBe(1);
    expect(blackMaria.legalMoves(s, 1)).toHaveLength(17);
  });

  it('the dealer rotates round the three players only', () => {
    let match = rules();
    const dealers: number[] = [];
    for (let i = 0; i < 4; i++) {
      const s = playOut(blackMaria, [T, T, T, T], dealHand(blackMaria, match, mulberry32(i + 1)), standardRngPool(i));
      dealers.push(s.dealer);
      match = { ...finalizeHand(blackMaria, s, match), winners: null };
    }
    expect(dealers).toEqual([0, 1, 2, 0]);
  });
});

describe('scoring', () => {
  it('a heart is 1, the A♠ 7, the K♠ 10 and the Q♠ 13: 43 a hand', () => {
    expect(blackMariaPenalty(c('hearts', 14), undefined)).toBe(1);
    expect(SPADES3.map((x) => blackMariaPenalty(x, undefined))).toEqual([7, 10, 13]);
    expect(blackMariaPenalty(c('spades', 11), undefined)).toBe(0);
    const s = withWon([[...HEARTS.slice(0, 5), c('spades', 12)], [c('spades', 14), c('clubs', 9)], [...HEARTS.slice(5), c('spades', 13)]]);
    const r = blackMaria.scoring(s);
    expect(r.handScores).toEqual([18, 7, 18, 0]);
    expect(r.breakdown[0]).toMatchObject({ hearts: 5, queen: true, king: false, ace: false, points: 18 });
    expect(r.breakdown[3]).toEqual({ emptySeat: true });
  });

  it('every bot-played hand shares out exactly 43', () => {
    for (const seed of [1, 2, 3]) {
      const s = playOut(blackMaria, [T, T, T, T], deal(seed), standardRngPool(seed));
      expect(blackMariaPoints(s).reduce((a, b) => a + b, 0)).toBe(43);
    }
  });

  it('house rule: only the queen counts (26 a hand)', () => {
    const match = rules({ [QUEEN_ONLY]: true });
    const s = withWon([[...SPADES3], HEARTS, []], match);
    expect(s.houseRules?.[QUEEN_ONLY]).toBe(true);
    expect(blackMaria.scoring(s).handScores).toEqual([13, 13, 0, 0]);
    expect(blackMaria.scoring(s).breakdown[0]).toMatchObject({ queen: true, king: false, ace: false });
  });

  it('taking everything is 43 on your score, unless the table shoots the moon', () => {
    const all: readonly [readonly Card[], readonly Card[], readonly Card[]] = [[], [...HEARTS, ...SPADES3], []];
    expect(blackMaria.scoring(withWon(all)).handScores).toEqual([0, 43, 0, 0]);
    const moon = blackMaria.scoring(withWon(all, rules({ [SHOOT_THE_MOON]: true })));
    expect(moon.handScores).toEqual([0, -43, 0, 0]);
    expect(moon.shotTheMoon).toBe(1);
    // With only the queen counting, the moon is the 26.
    const both = blackMaria.scoring(withWon([[...HEARTS, c('spades', 12)], [], []], rules({ [SHOOT_THE_MOON]: true, [QUEEN_ONLY]: true })));
    expect(both.handScores).toEqual([-26, 0, 0, 0]);
  });
});

describe('the match', () => {
  it('ends when someone reaches the target, and the lowest of the three wins (never the empty chair)', () => {
    const match: MatchState = { ...rules(), cumulativeScores: [90, 40, 55, 0] };
    const s = withWon([[...HEARTS.slice(0, 10)], [c('spades', 12)], [...HEARTS.slice(10), c('spades', 14), c('spades', 13)]], match);
    const scored: HandState = { ...s, phase: { kind: 'scoring', result: blackMaria.scoring(s) } };
    const after = finalizeHand(blackMaria, scored, match);
    expect(after.cumulativeScores).toEqual([100, 53, 75, 0]);
    expect(after.winners).toEqual([1]);
  });

  it('bot matches finish, with a winner among the three players', () => {
    for (const bots of [
      [T, T, T, T],
      [randomBot, randomBot, randomBot, randomBot],
      [saboteurBot, T, specialistBot, T],
    ]) {
      const run = playMatch(blackMaria, bots, 11);
      expect(run.match.winners?.length).toBeGreaterThan(0);
      expect(run.match.winners?.includes(3)).toBe(false);
      expect(Math.max(...run.match.cumulativeScores)).toBeGreaterThanOrEqual(100);
    }
  });

  it('the Forecaster plays a legal hand', () => {
    const s = playOut(blackMaria, [forecasterBot, T, T, T], deal(4), standardRngPool(4));
    expect(s.phase.kind).toBe('scoring');
  });
});

describe('house rules on the wire', () => {
  it('the hand carries the match’s rules and both views project them', () => {
    const s = deal(2, rules({ [QUEEN_ONLY]: true }));
    expect(s.houseRules).toEqual({ [QUEEN_ONLY]: true, [PASS_LEFT]: false, [SHOOT_THE_MOON]: false });
    const view = projectHandFor(s, 1);
    expect(view.houseRules).toEqual(s.houseRules);
    expect(projectForSpectator(s).houseRules).toEqual(s.houseRules);
    expect(reconstructStateFromPlayerView(view).houseRules).toEqual(s.houseRules);
  });
});

describe('the Tactician', () => {
  const ctxFor = (state: HandState, seat: SeatIndex) => ({ state, def: blackMaria, seat, rng: mulberry32(1) });
  const handed = (hand: readonly Card[]): HandState => {
    const s = deal(1);
    return { ...s, hands: [hand, s.hands[1], s.hands[2], []] };
  };
  const fill = (cards: readonly Card[]): Card[] => {
    // Pad to seventeen with low clubs and diamonds.
    const pad = [3, 4, 5, 6, 7, 8, 9, 10].flatMap((r) => [c('clubs', r), c('diamonds', r)]);
    return [...cards, ...pad].slice(0, 17);
  };

  it('passes spade honours it cannot guard', () => {
    const pass = penaltyAvoidancePass(ctxFor(handed(fill([c('spades', 12), c('spades', 14), c('spades', 3)])), 0));
    expect(pass.map((x) => x.id)).toEqual(expect.arrayContaining(['spades-12', 'spades-14']));
    expect(pass).toHaveLength(3);
  });

  it('keeps a queen with four small spades under her', () => {
    const hand = fill([c('spades', 12), c('spades', 3), c('spades', 4), c('spades', 5), c('spades', 6)]);
    const pass = penaltyAvoidancePass(ctxFor(handed(hand), 0));
    expect(pass.some((x) => x.suit === 'spades')).toBe(false);
    expect(pass).toHaveLength(3);
  });

  it('throws the queen under a higher spade, and onto a trick it cannot follow', () => {
    const base = passAll(deal(1));
    const trick = (plays: readonly { seat: SeatIndex; card: Card }[], hand: readonly Card[]): HandState => ({
      ...base,
      hands: [hand, base.hands[1], base.hands[2], []],
      phase: { kind: 'playing', trick: { leadSuit: plays[0]!.card.suit, plays }, currentPlayer: 0, tricksPlayed: 0 },
    });
    const under = trick([{ seat: 1, card: c('spades', 13) }], [c('spades', 12), c('spades', 4), c('clubs', 5)]);
    expect(penaltyAvoidanceCard(ctxFor(under, 0), blackMaria.legalMoves(under, 0)).id).toBe('spades-12');
    const voided = trick([{ seat: 1, card: c('diamonds', 13) }], [c('spades', 12), c('spades', 14), c('hearts', 14), c('clubs', 5)]);
    expect(penaltyAvoidanceCard(ctxFor(voided, 0), blackMaria.legalMoves(voided, 0)).id).toBe('spades-12');
  });

  it('holding no spade honour, leads a low spade to smoke them out', () => {
    const base = passAll(deal(1));
    const hand = [c('spades', 3), c('spades', 9), c('clubs', 4), c('hearts', 2)];
    const s: HandState = {
      ...base,
      hands: [hand, base.hands[1], base.hands[2], []],
      phase: { kind: 'playing', trick: { leadSuit: null, plays: [] }, currentPlayer: 0, tricksPlayed: 0 },
    };
    expect(penaltyAvoidanceCard(ctxFor(s, 0), blackMaria.legalMoves(s, 0)).id).toBe('spades-3');
  });
});

describe('at a remote table', () => {
  it('a wire-fed seat and two bot fills pass, play and finish a match', async () => {
    const server = new InProcessServer({ def: blackMaria, rng: mulberry32(21), targetScore: 40 });
    expect(server.tableSize()).toBe(3);
    const human = new LocalClient({
      playerId: 'h1',
      bot: tacticianBot,
      send: (msg: ClientMessage) => server.handle(msg),
      rng: mulberry32(1),
      def: blackMaria,
    });
    server.connect('h1', (msg: ServerMessage) => human.receive(msg));
    human.join();
    const fill = fillSeatsWithBots(server, { def: blackMaria, count: 3, seed: 45 });
    expect(server.seatedCount()).toBe(3);
    const deadline = Date.now() + 20_000;
    while (!server.isOver() && Date.now() < deadline) await new Promise((r) => setTimeout(r, 5));
    expect(server.isOver()).toBe(true);
    expect(human.isDone()).toBe(true);
    fill.stop();
  });
});
