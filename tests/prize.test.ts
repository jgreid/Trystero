// A prize card in a point-avoidance game (bots/prize.ts, `botHints.cardBonus`):
// with Hearts' jack of diamonds house rule on, the Tactician takes a trick the
// jack is on when what comes with it costs less, plays its own jack only
// where it wins, cashes it once it is the best diamond, and keeps the jack
// and the diamonds that catch it out of its discards and its pass. With the
// rule off it plays exactly as before.
import { describe, expect, it } from 'vitest';
import { tacticianBot } from '../src/bots/index.js';
import { prizeKeepers } from '../src/bots/prize.js';
import { dealHand, makeMatch } from '../src/core/engine.js';
import type { Card, GameDef, HandState } from '../src/core/types.js';
import { hearts } from '../src/games/index.js';
import { HEARTS_JACK_OF_DIAMONDS } from '../src/modules/scoring.js';
import { mulberry32 } from '../src/modules/prng.js';
import { card, play, playingState } from './fixtures.js';

const rule = { [HEARTS_JACK_OF_DIAMONDS]: true };
const jack = card('diamonds', 11);

function spot(hand: Card[], plays: ReturnType<typeof play>[], on = true, played: Card[] = []): HandState {
  const s = playingState({
    hand,
    oppHandSizes: [0, hand.length, hand.length, hand.length],
    leadSuit: plays[0]?.card.suit ?? null,
    plays,
    completedTricks: 4,
    heartsBroken: true,
  });
  const gone = played.map((c, i) => ({ seat: (1 + (i % 3)) as 1 | 2 | 3, card: c }));
  return {
    ...s,
    ...(on ? { houseRules: rule } : {}),
    completedTricks: gone.length > 0 ? [{ leadSuit: gone[0]!.card.suit, plays: gone, winner: 1 }, ...s.completedTricks.slice(1)] : s.completedTricks,
  } as HandState;
}
const choose = (state: HandState, def: GameDef = hearts): Card => tacticianBot.chooseCard({ state, def, seat: 0, rng: mulberry32(1) });

describe('the jack of diamonds (Hearts house rule)', () => {
  it('is taken when it is on the table and the trick costs less than it pays', () => {
    const hand = [card('diamonds', 13), card('diamonds', 4), card('clubs', 9)];
    const led = [play(1, card('diamonds', 9)), play(2, jack), play(3, card('diamonds', 3))];
    expect(choose(spot(hand, led)).id).toBe('diamonds-13');
    // With a seat still to play it holds the trick with the king; without the rule it ducks.
    expect(choose(spot(hand, led.slice(0, 2))).id).toBe('diamonds-13');
    expect(choose(spot(hand, led.slice(0, 2), false)).id).toBe('diamonds-4');
  });

  it('is left alone when the queen of spades comes with it', () => {
    const hand = [card('diamonds', 13), card('diamonds', 4), card('clubs', 9)];
    const led = [play(1, card('diamonds', 9)), play(2, jack), play(3, card('spades', 12))];
    expect(choose(spot(hand, led)).id).toBe('diamonds-4');
  });

  it('is played by its holder only where it wins', () => {
    const hand = [jack, card('diamonds', 4), card('clubs', 9)];
    // Last to a harmless trick it takes: play it.
    expect(choose(spot(hand, [play(1, card('diamonds', 9)), play(2, card('diamonds', 7)), play(3, card('diamonds', 3))])).id).toBe('diamonds-11');
    // Under the ace it would be a gift.
    expect(choose(spot(hand, [play(1, card('diamonds', 14)), play(2, card('diamonds', 7)), play(3, card('diamonds', 3))])).id).toBe('diamonds-4');
    // Void in the suit led: it is not the discard, though it is the highest card held.
    expect(choose(spot([jack, card('diamonds', 4), card('hearts', 3)], [play(1, card('clubs', 14))])).id).not.toBe('diamonds-11');
  });

  it('is led once the higher diamonds have gone, and not before', () => {
    const hand = [jack, card('clubs', 9), card('clubs', 3)];
    expect(choose(spot(hand, [])).id).not.toBe('diamonds-11');
    const gone = [card('diamonds', 14), card('diamonds', 13), card('diamonds', 12)];
    expect(choose(spot(hand, [], true, gone)).id).toBe('diamonds-11');
  });

  it('keeps the diamonds that catch it out of the discards while it is out', () => {
    const hand = [card('diamonds', 14), card('clubs', 9), card('hearts', 3)];
    const s = spot(hand, [play(1, card('spades', 5))]);
    expect(prizeKeepers(s, hand, (c) => hearts.botHints.cardBonus!(c, s)).map((c) => c.id)).toEqual(['diamonds-14']);
    expect(choose(s).id).not.toBe('diamonds-14');
  });

  it('stays in hand at the pass, with its catchers', () => {
    const base = dealHand(hearts, makeMatch(hearts, {}), mulberry32(3));
    const mine = [
      jack, card('diamonds', 2), card('spades', 14), card('spades', 9), card('spades', 7), card('spades', 3),
      card('hearts', 14), card('hearts', 5), card('hearts', 4), card('clubs', 13), card('clubs', 10), card('clubs', 8), card('clubs', 6),
    ];
    const state = { ...base, hands: [mine, base.hands[1], base.hands[2], base.hands[3]] } as HandState;
    const off = tacticianBot.choosePass!({ state, def: hearts, seat: 0, rng: mulberry32(1) }).map((c) => c.id);
    const on = tacticianBot.choosePass!({ state: { ...state, houseRules: rule }, def: hearts, seat: 0, rng: mulberry32(1) }).map((c) => c.id);
    expect(off).toContain('diamonds-11');
    expect(on).not.toContain('diamonds-11');
    expect(on).toHaveLength(3);
    expect(new Set(on).size).toBe(3);
  });
});
