// The end of a hand and of a match, said from the player's chair (4.2):
// the hand's heading is its story under "Hand N"; a match names its winner in
// gold only when that is the viewer's side, counts its hands, and gives the
// player's record with this match on it; a tie reads "A and B tie"; a summary
// is one score sheet, a line a side (Whist) or a player (Hearts); and the
// record helper that feeds the line.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HandSummaryModal } from '../../src/ui/components/HandSummaryModal.js';
import { matchRecord, recordWords } from '../../src/ui/data/rivals.js';
import { dealHand, finalizeHand, makeMatch } from '../../src/core/engine.js';
import { BOTS } from '../../src/bots/index.js';
import { hearts, whist } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { playOut, standardRngPool } from '../../src/sim/runner.js';
import type { GameDef, HandState, MatchState, SeatIndex } from '../../src/core/types.js';

const NAMES = ['You', 'Gaspereaux', 'Mitzi', 'Sphere'] as const;

function scored(def: GameDef, seed = 5): { hand: HandState; match: MatchState } {
  const bots = [0, 1, 2, 3].map(() => BOTS.tactician!);
  const hand = playOut(def, bots, dealHand(def, makeMatch(def), mulberry32(seed)), standardRngPool(seed));
  if (hand.phase.kind !== 'scoring') throw new Error('the hand did not finish');
  return { hand, match: finalizeHand(def, hand, makeMatch(def)) };
}

function show(def: GameDef, over: { winners?: readonly SeatIndex[]; record?: string | null; rivalry?: string | null } = {}) {
  const { hand, match } = scored(def);
  if (hand.phase.kind !== 'scoring') throw new Error('unreachable');
  const gameOver = over.winners !== undefined;
  return render(
    <HandSummaryModal
      gameId={def.id as 'whist'}
      def={def}
      result={hand.phase.result}
      match={match}
      playerNames={NAMES}
      gameOver={gameOver}
      winnerSeats={over.winners ?? null}
      hand={hand}
      viewerSeat={0}
      record={over.record ?? null}
      rivalry={over.rivalry ?? null}
      onContinue={() => {}}
    />,
  );
}

describe('the end of a hand', () => {
  it('is headed by which hand it was and what happened in it, not by "the hand is scored"', () => {
    const { container } = show(whist);
    expect(screen.getByText('Hand 1')).toBeTruthy();
    expect(container.querySelector('.t-sum-story')?.textContent ?? '').toMatch(/\w/);
    expect(screen.queryByText('The hand is scored')).toBeNull();
  });

  it('Whist: the score sheet has a line a partnership, each named once', () => {
    const { container } = show(whist);
    expect([...container.querySelectorAll('.t-tally-name')].map((n) => n.textContent)).toEqual(['You & Mitzi', 'Gaspereaux & Sphere']);
  });

  it('Hearts: the score sheet has a line a player, each named once and whole', () => {
    const { container } = show(hearts);
    expect([...container.querySelectorAll('.t-tally-name')].map((n) => n.textContent)).toEqual([...NAMES]);
    // The game's own figures are columns of the same sheet, not a second table.
    expect([...container.querySelectorAll('.t-tally-h')].map((n) => n.textContent).filter(Boolean)).toEqual(['hearts', 'queen', 'out at 100', 'score']);
  });
});

describe('the end of a match', () => {
  it('your side winning is the gold heading, with the hands it took and your record', () => {
    const { container } = show(whist, { winners: [0, 2], record: '3 wins, 2 losses' });
    const head = container.querySelector<HTMLElement>('.t-sum-head')!;
    expect(head.textContent).toBe('You and Mitzi win');
    expect(head.style.color).toBe('var(--t-gold-bright)');
    expect(screen.getByText('Match complete in 1 hand')).toBeTruthy();
    expect(screen.getByText('Your record at Whist: 3 wins, 2 losses.')).toBeTruthy();
  });

  it('the record is followed by the one thing the match changed between you and a regular (4.9 rivalries)', () => {
    show(whist, { winners: [0, 2], record: '3 wins, 2 losses', rivalry: "That ends Gaspereaux's run of 3 over you." });
    expect(screen.getByText("Your record at Whist: 3 wins, 2 losses. That ends Gaspereaux's run of 3 over you.")).toBeTruthy();
  });

  it('the other side winning is said plainly: gold is for what is yours', () => {
    const { container } = show(whist, { winners: [1, 3] });
    const head = container.querySelector<HTMLElement>('.t-sum-head')!;
    expect(head.textContent).toBe('Gaspereaux and Sphere win');
    expect(head.style.color).toBe('var(--t-text)');
    expect(screen.queryByText(/Your record/)).toBeNull();
  });

  it('a tie names both with "and"', () => {
    const { container } = show(hearts, { winners: [1, 3] });
    expect(container.querySelector('.t-sum-head')?.textContent).toBe('Gaspereaux and Sphere tie');
  });

  it('the record line counts this match before it is filed', () => {
    expect(recordWords(matchRecord({ wins: 2, losses: 2, ties: 0 }, true))).toBe('3 wins, 2 losses');
    expect(recordWords(matchRecord({ wins: 0, losses: 0, ties: 0 }, false))).toBe('0 wins, 1 loss');
  });
});
