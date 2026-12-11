// The guided hand's coach on the table (4.0, src/ui/components/Coach.tsx):
// it asks for a move at the player's decision, names it on a button that
// makes it, marks the card in the hand, and stays quiet while the table is
// held. The lesson line says the game's aim first, then what the phase is for.

import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { Coach, LessonBanner } from '../../src/ui/components/Coach.js';
import { HandFan } from '../../src/ui/components/HandFan.js';
import { applyMove, dealHand, makeMatch } from '../../src/core/engine.js';
import type { Card, HandState, Move, SeatIndex } from '../../src/core/types.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { hearts, cutthroatWhist } from '../../src/games/index.js';
import { LESSONS } from '../../src/ui/data/lessons.js';

const NAMES = ['You', 'West', 'North', 'East'] as const;

/** A Cutthroat Whist deal on which seat 0 is to play first or soon; play the others up to seat 0's turn. */
function whistAtSeat0() {
  let hand = dealHand(cutthroatWhist, makeMatch(cutthroatWhist), mulberry32(5));
  while (hand.phase.kind === 'playing' && hand.phase.currentPlayer !== 0) {
    const seat = hand.phase.currentPlayer;
    const card = cutthroatWhist.legalMoves(hand, seat)[0]!;
    hand = applyPlay(hand, seat, card);
  }
  return hand;
}
const applyPlay = (h: HandState, seat: SeatIndex, card: Card): HandState => applyMove(cutthroatWhist, h, { kind: 'play', seat, card });

describe('the coach at the table', () => {
  it('names its move on a button that makes it, and reports the card to mark', async () => {
    const hand = whistAtSeat0();
    const card = cutthroatWhist.legalMoves(hand, 0)[0]!;
    const consult = vi.fn(async (_id: string, seat: SeatIndex): Promise<Move | null> => ({ kind: 'play', seat, card }));
    const onMove = vi.fn();
    const onSuggest = vi.fn();
    await act(async () => {
      render(<Coach def={cutthroatWhist} gameId="cutthroatWhist" hand={hand} viewerSeat={0} dealSeed={5} playerNames={NAMES} live consult={consult} onMove={onMove} onSuggest={onSuggest} onEnd={() => undefined} />);
    });
    expect(consult).toHaveBeenCalledWith('forecaster', 0, expect.any(Number));
    const button = await screen.findByRole('button', { name: /^Play / });
    expect(onSuggest).toHaveBeenLastCalledWith(card.id);
    fireEvent.click(button);
    expect(onMove).toHaveBeenCalledWith({ kind: 'play', seat: 0, card });
  });

  it('an illegal answer from the bot is replaced by a legal move, never offered', async () => {
    const hand = whistAtSeat0();
    const notMine = hand.hands[1][0]!;
    const consult = async (_id: string, seat: SeatIndex): Promise<Move | null> => ({ kind: 'play', seat, card: notMine });
    const onMove = vi.fn();
    await act(async () => {
      render(<Coach def={cutthroatWhist} gameId="cutthroatWhist" hand={hand} viewerSeat={0} dealSeed={5} playerNames={NAMES} live consult={consult} onMove={onMove} onSuggest={() => undefined} onEnd={() => undefined} />);
    });
    fireEvent.click(await screen.findByRole('button', { name: /^Play / }));
    const move = onMove.mock.calls[0]![0] as Move;
    expect(() => applyMove(cutthroatWhist, hand, move)).not.toThrow();
  });

  it('asks nothing while the table is held', async () => {
    const consult = vi.fn(async (): Promise<Move | null> => null);
    const onEnd = vi.fn();
    await act(async () => {
      render(<Coach def={cutthroatWhist} gameId="cutthroatWhist" hand={whistAtSeat0()} viewerSeat={0} dealSeed={5} playerNames={NAMES} live={false} consult={consult} onMove={() => undefined} onSuggest={() => undefined} onEnd={onEnd} />);
    });
    expect(consult).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /^Play / })).toBeNull();
    // The way out is always there.
    fireEvent.click(screen.getByRole('button', { name: 'End lesson' }));
    expect(onEnd).toHaveBeenCalled();
  });

  it('the hand marks the suggested card', () => {
    const hand = whistAtSeat0();
    const card = cutthroatWhist.legalMoves(hand, 0)[0]!;
    const { container } = render(<HandFan def={cutthroatWhist} state={hand} enabled onPlay={() => undefined} suggest={card.id} />);
    const raised = [...container.querySelectorAll<HTMLElement>('[data-card]')].filter((el) => el.style.transform === 'translateY(-10px)');
    expect(raised.map((el) => el.dataset.card)).toEqual([card.id]);
  });

  it('the lesson line: the aim before the first move, then only what the phase is for', () => {
    const hand = dealHand(hearts, makeMatch(hearts), mulberry32(3));
    const { rerender } = render(<LessonBanner gameId="hearts" hand={hand} opening />);
    expect(screen.getByText(LESSONS.hearts.goal, { exact: false })).toBeTruthy();
    expect(screen.getByText(LESSONS.hearts.at.passing!, { exact: false })).toBeTruthy();
    rerender(<LessonBanner gameId="hearts" hand={hand} opening={false} />);
    expect(screen.queryByText(LESSONS.hearts.goal, { exact: false })).toBeNull();
    expect(screen.getByText(LESSONS.hearts.at.passing!, { exact: false })).toBeTruthy();
  });
});
