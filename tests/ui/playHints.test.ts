// playHints (3.1 redesign densities): dimReason says why some of the viewer's cards
// are dimmed (must follow, a suit not broken yet, no points on the first
// trick), read from the GameDef's own legalMoves, never a game id; and
// winningSeat names whose card is winning the trick in progress.

import { describe, expect, it } from 'vitest';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { hearts, spades, whist } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { dimReason, winningSeat } from '../../src/ui/data/playHints.js';
import type { Card, CompletedTrick, GameDef, HandState, Play, SeatIndex, StandardSuit } from '../../src/core/types.js';

const c = (s: StandardSuit, r: number): Card => ({ suit: s, rank: r, id: `${s}-${r}` });

function at(def: GameDef, me: readonly Card[], plays: readonly Play[], extra: Partial<HandState> = {}): HandState {
  const dealt = dealHand(def, makeMatch(def), mulberry32(3));
  const hands = [me, dealt.hands[1], dealt.hands[2], dealt.hands[3]] as unknown as HandState['hands'];
  return {
    ...dealt,
    hands,
    phase: {
      kind: 'playing',
      currentPlayer: 0,
      trick: { leadSuit: plays[0]?.card.suit ?? null, plays },
      tricksPlayed: (extra.completedTricks ?? []).length,
    },
    ...extra,
  } as HandState;
}

const oneTrick = [{ winner: 1, plays: [] }] as unknown as readonly CompletedTrick[];

describe('dimReason', () => {
  it('must follow the suit led', () => {
    const h = at(whist, [c('hearts', 5), c('spades', 9), c('clubs', 2)], [{ seat: 3 as SeatIndex, card: c('hearts', 10) }]);
    expect(dimReason(whist, h, 0)).toBe('Must follow ♥');
  });

  it('null when every card is playable, or it is not the viewer to play', () => {
    const void_ = at(whist, [c('spades', 9), c('clubs', 2)], [{ seat: 3 as SeatIndex, card: c('hearts', 10) }]);
    expect(dimReason(whist, void_, 0)).toBeNull();
    const notMe = at(whist, [c('hearts', 5), c('spades', 9)], [{ seat: 3 as SeatIndex, card: c('hearts', 10) }]);
    expect(dimReason(whist, { ...notMe, phase: { ...notMe.phase, currentPlayer: 1 } } as HandState, 0)).toBeNull();
  });

  it('Hearts: no points on the first trick, and hearts not broken on a lead', () => {
    const first = at(hearts, [c('hearts', 5), c('spades', 12), c('diamonds', 3)], [{ seat: 3 as SeatIndex, card: c('clubs', 2) }]);
    expect(dimReason(hearts, first, 0)).toBe('No points on the first trick');
    const lead = at(hearts, [c('hearts', 5), c('diamonds', 3)], [], { completedTricks: oneTrick, breakStatus: { heartsBroken: false } });
    expect(dimReason(hearts, lead, 0)).toBe("Hearts aren't broken yet");
  });

  it('Spades: trump not broken on a lead', () => {
    const lead = at(spades, [c('spades', 5), c('diamonds', 3)], [], { completedTricks: oneTrick, breakStatus: { spadesBroken: false } } as Partial<HandState>);
    expect(dimReason(spades, lead, 0)).toBe("Trump (♠) isn't broken yet");
  });
});

describe('winningSeat', () => {
  it('the highest card of the suit led, or the highest trump', () => {
    const h = at(whist, [c('hearts', 5)], [
      { seat: 1 as SeatIndex, card: c('hearts', 10) },
      { seat: 2 as SeatIndex, card: c('hearts', 13) },
      { seat: 3 as SeatIndex, card: c('clubs', 14) },
    ]);
    const noTrump = { ...h, trump: { ...h.trump, suit: null } } as HandState;
    expect(winningSeat(whist, noTrump)).toBe(2);
    const clubsTrump = { ...h, trump: { ...h.trump, suit: 'clubs' } } as HandState;
    expect(winningSeat(whist, clubsTrump)).toBe(3);
  });

  it('null before the first card', () => {
    expect(winningSeat(whist, at(whist, [c('hearts', 5)], []))).toBeNull();
  });
});
