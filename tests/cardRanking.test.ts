// The card-ranking seam (ROADMAP 6, part 1): `GameDef.ranking` decides which
// suit a card follows and wins as, and how cards rank inside a suit. The
// default is the printed suit and rank, byte-identical to the code before the
// seam (a frozen copy of that code is the differential oracle here); a
// Euchre-shaped bower ranking exercises the other path end to end through the
// engine, the follow-suit rule and the bots' `wouldWin`.

import { describe, expect, it } from 'vitest';
import {
  determineWinner,
  effectiveLeadSuit,
  nextLeadSuit,
  wouldWin,
} from '../src/modules/trickWinner.js';
import { intersectLegalMoves, mustFollowLead, mustFollowLeadWith } from '../src/modules/legalMoves.js';
import { isSpecialCard, STANDARD_RANKING } from '../src/core/types.js';
import type { Card, CardRanking, GameDef, HandState, Play, SeatIndex, Suit } from '../src/core/types.js';
import { applyMove } from '../src/core/engine.js';
import { buildDeck, STANDARD_52, WIZARD_60 } from '../src/modules/deck.js';
import { mulberry32 } from '../src/modules/prng.js';
import { ALL_GAMES, whist } from '../src/games/index.js';
import { tacticianBot } from '../src/bots/index.js';
import { card, playHand, playingState } from './fixtures.js';

const S = (n: number): SeatIndex => n as SeatIndex;
const p = (seat: number, c: Card): Play => ({ seat: S(seat), card: c });

// A Euchre-shaped ranking: the jack of trump (right bower) outranks the jack
// of the same colour (left bower, which COUNTS AS TRUMP) outranks the ace.
const SAME_COLOUR: Readonly<Record<Suit, Suit | null>> = {
  clubs: 'spades', spades: 'clubs', hearts: 'diamonds', diamonds: 'hearts', wizard: null, jester: null, joker: null, horn: null,
};
const BOWER_RANKING: CardRanking = {
  effectiveSuit: (c, trump) =>
    trump !== null && c.rank === 11 && c.suit === SAME_COLOUR[trump] ? trump : c.suit,
  rankValue: (c, trump) => {
    if (trump === null || c.rank !== 11) return c.rank;
    if (c.suit === trump) return 100;
    if (c.suit === SAME_COLOUR[trump]) return 99;
    return c.rank;
  },
};

describe('the bower ranking through trick resolution', () => {
  it('right bower > left bower > ace of trump', () => {
    const plays = [p(0, card('hearts', 14)), p(1, card('diamonds', 11)), p(2, card('hearts', 11)), p(3, card('hearts', 13))];
    expect(determineWinner(plays, 'hearts', 'hearts', BOWER_RANKING)).toBe(2);
    expect(determineWinner(plays, 'hearts', 'hearts')).toBe(0);
    const noRight = [p(0, card('hearts', 14)), p(1, card('diamonds', 11)), p(2, card('hearts', 10)), p(3, card('hearts', 13))];
    expect(determineWinner(noRight, 'hearts', 'hearts', BOWER_RANKING)).toBe(1);
  });

  it('the left bower ruffs its own printed suit', () => {
    const plays = [p(0, card('diamonds', 13)), p(1, card('diamonds', 11)), p(2, card('diamonds', 14)), p(3, card('diamonds', 9))];
    expect(determineWinner(plays, 'diamonds', 'hearts', BOWER_RANKING)).toBe(1);
    expect(determineWinner(plays, 'diamonds', 'hearts')).toBe(2);
  });

  it('a led left bower leads trump; specials are untouched', () => {
    expect(nextLeadSuit(null, card('diamonds', 11), BOWER_RANKING, 'hearts')).toBe('hearts');
    expect(nextLeadSuit(null, card('diamonds', 11))).toBe('diamonds');
    expect(nextLeadSuit(null, card('jester', 0), BOWER_RANKING, 'hearts')).toBe('jester');
    expect(effectiveLeadSuit([p(0, card('jester', 0)), p(1, card('diamonds', 11))], 'jester', BOWER_RANKING, 'hearts')).toBe('hearts');
  });

  it('wouldWin sees the bower', () => {
    const trick = { leadSuit: 'hearts' as Suit, plays: [p(0, card('hearts', 14))] };
    expect(wouldWin(card('diamonds', 11), trick, 'hearts', BOWER_RANKING)).toBe(true);
    expect(wouldWin(card('diamonds', 11), trick, 'hearts')).toBe(false);
  });

  it('mustFollowLeadWith follows the effective suit', () => {
    const hand = [card('diamonds', 11), card('clubs', 9)];
    const heartsLed = playingState({ hand, trumpSuit: 'hearts', leadSuit: 'hearts', plays: [p(3, card('hearts', 14))] });
    expect(mustFollowLeadWith(BOWER_RANKING)(heartsLed, S(0)).map((c) => c.id)).toEqual(['diamonds-11']);
    expect(mustFollowLead(heartsLed, S(0)).map((c) => c.id)).toEqual(['diamonds-11', 'clubs-9']);
    const diamondsLed = playingState({ hand, trumpSuit: 'hearts', leadSuit: 'diamonds', plays: [p(3, card('diamonds', 13))] });
    expect(mustFollowLeadWith(BOWER_RANKING)(diamondsLed, S(0)).map((c) => c.id)).toEqual(['diamonds-11', 'clubs-9']);
    expect(mustFollowLead(diamondsLed, S(0)).map((c) => c.id)).toEqual(['diamonds-11']);
  });

  it('the engine resolves a trick by the def ranking', () => {
    const def: GameDef = {
      ...whist,
      ranking: BOWER_RANKING,
      legalMoves: intersectLegalMoves(mustFollowLeadWith(BOWER_RANKING)),
    };
    const base = playingState({ hand: [card('diamonds', 11), card('clubs', 9)], trumpSuit: 'hearts' });
    let state: HandState = {
      ...base,
      hands: [
        base.hands[0],
        [card('hearts', 9), card('diamonds', 14)],
        [card('hearts', 14), card('clubs', 10)],
        [card('hearts', 13), card('spades', 2)],
      ],
    };
    state = applyMove(def, state, { kind: 'play', seat: S(0), card: card('diamonds', 11) });
    if (state.phase.kind !== 'playing') throw new Error('expected playing');
    expect(state.phase.trick.leadSuit).toBe('hearts');
    // Seat 1 holds a heart, so the ace of diamonds is not a legal follow.
    expect(def.legalMoves(state, S(1)).map((c) => c.id)).toEqual(['hearts-9']);
    state = applyMove(def, state, { kind: 'play', seat: S(1), card: card('hearts', 9) });
    state = applyMove(def, state, { kind: 'play', seat: S(2), card: card('hearts', 14) });
    state = applyMove(def, state, { kind: 'play', seat: S(3), card: card('hearts', 13) });
    expect(state.completedTricks[0]?.winner).toBe(0);
    expect(state.completedTricks[0]?.leadSuit).toBe('hearts');
  });
});

// ─── The default path is the old code, bit for bit ─────────────────────────

/** `determineWinner` as it was before the seam (frozen copy). */
function determineWinnerBefore(plays: readonly Play[], rawLead: Suit | null, trumpSuit: Suit | null): SeatIndex {
  const firstWizard = plays.find((q) => q.card.suit === 'wizard');
  if (firstWizard) return firstWizard.seat;
  let lead: Suit | null;
  if (rawLead && rawLead !== 'wizard' && rawLead !== 'jester') lead = rawLead;
  else if (rawLead === 'wizard' || plays[0]?.card.suit === 'wizard') lead = null;
  else {
    const firstNonSpecial = plays.find((q) => !isSpecialCard(q.card));
    lead = firstNonSpecial ? firstNonSpecial.card.suit : null;
  }
  if (trumpSuit) {
    const trumps = plays.filter((q) => q.card.suit === trumpSuit);
    if (trumps.length > 0) return trumps.reduce((best, q) => (q.card.rank > best.card.rank ? q : best)).seat;
  }
  if (lead) {
    const ofLead = plays.filter((q) => q.card.suit === lead);
    if (ofLead.length > 0) return ofLead.reduce((best, q) => (q.card.rank > best.card.rank ? q : best)).seat;
  }
  return plays[0]!.seat;
}

/** `nextLeadSuit` as it was before the seam (frozen copy). */
function nextLeadSuitBefore(currentLead: Suit | null, c: Card): Suit {
  if (currentLead && currentLead !== 'wizard' && currentLead !== 'jester') return currentLead;
  if (currentLead === 'wizard') return 'wizard';
  if (isSpecialCard(c)) return currentLead ?? c.suit;
  return c.suit;
}

describe('the standard ranking is the pre-seam code', () => {
  it('agrees with the frozen copy on random tricks from both decks', () => {
    const rng = mulberry32(6);
    const suits: readonly (Suit | null)[] = ['clubs', 'diamonds', 'hearts', 'spades', null];
    let checked = 0;
    for (const deckConfig of [STANDARD_52, WIZARD_60]) {
      const deck = buildDeck(deckConfig);
      for (let i = 0; i < 1500; i++) {
        const picked: Card[] = [];
        while (picked.length < 4) {
          const c = deck[rng.nextInt(deck.length)]!;
          if (!picked.includes(c)) picked.push(c);
        }
        const trump = suits[rng.nextInt(suits.length)] ?? null;
        // The lead the engine would have stored, play by play.
        let lead: Suit | null = null;
        const plays: Play[] = [];
        for (const [k, c] of picked.entries()) {
          expect(nextLeadSuit(lead, c, STANDARD_RANKING, trump)).toBe(nextLeadSuitBefore(lead, c));
          lead = nextLeadSuit(lead, c);
          plays.push(p(k, c));
          expect(determineWinner(plays, lead, trump)).toBe(determineWinnerBefore(plays, lead, trump));
        }
        checked++;
      }
    }
    expect(checked).toBe(3000);
  });

  it('a def that names its ranking explicitly (STANDARD_RANKING for all but Euchre) plays identically', () => {
    for (const def of ALL_GAMES) {
      const explicit: GameDef = { ...def, ranking: def.ranking ?? STANDARD_RANKING };
      for (const seed of [1, 2]) {
        const a = playHand(def, tacticianBot, seed);
        const b = playHand(explicit, tacticianBot, seed);
        expect(JSON.stringify(b)).toBe(JSON.stringify(a));
      }
    }
  });
});
