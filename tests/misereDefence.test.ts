// Defending a Five Hundred misère. Covers the face-up solver
// (bots/misereSolver.ts: the trap on the lead, stripping the declarer's low
// card first, a defender made to play the joker, the suit a led joker names),
// the defender's choice built on it (bots/misereDefence.ts: against an open
// misère it leads under the hand on the table where the rule of thumb leads
// its lowest card), and that over a fixed run of deals the bots' defence
// beats more misères than the rule alone and never plays an illegal card.
// And the declarer's side of it (`misereDeclarerCard`): it speaks only to a
// declarer who has taken no trick, and over a fixed run of deals brings home
// more misères than the rule of thumb against the same defence.

import { describe, expect, it } from 'vitest';
import type { Card, HandState, SeatIndex } from '../src/core/types.js';
import { setSeat } from '../src/core/types.js';
import { applyMove, dealHand, makeMatch } from '../src/core/engine.js';
import { chooseMoveForPhase, legalizeBotMove } from '../src/core/botMove.js';
import { mulberry32 } from '../src/modules/prng.js';
import { MISERE_CALL, OPEN_MISERE_CALL } from '../src/modules/fiveHundred.js';
import { fiveHundred } from '../src/games/index.js';
import { tacticianBot } from '../src/bots/index.js';
import { tacticianPlayoutCard } from '../src/bots/tactician.js';
import { misereBeatable, misereBeatableAfter, type MiserePosition } from '../src/bots/misereSolver.js';
import { misereBeatableFrom, misereDeclarerCard, misereDefenceCard, miserePosition } from '../src/bots/misereDefence.js';
import { misereDangerCount } from '../src/bots/fiveHundredBidder.js';
import { budget, card } from './fixtures.js';

/** Ranks as a bitmask. */
const m = (...ranks: number[]): number => ranks.reduce((a, r) => a | (1 << r), 0);
const S = 0;
const H = 1;
/** A position from each player's [spades, hearts] ranks; the declarer first. */
const pos = (hands: readonly (readonly [number[], number[]])[], extra: Partial<MiserePosition> = {}): MiserePosition => ({
  hands: hands.map(([s, h]) => [m(...s), m(...h), 0, 0]),
  joker: -1,
  ledSuits: 0,
  leader: 1,
  trick: [],
  ...extra,
});

describe('misère solver', () => {
  it('a lead under the declarer’s only card of the suit takes the trick for them', () => {
    expect(misereBeatable(pos([[[9], []], [[6], []], [[5], []]]))).toBe(true);
    // The declarer holds the lowest card: nothing can be done.
    expect(misereBeatable(pos([[[5], []], [[6], []], [[7], []]]))).toBe(false);
  });

  it('the declarer sheds a high card under a higher one, so the trick must be the right one', () => {
    // Declarer ♠5 ♠9. Whatever is led, the 9 goes under the 10 or the 5 stays under everything.
    expect(misereBeatable(pos([[[5, 9], []], [[6, 7], []], [[8, 10], []]]))).toBe(false);
  });

  it('leads the suit that lets the other defender throw the card in the way', () => {
    // Declarer ♠9 ♥5; the leader ♠6 ♥K; the other defender ♠10 and a diamond.
    // The ♠6 at once makes the ♠10 win. The ♥K first lets the ♠10 be thrown
    // on it; then the ♠6 is under the nine and nothing is over it.
    const p: MiserePosition = {
      hands: [[m(9), m(5), 0, 0], [m(6), m(13), 0, 0], [m(10), 0, m(5), 0]],
      joker: -1,
      ledSuits: 0,
      leader: 1,
      trick: [],
    };
    expect(misereBeatable(p)).toBe(true);
    expect(misereBeatableAfter(p, { suit: H, rank: 13 })).toBe(true);
    expect(misereBeatableAfter(p, { suit: S, rank: 6 })).toBe(false);
  });

  it('a defender with none of the suit must play the joker, which saves the declarer', () => {
    const hands: readonly (readonly [number[], number[]])[] = [[[9], []], [[6], []], [[], []]];
    // The other defender holds only the joker: it takes the trick.
    expect(misereBeatable(pos(hands, { joker: 2 }))).toBe(false);
    // Holding a heart instead, it throws that and the nine wins.
    expect(misereBeatable(pos([[[9], []], [[6], []], [[], [12]]]))).toBe(true);
  });

  it('a led joker names only a suit not led before', () => {
    // Defender 1 has the joker and a low spade under the declarer's; the
    // joker goes first naming hearts (spades have been led), then the spade.
    const p = pos([[[9], [5]], [[6], []], [[5], [6]]], { joker: 1, ledSuits: 1 << S });
    expect(misereBeatable(p)).toBe(true);
    expect(misereBeatableAfter(p, { suit: -1, rank: 0, named: H })).toBe(true);
  });

  it('gives up (null) rather than answer when the budget runs out', () => {
    let s = dealHand(fiveHundred, makeMatch(fiveHundred), mulberry32(40_003));
    s = toPlay(s, false).state;
    expect(misereBeatable(miserePosition(s)!, 1)).toBeNull();
    expect(typeof misereBeatableFrom(s)).toBe('boolean');
  });
});

/** The second caller plays a misère over a forced 7♠; bots discard. Stops at the first card. */
function toPlay(s: HandState, open: boolean): { state: HandState; declarer: SeatIndex } {
  if (s.phase.kind !== 'auction') throw new Error('expected an auction');
  const first = s.phase.toCall;
  s = applyMove(fiveHundred, s, { kind: 'call', seat: first, call: { kind: 'bid', level: 7, strain: 'spades' } });
  if (s.phase.kind !== 'auction') throw new Error('expected an auction');
  const declarer = s.phase.toCall;
  s = applyMove(fiveHundred, s, { kind: 'call', seat: declarer, call: open ? OPEN_MISERE_CALL : MISERE_CALL });
  while (s.phase.kind === 'auction') s = applyMove(fiveHundred, s, { kind: 'call', seat: s.phase.toCall, call: { kind: 'pass' } });
  const rng = mulberry32(1);
  while (s.phase.kind === 'trumpSelection') {
    s = applyMove(fiveHundred, s, chooseMoveForPhase(tacticianBot, { state: s, def: fiveHundred, seat: s.phase.toAct, rng })!);
  }
  return { state: s, declarer };
}

/**
 * Play a misère out; the defenders by the bot (solved) or by the rule alone,
 * the declarer by the bot unless `ruleDeclarer`. True when the declarer took a trick.
 */
function beaten(seed: number, open: boolean, solved: boolean, ruleDeclarer = false): boolean {
  const start = toPlay(dealHand(fiveHundred, makeMatch(fiveHundred), mulberry32(seed)), open);
  let s = start.state;
  const rng = mulberry32(seed + 7);
  while (s.phase.kind === 'playing') {
    const seat = s.phase.currentPlayer;
    const ctx = { state: s, def: fiveHundred, seat, rng };
    const move =
      (seat === start.declarer ? !ruleDeclarer : solved)
        ? legalizeBotMove(fiveHundred, s, seat, chooseMoveForPhase(tacticianBot, ctx)!, (bad) => {
            throw new Error(`illegal move: ${JSON.stringify(bad)}`);
          })!
        : { kind: 'play' as const, seat, card: tacticianPlayoutCard(ctx) };
    s = applyMove(fiveHundred, s, move);
  }
  return s.completedTricks.some((t) => t.winner === start.declarer);
}

describe('misère defence', () => {
  it('against an open misère, leads under the hand on the table', () => {
    // After the first trick of a real open misère, set the hands: the declarer
    // (face up) holds ♠9 ♠10 ♥5; the leader ♠8 ♥6 ♥7. The rule leads its
    // lowest card, the ♥6, and the declarer ducks; the ♠8 is under both spades.
    let { state: s, declarer } = toPlay(dealHand(fiveHundred, makeMatch(fiveHundred), mulberry32(40_001)), true);
    const rng = mulberry32(3);
    while (s.phase.kind === 'playing' && s.completedTricks.length === 0) {
      const seat = s.phase.currentPlayer;
      s = applyMove(fiveHundred, s, { kind: 'play', seat, card: tacticianPlayoutCard({ state: s, def: fiveHundred, seat, rng }) });
    }
    if (s.phase.kind !== 'playing') throw new Error('expected play');
    expect(s.exposedSeat).toBe(declarer);
    expect(s.completedTricks[0]!.winner).not.toBe(declarer);
    const leader = s.phase.currentPlayer;
    const other = ([0, 1, 2, 3] as SeatIndex[]).find((x) => x !== declarer && x !== leader && s.seatsInPlay?.[x] !== false)!;
    const mine: Card[] = [card('spades', 8), card('hearts', 6), card('hearts', 7)];
    const theirs: Card[] = [card('spades', 9), card('spades', 10), card('hearts', 5)];
    const played = new Set(s.completedTricks.flatMap((t) => t.plays.map((p) => p.card.id)));
    for (const c of [...mine, ...theirs]) expect(played.has(c.id)).toBe(false);
    const rest = s.hands[other].filter((c) => ![...mine, ...theirs].some((x) => x.id === c.id)).slice(0, 3);
    let hands = setSeat(s.hands, declarer, theirs);
    hands = setSeat(hands, leader, mine);
    hands = setSeat(hands, other, rest);
    const staged: HandState = { ...s, hands };
    expect(tacticianPlayoutCard({ state: staged, def: fiveHundred, seat: leader, rng: mulberry32(1) }).id).toBe(card('hearts', 6).id);
    const chosen = misereDefenceCard(fiveHundred, staged, leader, mulberry32(1), card('hearts', 6));
    expect(chosen?.id).toBe(card('spades', 8).id);
    // And the bot itself plays it.
    expect(tacticianBot.chooseCard({ state: staged, def: fiveHundred, seat: leader, rng: mulberry32(1) }).id).toBe(card('spades', 8).id);
  });

  it('has nothing to say to the declarer, or once the misère is beaten', () => {
    const { state: s, declarer } = toPlay(dealHand(fiveHundred, makeMatch(fiveHundred), mulberry32(40_001)), false);
    expect(misereDefenceCard(fiveHundred, s, declarer, mulberry32(1), null)).toBeNull();
  });

  it('beats more misères than the rule of thumb over the same deals, open and closed', () => {
    const seeds = Array.from({ length: 24 }, (_, i) => 40_100 + i);
    for (const open of [true, false]) {
      const rule = seeds.filter((seed) => beaten(seed, open, false)).length;
      const solved = seeds.filter((seed) => beaten(seed, open, true)).length;
      expect(solved).toBeGreaterThanOrEqual(rule);
      if (open) expect(solved).toBeGreaterThan(rule);
    }
  }, budget(240_000)); // ~30 s locally, ~60 s and more under coverage
});

describe('misère declarer', () => {
  it('speaks to the declarer alone, and plays a legal card', () => {
    const { state: s, declarer } = toPlay(dealHand(fiveHundred, makeMatch(fiveHundred), mulberry32(40_001)), false);
    if (s.phase.kind !== 'playing') throw new Error('expected play');
    expect(s.phase.currentPlayer).toBe(declarer);
    const defender = ([0, 1, 2, 3] as SeatIndex[]).find((x) => x !== declarer && s.seatsInPlay?.[x] !== false)!;
    expect(misereDeclarerCard(fiveHundred, s, defender, mulberry32(1), null)).toBeNull();
    const chosen = misereDeclarerCard(fiveHundred, s, declarer, mulberry32(1), null);
    if (chosen) expect(fiveHundred.legalMoves(s, declarer).some((c) => c.id === chosen.id)).toBe(true);
  });

  it('brings home more misères than the rule of thumb on hands worth bidding, over the same deals and the same defence', () => {
    // Hands with at most three dangerous cards before the kitty: on worse
    // ones the misère is lost whatever the declarer plays (bench/five-hundred-misere.ts).
    // The solver's edge over the rule is a few hands in a hundred, so the
    // sample is ninety deals: thirty could not tell the two apart once the
    // declarer's samples stopped dealing its own discards to the defenders.
    const seeds: number[] = [];
    for (let seed = 40_100; seeds.length < 90; seed++) {
      const s = dealHand(fiveHundred, makeMatch(fiveHundred), mulberry32(seed));
      if (s.phase.kind !== 'auction') throw new Error('expected an auction');
      const second = ((s.phase.toCall + 1) % 4) as SeatIndex;
      if (misereDangerCount(s.hands[second]) <= 3) seeds.push(seed);
    }
    const rule = seeds.filter((seed) => !beaten(seed, false, true, true)).length;
    const solved = seeds.filter((seed) => !beaten(seed, false, true)).length;
    expect(solved).toBeGreaterThan(rule);
  }, budget(600_000));
});
