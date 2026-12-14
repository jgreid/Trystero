// Skat's goal line and seat figures: the game and what it asks for, and the
// running count of card points only where the table offers memory aids (the
// Beginner level). A table counts its points in its head, so at the other
// levels the line names the target and the plates show tricks.
import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, makeMatch } from '../../src/core/engine.js';
import type { Declaration, HandState, SeatIndex } from '../../src/core/types.js';
import { skat } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { goalLine, seatStat, type GoalInput } from '../../src/ui/data/goalLine.js';

/** Middlehand wins at 18 and plays Clubs from the hand; three tricks are played with first legal cards. */
function threeTricksIn(declaration: Declaration = { game: 'clubs', hand: true }, upTo = 3): HandState {
  let s = dealHand(skat, makeMatch(skat), mulberry32(1));
  const call = (k: { kind: 'pass' } | { kind: 'bid'; level: number; strain: 'notrump' }): void => {
    if (s.phase.kind !== 'auction') throw new Error('not in the auction');
    s = applyMove(skat, s, { kind: 'call', seat: s.phase.toCall, call: k });
  };
  call({ kind: 'bid', level: 18, strain: 'notrump' });
  call({ kind: 'pass' });
  call({ kind: 'pass' });
  if (s.phase.kind !== 'trumpSelection') throw new Error('not declaring');
  s = applyMove(skat, s, { kind: 'trumpCall', seat: s.phase.toAct, call: { kind: 'declare', declaration } });
  while (s.phase.kind === 'playing' && s.completedTricks.length < upTo) {
    const seat = s.phase.currentPlayer;
    s = applyMove(skat, s, { kind: 'play', seat, card: skat.legalMoves(s, seat)[0]! });
  }
  return s;
}

const input = (hand: HandState, viewerSeat: SeatIndex, aids: boolean): GoalInput => ({
  gameId: 'skat',
  def: skat,
  hand,
  viewerSeat,
  playerNames: ['You', 'Ada', 'Bo', ''],
  tricksWon: [0, 1, 2, 3].map((s) => hand.completedTricks.filter((t) => t.winner === s).length) as unknown as GoalInput['tricksWon'],
  aids,
});

describe('Skat: the goal line', () => {
  const hand = threeTricksIn();
  const declarer = hand.contract!.declarer;
  const defender = ([0, 1, 2] as SeatIndex[]).find((s) => s !== declarer)!;

  it('names the target without a count at Normal and Expert', () => {
    expect(goalLine(input(hand, declarer, false)).title).toBe('Clubs Hand · take 61 of the 120 card points');
    expect(goalLine(input(hand, defender, false)).title).toMatch(/take 60 card points between you to beat it$/);
    expect(goalLine(input(hand, declarer, false)).moment ?? null).toBeNull();
    expect(seatStat(input(hand, declarer, false), declarer)).toMatch(/^\d tricks?$/);
  });

  it('keeps the running count for the Beginner level', () => {
    expect(goalLine(input(hand, declarer, true)).title).toMatch(/^Clubs Hand · you have \d+ of the 61 you need$/);
    expect(goalLine(input(hand, defender, true)).title).toMatch(/your side has \d+ of the 60 that beat it$/);
    expect(seatStat(input(hand, declarer, true), declarer)).toMatch(/^\d+ pts?$/);
  });

  it('says which cards are trumps either way', () => {
    expect(goalLine(input(hand, defender, false)).details).toContain('Trumps: ♣ and the jacks');
  });

  it('names what was announced: 90 for schneider, every trick for schwarz and ouvert', () => {
    const ninety = threeTricksIn({ game: 'clubs', hand: true, schneider: true });
    expect(goalLine(input(ninety, declarer, false)).title).toBe('Clubs Hand, schneider announced · take 90 of the 120 card points');
    expect(goalLine(input(ninety, defender, false)).title).toMatch(/take 31 card points between you to beat it$/);
    const every = threeTricksIn({ game: 'grand', hand: true, schneider: true, schwarz: true, ouvert: true }, 0);
    expect(goalLine(input(every, declarer, true)).title).toMatch(/ · take every trick$/);
    expect(goalLine(input(every, defender, true)).title).toMatch(/ · take one trick to beat it$/);
  });
  it('asks the declarer for two cards while the skat is in hand, then for the game', () => {
    let s = dealHand(skat, makeMatch(skat), mulberry32(1));
    for (const call of [{ kind: 'bid', level: 18, strain: 'notrump' }, { kind: 'pass' }, { kind: 'pass' }] as const) {
      if (s.phase.kind !== 'auction') throw new Error('not in the auction');
      s = applyMove(skat, s, { kind: 'call', seat: s.phase.toCall, call });
    }
    if (s.phase.kind !== 'trumpSelection') throw new Error('not declaring');
    const seat = s.phase.toAct;
    expect(goalLine(input(s, seat, false)).title).toBe('You won the bidding at 18 · name your game');
    s = applyMove(skat, s, { kind: 'trumpCall', seat, call: { kind: 'takeKitty' } });
    expect(goalLine(input(s, seat, false)).title).toBe('You won the bidding at 18 · lay two cards away');
  });
});
