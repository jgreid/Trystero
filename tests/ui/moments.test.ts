// 3.1 redesign "moments": the goal bar's Made it / Set! chip (goalLine `moment`), the
// race to the target near the end of a match (`raceLine`), and the hand
// summary's one-sentence story of the turning point (data/handStory.ts).

import { describe, expect, it } from 'vitest';
import { goalLine, raceLine, type GoalInput } from '../../src/ui/data/goalLine.js';
import { handStory } from '../../src/ui/data/handStory.js';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { GAMES } from '../../src/games/index.js';
import type { GameId } from '../../src/ui/data/gameCatalog.js';
import type { Card, CompletedTrick, HandState, SeatIndex } from '../../src/core/types.js';

const NAMES = ['You', 'West', 'North', 'East'] as const;
const c = (suit: Card['suit'], rank: number): Card => ({ suit, rank, id: `${suit}-${rank}` }) as Card;

function input(gameId: GameId, patch: Partial<HandState> = {}, tricks: [number, number, number, number] = [0, 0, 0, 0]): GoalInput {
  const def = GAMES[gameId];
  const hand = { ...dealHand(def, makeMatch(def), mulberry32(7)), ...patch } as HandState;
  return { gameId, def, hand, viewerSeat: 0, playerNames: NAMES, tricksWon: tricks };
}

/** A trick won by `winner` with `card`; the other plays are filler. */
const trick = (winner: SeatIndex, card: Card): CompletedTrick => ({
  winner,
  leadSuit: card.suit,
  trumpSuit: null,
  plays: ([0, 1, 2, 3] as SeatIndex[]).map((s) => ({ seat: s, card: s === winner ? card : c('clubs', 2 + s) })),
});

const tricksFor = (winners: readonly SeatIndex[]): CompletedTrick[] => winners.map((w, i) => trick(w, c('spades', 14 - (i % 13))));

describe('goal bar moments', () => {
  const contract = { level: 2, strain: 'hearts', doubling: 'none', declarer: 0, dummy: 2 } as const;

  it('Bridge: "Made it" the moment declarer reaches the target, "Set" for defenders', () => {
    const made = input('bridge', { contract, completedTricks: tricksFor([0, 0, 2, 0, 0, 2, 0, 0]) }, [6, 0, 2, 0]);
    expect(goalLine(made).moment).toEqual({ text: 'Made it', good: true });
    const short = input('bridge', { contract, completedTricks: tricksFor([0, 0, 2]) }, [2, 0, 1, 0]);
    expect(goalLine(short).moment).toBeNull();
    const set = input('bridge', { contract, completedTricks: tricksFor([1, 1, 3, 1, 3, 1]) }, [0, 4, 0, 2]);
    expect(goalLine(set).moment).toEqual({ text: 'Set', good: false });
  });

  it('Five Hundred: the bid is the tricks themselves, of ten', () => {
    // 6♠ needs 6 of 10, so the defenders set it with 5 (not Bridge's 12 and 2).
    const six = { level: 6, strain: 'spades', doubling: 'none', declarer: 0, dummy: 2, noDummy: true } as const;
    const decl = goalLine(input('fiveHundred', { contract: six }, [3, 0, 2, 0]));
    expect(decl.title).toBe('6♠ by you · need 6');
    expect(decl.progress).toEqual({ have: 5, need: 6 });
    const def = { ...six, declarer: 1, dummy: 3 } as const;
    const two = input('fiveHundred', { contract: def, completedTricks: tricksFor([0, 2]) }, [1, 0, 1, 0]);
    expect(goalLine(two).title).toBe('6♠ by West · set it with 5');
    expect(goalLine(two).moment).toBeNull();
    const five = input('fiveHundred', { contract: def, completedTricks: tricksFor([0, 2, 0, 1, 2, 0]) }, [3, 1, 2, 0]);
    expect(goalLine(five).moment).toEqual({ text: 'Set it!', good: true });
  });

  it('exact-bid games: "Exactly" on the bid, "Over" past it', () => {
    expect(goalLine(input('ohHell', { bids: [2, 1, 0, 1] }, [2, 0, 0, 0])).moment).toEqual({ text: 'Exactly', good: true });
    expect(goalLine(input('ohHell', { bids: [1, 1, 0, 1] }, [2, 0, 0, 0])).moment).toEqual({ text: 'Over', good: false });
  });
});

describe('raceLine', () => {
  it('shows once the leader is three quarters of the way, not before', () => {
    const early = { ...input('cutthroatWhist'), match: { scores: [10, 5, 3, 2], target: 30 } };
    expect(raceLine(early)).toBeNull();
    const late = { ...input('cutthroatWhist'), match: { scores: [18, 25, 3, 2], target: 30 } };
    expect(raceLine(late)).toBe('You need 12 to win · West needs 5');
    expect(goalLine(late).details).toContain('You need 12 to win · West needs 5');
  });

  it('low score wins: says where it ends; partnerships race as sides; boards count down', () => {
    expect(raceLine({ ...input('hearts'), match: { scores: [40, 80, 20, 10], target: 100 } })).toBe('Ends at 100 · West has 80');
    expect(raceLine({ ...input('spades'), match: { scores: [400, 450, 400, 450], target: 500 } })).toBe("Your side needs 100 to win · West's side needs 50");
    const teams = input('bridgeImps', { handNumber: 15 });
    expect(raceLine({ ...teams, match: { scores: [0, 0, 0, 0], target: 16 } })).toBe('2 boards left');
    expect(raceLine({ ...input('knockoutWhist'), match: { scores: [0, 0, 0, 0], target: 0 } })).toBeNull();
  });
});

describe('handStory', () => {
  const story = (gameId: GameId, patch: Partial<HandState>) => {
    const g = input(gameId, patch);
    return handStory({ gameId, def: g.def, hand: g.hand, viewerSeat: 0, playerNames: NAMES });
  };

  it('Bridge: names the card and trick that made or set the contract', () => {
    const contract = { level: 2, strain: 'hearts', doubling: 'none', declarer: 0, dummy: 2 } as const;
    // Declarer's side reaches 8 on trick 11, exactly.
    const made = story('bridge', { contract, completedTricks: tricksFor([0, 1, 0, 2, 0, 3, 2, 0, 2, 1, 0, 3, 1]) });
    expect(made).toBe('Your 4♠ on trick 11 made 2♥.');
    // Reaches 8 on trick 8 (North's 7♠), then takes one more.
    const over = story('bridge', { contract, completedTricks: tricksFor([0, 0, 2, 0, 0, 2, 0, 2, 1, 2, 1, 3, 1]) });
    expect(over).toBe("North's 7♠ on trick 8 made 2♥, with 1 overtrick.");
    const set = story('bridge', { contract, completedTricks: tricksFor([1, 1, 3, 1, 3, 1, 0, 0, 0, 0, 0, 0, 0]) });
    // Defenders reach six on trick 6; declarer ends with 7 of 8 (down one, unsaid).
    expect(set).toBe("West's 9♠ on trick 6 set 2♥.");
  });

  it('Five Hundred: made and set counted on the bid itself, of ten tricks', () => {
    const contract = { level: 7, strain: 'hearts', doubling: 'none', declarer: 0, dummy: 2, noDummy: true } as const;
    // Declarers reach 7 on trick 9 and take the tenth too.
    const made = story('fiveHundred', { contract, completedTricks: tricksFor([0, 1, 0, 2, 0, 2, 0, 3, 2, 0]) });
    expect(made).toBe("North's 6♠ on trick 9 made 7♥, with 1 overtrick.");
    // Defenders take their fourth on trick 6: 7♥ can no longer make.
    const set = story('fiveHundred', { contract, completedTricks: tricksFor([1, 0, 3, 1, 0, 3, 0, 0, 2, 0]) });
    expect(set).toBe("East's 9♠ on trick 6 set 7♥."); // down one, unsaid
  });

  it('Hearts: the moon, or who took the queen and who dropped it', () => {
    const q: CompletedTrick = {
      winner: 1,
      leadSuit: 'spades',
      trumpSuit: null,
      plays: [
        { seat: 0, card: c('spades', 12) },
        { seat: 1, card: c('spades', 13) },
        { seat: 2, card: c('spades', 3) },
        { seat: 3, card: c('spades', 4) },
      ],
    };
    expect(story('hearts', { completedTricks: [trick(2, c('clubs', 14)), q] })).toBe('West took the Q♠ on trick 2, dropped by you.');
  });

  it('exact bids and plain trick-takers', () => {
    expect(story('ohHell', { bids: [2, 0, 1, 1], completedTricks: tricksFor([0, 1, 0, 2]) })).toBe('You made your bid of 2 exactly.');
    expect(story('ohHell', { bids: [1, 0, 1, 1], completedTricks: tricksFor([0, 1, 0, 2]) })).toBe('Your Q♠ on trick 3 put you over your bid of 1.');
    expect(story('cutthroatWhist', { completedTricks: tricksFor([1, 1, 0, 1, 2]) })).toBe('West took the most tricks, 3.');
    expect(story('cutthroatWhist', { completedTricks: [] })).toBeNull();
  });

  it('Whist: the card that took a side past six, and the points', () => {
    // You (0) and North (2) take 9 of 13; your seventh is trick 9.
    const won = tricksFor([0, 1, 2, 0, 3, 2, 0, 2, 0, 1, 2, 0, 3]);
    expect(story('whist', { completedTricks: won })).toBe('Your 6♠ on trick 9 took your side past six: 3 points.');
    expect(story('whist', { completedTricks: tricksFor([1, 3, 1, 3, 1, 3, 1, 3, 0, 2, 0, 2, 0]) })).toBe('Their side took 8 tricks: 2 points to them.');
    const line = goalLine(input('whist', {}, [3, 2, 4, 1]));
    expect(line.title).toBe('Your side has 7 tricks · 1 over six');
    expect(line.progress).toEqual({ have: 7, need: 7 });
    expect(line.moment).toEqual({ text: 'Scoring', good: true });
    expect(goalLine(input('whist', {}, [1, 0, 1, 0])).title).toBe('Your side has 2 tricks · need 7 to score');
  });
});
