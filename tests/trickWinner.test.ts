// Trick resolution: wizard precedence, a jester lead, the effective lead suit.
import { describe, expect, it } from 'vitest';
import {
  determineWinner,
  effectiveLeadSuit,
  nextLeadSuit,
} from '../src/modules/trickWinner.js';
import type { Card, Play, SeatIndex } from '../src/core/types.js';

const c = (suit: string, rank: number, idSuffix = '') =>
  ({ suit, rank, id: `${suit}-${rank}${idSuffix}` } as Card);

const p = (seat: number, card: Card): Play => ({ seat: seat as SeatIndex, card });

describe('determineWinner', () => {
  it('highest card of led suit wins when no trump played', () => {
    const plays = [
      p(0, c('hearts', 5)),
      p(1, c('hearts', 12)),
      p(2, c('hearts', 8)),
      p(3, c('clubs', 14)),
    ];
    expect(determineWinner(plays, 'hearts', 'spades')).toBe(1);
  });

  it('highest trump beats highest lead', () => {
    const plays = [
      p(0, c('hearts', 14)),
      p(1, c('spades', 2)),
      p(2, c('hearts', 13)),
      p(3, c('hearts', 12)),
    ];
    expect(determineWinner(plays, 'hearts', 'spades')).toBe(1);
  });

  it('first wizard wins outright', () => {
    const plays = [
      p(0, c('hearts', 14)),
      p(1, c('wizard', 15, '-1')),
      p(2, c('spades', 14)),
      p(3, c('wizard', 15, '-2')),
    ];
    expect(determineWinner(plays, 'hearts', 'spades')).toBe(1);
  });

  it('jester-led trick: effective lead = first non-special suit', () => {
    const plays = [
      p(0, c('jester', 0, '-1')),
      p(1, c('hearts', 7)),
      p(2, c('hearts', 12)),
      p(3, c('clubs', 14)),
    ];
    expect(determineWinner(plays, 'jester', null)).toBe(2);
  });

  it('all-jesters trick: leader wins', () => {
    const plays = [
      p(0, c('jester', 0, '-1')),
      p(1, c('jester', 0, '-2')),
      p(2, c('jester', 0, '-3')),
      p(3, c('jester', 0, '-4')),
    ];
    expect(determineWinner(plays, 'jester', 'hearts')).toBe(0);
  });

  it('wizard played beats trump', () => {
    const plays = [
      p(0, c('hearts', 5)),
      p(1, c('spades', 14)),
      p(2, c('wizard', 15, '-1')),
      p(3, c('spades', 13)),
    ];
    expect(determineWinner(plays, 'hearts', 'spades')).toBe(2);
  });

  it('jester is just a loser when not led', () => {
    const plays = [
      p(0, c('hearts', 5)),
      p(1, c('jester', 0, '-1')),
      p(2, c('hearts', 12)),
      p(3, c('hearts', 8)),
    ];
    expect(determineWinner(plays, 'hearts', 'spades')).toBe(2);
  });
});

describe('effectiveLeadSuit', () => {
  it('returns raw lead when standard', () => {
    expect(effectiveLeadSuit([], 'hearts')).toBe('hearts');
  });
  it('a led wizard imposes no effective lead (nobody must follow)', () => {
    const plays = [
      p(0, c('wizard', 15, '-1')),
      p(1, c('clubs', 7)),
    ];
    expect(effectiveLeadSuit(plays, 'wizard')).toBe(null);
  });
  it('resolves jester-led to first non-special suit', () => {
    const plays = [
      p(0, c('jester', 0, '-1')),
      p(1, c('clubs', 7)),
    ];
    expect(effectiveLeadSuit(plays, 'jester')).toBe('clubs');
  });
  it('returns null when all plays are specials', () => {
    const plays = [p(0, c('jester', 0, '-1')), p(1, c('jester', 0, '-2'))];
    expect(effectiveLeadSuit(plays, 'jester')).toBe(null);
  });
});

describe('nextLeadSuit', () => {
  it('keeps a fixed lead', () => {
    expect(nextLeadSuit('hearts', c('clubs', 7))).toBe('hearts');
  });
  it('a led wizard never fixes — the lead stays wizard for the whole trick', () => {
    expect(nextLeadSuit('wizard', c('clubs', 7))).toBe('wizard');
  });
  it('fixes a jester lead on the first non-special', () => {
    expect(nextLeadSuit('jester', c('clubs', 7))).toBe('clubs');
  });
  it('keeps a special lead when another special is played', () => {
    expect(nextLeadSuit('jester', c('jester', 0))).toBe('jester');
  });
  it('null lead + first card is special → lead becomes special', () => {
    expect(nextLeadSuit(null, c('wizard', 15))).toBe('wizard');
  });
});
