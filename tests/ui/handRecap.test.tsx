// The end-of-hand recap (data/handRecap.ts + HandSummaryModal/HandRecap.tsx):
// after a hand is played out, every seat's cards are rebuilt from what it
// played, so the recap is exactly the deal; it is drawn round the viewer's
// compass, marks Bridge's declarer and dummy, and is left out when a seat's
// cards are hidden (a remote viewer's opponents on a board nobody played).

import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { applyMove, dealHand, makeMatch } from '../../src/core/engine.js';
import { bridge, hearts, mutedHorn } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { runBotRequest } from '../../src/ui/workers/botProtocol.js';
import { recapHands } from '../../src/ui/data/handRecap.js';
import { HandRecap } from '../../src/ui/components/HandSummaryModal/HandRecap.js';
import { actorOf } from '../../src/sim/runner.js';
import { placeholderCard } from '../../src/wire/reconstruct.js';
import type { GameDef, HandState } from '../../src/core/types.js';

const NAMES = ['You', 'West', 'North', 'East'] as const;
const ids = (cards: readonly { id: string }[]) => cards.map((c) => c.id).sort();

function playOut(def: GameDef, seed: number): { dealt: HandState; done: HandState } {
  const dealt = dealHand(def, makeMatch(def), mulberry32(seed));
  let s = dealt;
  for (let i = 0; i < 400 && s.phase.kind !== 'scoring'; i++) {
    const seat = actorOf(s).seat;
    const r = runBotRequest({ id: 0, strategyId: 'tactician', defId: def.id, state: s, seat, rngState: i });
    if (!r.ok || !r.move) throw new Error('bot stalled');
    s = applyMove(def, s, r.move);
  }
  return { dealt, done: s };
}

describe('recapHands', () => {
  it('rebuilds a played-out Bridge deal exactly', () => {
    for (const seed of [1, 2, 3]) {
      const { dealt, done } = playOut(bridge, seed);
      expect(done.phase.kind).toBe('scoring');
      const recap = recapHands(done)!;
      for (const seat of [0, 1, 2, 3] as const) expect(ids(recap[seat])).toEqual(ids(dealt.hands[seat]));
    }
  });

  it('gives Hearts the hands after the pass, 13 cards each', () => {
    const { done } = playOut(hearts, 5);
    const recap = recapHands(done)!;
    expect(recap.every((h) => h.length === 13)).toBe(true);
    expect(new Set(recap.flat().map((c) => c.id)).size).toBe(52);
  });

  it('is left out when a seat still holds hidden cards', () => {
    const dealt = dealHand(bridge, makeMatch(bridge), mulberry32(1));
    const hidden: HandState = { ...dealt, hands: [dealt.hands[0], [placeholderCard(0)], dealt.hands[2], dealt.hands[3]] };
    expect(recapHands(hidden)).toBeNull();
  });
});

describe('HandRecap', () => {
  it('draws the four hands round the viewer, with the declarer and dummy marked', () => {
    const { done } = playOut(bridge, 2);
    render(<HandRecap hand={done} playerNames={NAMES} viewerSeat={0} />);
    const all = screen.getByRole('group', { name: 'All four hands as dealt' });
    const seats = within(all).getAllByRole('group');
    expect(seats.map((g) => g.getAttribute('aria-label'))).toEqual([
      "North's hand: 13 cards",
      "West's hand: 13 cards",
      "East's hand: 13 cards",
      "You's hand: 13 cards",
    ]);
    if (done.contract) {
      expect(within(all).getByText('declarer')).toBeTruthy();
      expect(within(all).getByText('dummy')).toBeTruthy();
    }
  });

  it('tells the stylesheet how many lines the tallest hand has, so a five-suit pack is set a size down', () => {
    // The type is sized from the window's height for a name and four suits; the Muted Horn's horns are a fifth
    // suit, and at the four-suit size its summary ran taller than the window and scrolled.
    const four = render(<HandRecap hand={playOut(hearts, 5).done} playerNames={NAMES} viewerSeat={0} />);
    expect(four.getByRole('group', { name: 'All four hands as dealt' }).style.getPropertyValue('--t-deal-lines')).toBe('5');
    four.unmount();
    const { done } = playOut(mutedHorn, 3);
    const suits = Math.max(...recapHands(done)!.map((h) => new Set(h.map((c) => c.suit)).size));
    expect(suits).toBe(5);
    render(<HandRecap hand={done} playerNames={NAMES} viewerSeat={0} />);
    expect(screen.getByRole('group', { name: 'All four hands as dealt' }).style.getPropertyValue('--t-deal-lines')).toBe('6');
  });

  it('is open on a wide screen and folded on a phone, where it would push "Next hand" off the screen', () => {
    const { done } = playOut(hearts, 3);
    const width = window.innerWidth;
    try {
      const wide = render(<HandRecap hand={done} playerNames={NAMES} viewerSeat={0} />);
      expect(wide.container.querySelector('details')?.open).toBe(true);
      wide.unmount();
      window.innerWidth = 390;
      const phone = render(<HandRecap hand={done} playerNames={NAMES} viewerSeat={0} />);
      expect(phone.container.querySelector('details')?.open).toBe(false);
    } finally {
      window.innerWidth = width;
    }
  });
});
