import { describe, expect, it } from 'vitest';
import type { SeatIndex } from '../src/core/types.js';
import { hearts, wizard, sloppySeconds } from '../src/games/index.js';
import { card, playingState } from './fixtures.js';

describe('Hearts legal moves', () => {
  it('first trick: holder of 2♣ must lead it', () => {
    const state = playingState({
      hand: [card('clubs', 2), card('hearts', 9), card('spades', 14)],
      completedTricks: 0,
    });
    const legal = hearts.legalMoves(state, 0 as SeatIndex);
    expect(legal).toHaveLength(1);
    expect(legal[0]?.suit).toBe('clubs');
    expect(legal[0]?.rank).toBe(2);
  });

  it('first trick: may not discard a point card (heart or Q♠) when void in the lead', () => {
    const state = playingState({
      hand: [card('hearts', 9), card('spades', 12), card('diamonds', 4)],
      leadSuit: 'clubs',
      plays: [{ seat: 1 as SeatIndex, card: card('clubs', 2, '-lead') }],
      completedTricks: 0,
    });
    const legal = hearts.legalMoves(state, 0 as SeatIndex);
    expect(legal).toHaveLength(1);
    expect(legal[0]?.suit).toBe('diamonds');
  });

  it('first trick: may play a point card only when that is all you hold', () => {
    const state = playingState({
      hand: [card('hearts', 9), card('spades', 12)],
      leadSuit: 'clubs',
      plays: [{ seat: 1 as SeatIndex, card: card('clubs', 2, '-lead') }],
      completedTricks: 0,
    });
    const legal = hearts.legalMoves(state, 0 as SeatIndex);
    expect(legal).toHaveLength(2); // forced — only point cards remain
  });

  it('after the first trick the no-points rule lifts: a discard may be a point', () => {
    const state = playingState({
      hand: [card('hearts', 9), card('diamonds', 4)],
      leadSuit: 'clubs',
      plays: [{ seat: 1 as SeatIndex, card: card('clubs', 5, '-lead') }],
      completedTricks: 1,
      heartsBroken: true,
    });
    const legal = hearts.legalMoves(state, 0 as SeatIndex);
    expect(legal).toHaveLength(2); // void in clubs, trick 2+, may dump the heart
  });

  it('cannot lead hearts until broken', () => {
    const state = playingState({
      hand: [card('hearts', 9), card('hearts', 11), card('clubs', 5), card('spades', 7)],
      completedTricks: 1,
      heartsBroken: false,
    });
    const legal = hearts.legalMoves(state, 0 as SeatIndex);
    expect(legal.every((c) => c.suit !== 'hearts')).toBe(true);
  });

  it('can lead hearts when broken', () => {
    const state = playingState({
      hand: [card('hearts', 9), card('clubs', 5)],
      completedTricks: 1,
      heartsBroken: true,
    });
    const legal = hearts.legalMoves(state, 0 as SeatIndex);
    const suits = new Set(legal.map((c) => c.suit));
    expect(suits.has('hearts')).toBe(true);
  });

  it('must lead hearts when all you have', () => {
    const state = playingState({
      hand: [card('hearts', 9), card('hearts', 11)],
      completedTricks: 1,
      heartsBroken: false,
    });
    const legal = hearts.legalMoves(state, 0 as SeatIndex);
    expect(legal.every((c) => c.suit === 'hearts')).toBe(true);
  });

  it('following: must follow led suit if able', () => {
    const state = playingState({
      hand: [card('hearts', 9), card('clubs', 5), card('spades', 7)],
      leadSuit: 'hearts',
      plays: [{ seat: 1 as SeatIndex, card: card('hearts', 7, '-lead') }],
      completedTricks: 1,
      heartsBroken: true,
    });
    const legal = hearts.legalMoves(state, 0 as SeatIndex);
    expect(legal).toHaveLength(1);
    expect(legal[0]?.suit).toBe('hearts');
  });
});

describe('Wizard legal moves', () => {
  it('specials are always legal even when you have followers', () => {
    const state = playingState({
      hand: [card('clubs', 5), card('clubs', 9), card('wizard', 15, '-1'), card('jester', 0, '-1')],
      leadSuit: 'clubs',
      plays: [{ seat: 1 as SeatIndex, card: card('clubs', 12, '-lead') }],
    });
    const legal = wizard.legalMoves(state, 0 as SeatIndex);
    expect(legal.some((c) => c.suit === 'wizard')).toBe(true);
    expect(legal.some((c) => c.suit === 'jester')).toBe(true);
    expect(legal.some((c) => c.suit === 'clubs')).toBe(true);
    // Should NOT include non-followers (we have clubs)
    expect(legal.every((c) => c.suit === 'clubs' || c.suit === 'wizard' || c.suit === 'jester')).toBe(true);
  });

  it('special-led: anything legal until lead fixes', () => {
    const state = playingState({
      hand: [card('clubs', 5), card('hearts', 9), card('spades', 12)],
      leadSuit: 'wizard',
      plays: [{ seat: 1 as SeatIndex, card: card('wizard', 15, '-lead') }],
    });
    const legal = wizard.legalMoves(state, 0 as SeatIndex);
    expect(legal).toHaveLength(3);
  });

  it('wizard-led imposes NO follow suit, even after a real card is played', () => {
    // Official Wizard rule: a led wizard sets no suit. A later real card must not
    // retroactively force followers to follow it — every card stays legal.
    const state = playingState({
      hand: [card('clubs', 5), card('hearts', 9), card('spades', 12)],
      leadSuit: 'wizard', // stays 'wizard' for the whole trick (see nextLeadSuit)
      plays: [
        { seat: 1 as SeatIndex, card: card('wizard', 15, '-lead') },
        { seat: 2 as SeatIndex, card: card('hearts', 7, '-real') },
      ],
    });
    const legal = wizard.legalMoves(state, 0 as SeatIndex);
    expect(legal).toHaveLength(3); // clubs, hearts, spades all legal
  });

  it('jester-led, then real card played: must follow that suit', () => {
    const state = playingState({
      hand: [card('clubs', 5), card('hearts', 9), card('spades', 12)],
      leadSuit: 'hearts', // jester was led; second play (hearts) fixes the lead
      plays: [
        { seat: 3 as SeatIndex, card: card('jester', 0, '-lead') },
        { seat: 2 as SeatIndex, card: card('hearts', 7, '-fix') },
      ],
    });
    const legal = wizard.legalMoves(state, 0 as SeatIndex);
    expect(legal.some((c) => c.suit === 'hearts')).toBe(true);
    expect(legal.some((c) => c.suit === 'clubs')).toBe(false);
    expect(legal.some((c) => c.suit === 'spades')).toBe(false);
  });

  it('void in led suit: anything legal', () => {
    const state = playingState({
      hand: [card('clubs', 5), card('hearts', 9), card('spades', 12)],
      leadSuit: 'diamonds',
      plays: [{ seat: 1 as SeatIndex, card: card('diamonds', 8, '-lead') }],
    });
    const legal = wizard.legalMoves(state, 0 as SeatIndex);
    expect(legal).toHaveLength(3);
  });
});

describe('SS legal moves (baseline)', () => {
  it('must follow lead', () => {
    const state = playingState({
      hand: [card('clubs', 5), card('hearts', 9), card('spades', 12)],
      leadSuit: 'hearts',
      plays: [{ seat: 1 as SeatIndex, card: card('hearts', 7, '-lead') }],
    });
    const legal = sloppySeconds.legalMoves(state, 0 as SeatIndex);
    expect(legal).toHaveLength(1);
    expect(legal[0]?.suit).toBe('hearts');
  });

  it('void in lead: anything legal', () => {
    const state = playingState({
      hand: [card('clubs', 5), card('spades', 12)],
      leadSuit: 'hearts',
      plays: [{ seat: 1 as SeatIndex, card: card('hearts', 7, '-lead') }],
    });
    const legal = sloppySeconds.legalMoves(state, 0 as SeatIndex);
    expect(legal).toHaveLength(2);
  });
});
