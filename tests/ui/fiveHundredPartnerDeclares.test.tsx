// Five Hundred with the human's partner as declarer: the human still plays
// their own cards. Five Hundred's contract names the partner in `dummy` (with
// `noDummy: true`), and the App's play handler used to read `contract.dummy`
// directly, so it handed the human's turn to the declarer and dropped every
// click: the legal cards lit up but nothing played and the table hung.
import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { App } from '../../src/ui/App.js';
import { DEFAULT_SETTINGS, saveState } from '../../src/ui/data/persistence.js';
import { applyMove, dealHand, makeMatch } from '../../src/core/engine.js';
import { fallbackMove } from '../../src/core/botMove.js';
import type { HandState, MatchState, SeatIndex } from '../../src/core/types.js';
import { fiveHundred } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';

/** Seat 2 bids 6♠ and the rest pass; play on until it is seat 0's turn. */
function partnerDeclares(): { match: MatchState; hand: HandState } {
  const match = makeMatch(fiveHundred);
  let hand = dealHand(fiveHundred, match, mulberry32(7));
  for (let guard = 0; guard < 100; guard++) {
    const phase = hand.phase;
    if (phase.kind === 'playing' && phase.currentPlayer === 0) break;
    if (phase.kind === 'auction') {
      const seat = phase.toCall;
      hand = applyMove(fiveHundred, hand, {
        kind: 'call',
        seat,
        call: seat === 2 ? { kind: 'bid', level: 6, strain: 'spades' } : { kind: 'pass' },
      });
      continue;
    }
    const seat = (phase.kind === 'playing' ? phase.currentPlayer : 2) as SeatIndex;
    const move = fallbackMove(fiveHundred, hand, seat);
    if (move === null) throw new Error(`no move in ${phase.kind}`);
    hand = applyMove(fiveHundred, hand, move);
  }
  return { match, hand };
}

beforeEach(() => window.localStorage.clear());

describe('Five Hundred: partner declares', () => {
  it('the human plays their own cards', () => {
    const game = partnerDeclares();
    expect(game.hand.contract?.declarer).toBe(2);
    expect(game.hand.contract?.dummy).toBe(0);
    expect(game.hand.phase.kind === 'playing' && game.hand.phase.currentPlayer).toBe(0);
    const before = game.hand.hands[0].length;

    saveState({
      version: 1,
      settings: {
        ...DEFAULT_SETTINGS,
        gameId: 'fiveHundred',
        seats: ['human', 'tactician', 'tactician', 'tactician'],
        showBotSpeech: false,
      },
      game,
    });
    render(<App />);
    const playable = within(screen.getByRole('group', { name: /^Your hand/ })).queryAllByRole('button', { name: /^Play / });
    expect(playable.length).toBeGreaterThan(0);
    fireEvent.click(playable[0]!);
    expect(screen.getByRole('group', { name: /^Your hand/ }).getAttribute('aria-label')).toBe(
      `Your hand: ${before - 1} cards`,
    );
  });
});
