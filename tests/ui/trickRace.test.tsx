// The hand as a race (the data deep dive, 2026-12-10): `trickRace` gives each
// side's running count after every trick, the number it needed where the hand
// set one, and the trick on which it got there; a penalty game races in
// points taken. It reads completed tricks, the contract and the bids only.

import { describe, expect, it } from 'vitest';
import { trickRace } from '../../src/ui/data/trickRace.js';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { GAMES } from '../../src/games/index.js';
import type { GameId } from '../../src/ui/data/gameCatalog.js';
import type { Card, CompletedTrick, HandState, SeatIndex } from '../../src/core/types.js';

const SEATS: readonly SeatIndex[] = [0, 1, 2, 3];
const card = (suit: Card['suit'], rank: number): Card => ({ suit, rank, id: `${suit}-${rank}` });
/** A trick `winner` took with `c`; the other three cards do not matter to the race unless given. */
const trick = (winner: SeatIndex, c: Card, others: readonly Card[] = []): CompletedTrick => ({
  plays: [{ seat: winner, card: c }, ...others.map((o, i) => ({ seat: ((winner + i + 1) % 4) as SeatIndex, card: o }))],
  leadSuit: c.suit,
  trumpSuit: null,
  winner,
});
function hand(gameId: GameId, tricks: readonly CompletedTrick[], patch: Partial<HandState> = {}): HandState {
  const def = GAMES[gameId];
  return { ...dealHand(def, makeMatch(def), mulberry32(7)), completedTricks: tricks, ...patch } as HandState;
}

describe('trickRace', () => {
  it('is null before a trick is taken', () => {
    expect(trickRace(GAMES.spades, hand('spades', []), 0, SEATS)).toBeNull();
  });

  it('counts by side, with the sum of a side\'s bids as its need and the trick that reached it', () => {
    const winners: SeatIndex[] = [0, 1, 2, 2, 3, 0, 0, 1, 1, 1, 3, 3, 2];
    const h = hand('spades', winners.map((w, i) => trick(w, card('clubs', i + 2))), { bids: [2, 3, 3, 4] });
    const race = trickRace(GAMES.spades, h, 0, SEATS)!;
    expect(race.unit).toBe('tricks');
    expect(race.lines).toHaveLength(2);
    const mine = race.lines.find((l) => l.mine)!;
    const theirs = race.lines.find((l) => !l.mine)!;
    expect(mine.counts[12]).toBe(6);
    expect(theirs.counts[12]).toBe(7);
    expect(mine.need).toBe(5);
    expect(theirs.need).toBe(7);
    expect(mine.reachedAt).toBe(7);
    expect(theirs.reachedAt).toBe(12);
    expect(race.tricks[0]).toEqual({ winner: 0, mine: true, card: '2♣' });
  });

  it('a Bridge contract: the declarers need 6 + level, the defenders what sets it', () => {
    const winners: SeatIndex[] = [1, 1, 0, 0, 0, 2, 1, 3, 0, 1, 3, 1, 3];
    const h = hand('bridge', winners.map((w, i) => trick(w, card('hearts', i + 2))), {
      contract: { level: 2, strain: 'spades', declarer: 1, dummy: 3, doubling: 'undoubled' },
    } as unknown as Partial<HandState>);
    const race = trickRace(GAMES.bridge, h, 0, SEATS)!;
    expect(race.lines.find((l) => l.mine)!.need).toBe(6);
    expect(race.lines.find((l) => !l.mine)!.need).toBe(8);
    // The defenders took their sixth trick on the last one they won.
    expect(race.lines.find((l) => l.mine)!.reachedAt).toBeNull();
    expect(race.lines.find((l) => !l.mine)!.reachedAt).toBe(13);
  });

  it('Hearts races in points taken, a line a player, and nobody has a need', () => {
    const h = hand('hearts', [
      trick(0, card('clubs', 14), [card('clubs', 2), card('clubs', 3), card('clubs', 4)]),
      trick(1, card('spades', 14), [card('spades', 12), card('hearts', 5), card('spades', 2)]),
      trick(1, card('hearts', 14), [card('hearts', 2), card('hearts', 3), card('diamonds', 4)]),
    ]);
    const race = trickRace(GAMES.hearts, h, 0, SEATS)!;
    expect(race.unit).toBe('points');
    expect(race.lines).toHaveLength(4);
    expect(race.lines[1]!.counts).toEqual([0, 14, 17]);
    expect(race.lines.every((l) => l.need === null)).toBe(true);
    expect(race.max).toBe(17);
  });

  it('draws no need where the contract does not count this hand\'s tricks (Pinochle bids points)', () => {
    const h = hand('pinochle', [trick(0, card('clubs', 14)), trick(1, card('clubs', 10))], {
      contract: { level: 25, strain: 'spades', declarer: 0, dummy: 2, doubling: 'undoubled' },
    } as unknown as Partial<HandState>);
    const race = trickRace(GAMES.pinochle, h, 0, SEATS)!;
    expect(race.lines.every((l) => l.need === null)).toBe(true);
  });
});
