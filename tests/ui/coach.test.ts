// The guided hand's coach (4.0), data side: `advise` and `trickStory`
// (src/ui/data/coach.ts) and the lessons (src/ui/data/lessons.ts,
// lessonDeals.ts). Every game is played out with the coach in seat 0 on a
// few seeded deals, and what the coach says about each move is checked against
// the table: a sentence the coach speaks must be true of the position.

import { describe, expect, it } from 'vitest';
import { applyMove, dealHand, makeMatch } from '../../src/core/engine.js';
import { chooseMoveForPhase, legalizeBotMove } from '../../src/core/botMove.js';
import { rankingOf } from '../../src/core/types.js';
import type { GameDef, HandState, Move, SeatIndex } from '../../src/core/types.js';
import { tacticianBot } from '../../src/bots/index.js';
import { prepareBots } from '../../src/bots/types.js';
import { GAMES, type GameId } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { wouldWin } from '../../src/modules/trickWinner.js';
import { actorOf } from '../../src/sim/runner.js';
import { advise, coachSeed, decisionSeat, trickStory, type Advice } from '../../src/ui/data/coach.js';
import { LESSONS } from '../../src/ui/data/lessons.js';
import { LESSON_DEALS, withLesson } from '../../src/ui/data/lessonDeals.js';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../../src/ui/data/persistence.js';

const IDS = Object.keys(GAMES) as GameId[];

interface Said {
  readonly hand: HandState;
  readonly seat: SeatIndex;
  readonly move: Move;
  readonly advice: Advice;
}

/** Play one hand with the Tactician in every seat; collect what the coach says for seat 0's decisions. */
function coachedHand(def: GameDef, id: GameId, seed: number): { readonly said: readonly Said[]; readonly end: HandState } {
  const rngs = [0, 1, 2, 3].map((i) => mulberry32(seed + 1000 + i));
  let hand = dealHand(def, makeMatch(def), mulberry32(seed));
  const said: Said[] = [];
  for (let step = 0; step < 1500 && hand.phase.kind !== 'scoring'; step++) {
    const seat = actorOf(hand).seat;
    const mine = decisionSeat(def, hand, 0) === seat;
    const raw = chooseMoveForPhase(tacticianBot, { state: hand, def, seat, rng: mine ? mulberry32(coachSeed(seed, hand)) : rngs[seat]! });
    const move = raw === null ? null : legalizeBotMove(def, hand, seat, raw);
    if (move === null) throw new Error('no move');
    if (mine) said.push({ hand, seat, move, advice: advise(def, hand, seat, move, LESSONS[id].aim) });
    hand = applyMove(def, hand, move);
  }
  return { said, end: hand };
}

describe('lessons', () => {
  it.each(IDS)('%s has a lesson that speaks at every kind of decision the game has', (id) => {
    const lesson = LESSONS[id];
    expect(lesson.goal.length).toBeGreaterThan(20);
    expect(lesson.scoring.length).toBeGreaterThan(20);
    for (const kind of GAMES[id].phaseSequence) {
      if (kind === 'scoring') continue;
      expect(lesson.at[kind], `${id} says nothing at ${kind}`).toBeTruthy();
    }
    expect(LESSON_DEALS[id].deal).toBeGreaterThan(0);
  });

  it('a lesson sets the Beginner level and the hands it lasts, and survives a reload', () => {
    const s = withLesson(DEFAULT_SETTINGS, 'wizard');
    expect(s.density?.wizard).toBe('learn');
    expect(s.guide).toEqual({ game: 'wizard', left: 3 });
    expect(sanitizeSettings(JSON.parse(JSON.stringify(s))).guide).toEqual({ game: 'wizard', left: 3 });
    expect(sanitizeSettings({ ...s, guide: { game: 'no-such-game', left: 2 } }).guide).toBeUndefined();
    expect(sanitizeSettings({ ...s, guide: { game: 'wizard', left: 0 } }).guide).toBeUndefined();
  });
});

describe('the coach tells the truth about the table', () => {
  it.each(IDS)('%s: every sentence about a card holds in the position it is said in', async (id) => {
    const def = GAMES[id];
    await prepareBots([tacticianBot], def);
    const kinds = new Set<string>();
    for (const seed of [11, 22, 33, 44, 55, 66]) {
      const { said, end } = coachedHand(def, id, seed);
      expect(end.phase.kind).toBe('scoring');
      expect(said.length).toBeGreaterThan(0);
      for (const { hand, seat, move, advice } of said) {
        kinds.add(advice.kind);
        expect(advice.act).not.toBe('');
        // The advice is a move the engine accepts.
        expect(() => applyMove(def, hand, move)).not.toThrow();
        if (move.kind !== 'play' || hand.phase.kind !== 'playing') continue;
        const trick = hand.phase.trick;
        const ranking = rankingOf(def, hand);
        const trump = hand.trump.suit;
        const legal = def.legalMoves(hand, seat);
        const wins = trick.plays.length > 0 && wouldWin(move.card, trick, trump, ranking);
        const anyWins = trick.plays.length > 0 && legal.some((c) => wouldWin(c, trick, trump, ranking));
        const after = applyMove(def, hand, move);
        const closed = after.completedTricks.length > hand.completedTricks.length;
        switch (advice.kind) {
          case 'forced':
            expect(legal).toHaveLength(1);
            break;
          case 'win-last':
            // "It takes the trick": the trick closes on this card and the seat has it.
            expect(closed).toBe(true);
            expect(after.completedTricks.at(-1)!.winner).toBe(seat);
            break;
          case 'win':
          case 'ruff':
          case 'must-win':
            expect(wins).toBe(true);
            break;
          case 'cant-win':
          case 'discard':
          case 'shed-high':
            expect(anyWins).toBe(false);
            break;
          case 'under':
          case 'duck':
          case 'partner':
          case 'hold':
          case 'hold-trump':
            expect(wins).toBe(false);
            break;
          case 'lead-master':
          case 'lead-trump':
          case 'lead-low':
          case 'lead-quiet':
          case 'lead':
            expect(trick.plays).toHaveLength(0);
            break;
          default:
            break;
        }
        if (advice.kind === 'ruff') expect(ranking.effectiveSuit(move.card, trump)).toBe(trump);
        // A led card called unbeatable is not beaten by a higher card of its suit.
        if (advice.kind === 'lead-master' && closed) {
          const done = after.completedTricks.at(-1)!;
          const suit = ranking.effectiveSuit(move.card, trump);
          const higher = done.plays.some((p) => p.seat !== seat && ranking.effectiveSuit(p.card, trump) === suit && ranking.rankValue(p.card, trump) > ranking.rankValue(move.card, trump));
          expect(higher).toBe(false);
        }
      }
      // The story of each trick names its winner.
      const names = ['You', 'West', 'North', 'East'];
      for (const t of end.completedTricks) {
        const line = trickStory(def, end, t, 0, names, LESSONS[id].aim);
        expect(line.startsWith(t.winner === 0 ? 'You' : names[t.winner]!)).toBe(true);
      }
    }
    // Six hands meet more than one kind of situation (Romanian Whist opens on one-card hands: a bid and a forced card).
    expect(kinds.size).toBeGreaterThan(1);
  });

  it('the same deal and position always seeds the coach the same way, and different positions differently', () => {
    const def = GAMES.whist;
    const hand = dealHand(def, makeMatch(def), mulberry32(7));
    expect(coachSeed(7, hand)).toBe(coachSeed(7, hand));
    expect(coachSeed(8, hand)).not.toBe(coachSeed(7, hand));
    const first = def.legalMoves(hand, actorOf(hand).seat)[0]!;
    const next = applyMove(def, hand, { kind: 'play', seat: actorOf(hand).seat, card: first });
    expect(coachSeed(7, next)).not.toBe(coachSeed(7, hand));
  });
});
