// Where a table's house rules are named: the game's intro card (what an "on"
// rule changes, under words that describe the game as shipped), the friends
// box (the rules the new table will play) and the hand summary (the rules the
// figures follow). A table that plays the game as shipped names none.
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { HandSummaryModal } from '../../src/ui/components/HandSummaryModal.js';
import { IntroStage } from '../../src/ui/components/WelcomeModal/IntroStage.js';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { underTheRose } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { ROSE_MADE_FIVE } from '../../src/modules/underTheRose.js';
import type { HandState } from '../../src/core/types.js';

const NAMES = ['You', 'West', 'North', 'East'] as [string, string, string, string];

function summary(houseRules: Readonly<Record<string, boolean>>): void {
  const match = makeMatch(underTheRose, { houseRules });
  const dealt = dealHand(underTheRose, match, mulberry32(5));
  // Nobody took a trick and everyone bid none: every bid made.
  const hand: HandState = { ...dealt, bids: [0, 0, 0, 0], completedTricks: [] };
  render(<HandSummaryModal gameId="underTheRose" result={underTheRose.scoring(hand)} match={match} playerNames={NAMES} gameOver={false} winnerSeats={null} onContinue={() => {}} />);
}

describe('the hand summary', () => {
  it('names the house rules the table plays', () => {
    summary({ [ROSE_MADE_FIVE]: true });
    expect(screen.getByText('House rules: A made bid is worth 5')).toBeTruthy();
  });

  it('says nothing at a table that plays the game as shipped', () => {
    summary({});
    expect(screen.queryByText(/House rules/)).toBeNull();
  });
});

describe('the intro card', () => {
  const intro = (rules: Readonly<Record<string, boolean>>, online = false) =>
    render(
      <IntroStage
        gameId="underTheRose"
        isSameAsCurrent={false}
        matchInProgress={false}
        onBack={() => {}}
        onBegin={() => {}}
        rules={rules}
        onChangeRules={() => {}}
        {...(online ? { onPlayOnline: async () => {}, initialFriendsOpen: true } : {})}
      />,
    );

  it('says what a house rule that is on changes', () => {
    intro({ [ROSE_MADE_FIVE]: true });
    const line = screen.getByLabelText('House rules that are on');
    expect(line.textContent).toContain('House rule: A made bid is worth 5.');
    expect(line.textContent).toContain('scores 5 and a point a trick, not 10');
    expect(line.textContent).not.toContain('A right call pays double');
  });

  it('has no such line for the game as shipped', () => {
    intro({});
    expect(screen.queryByLabelText('House rules that are on')).toBeNull();
  });

  it('the friends box names the rules the new table will play', () => {
    intro({ [ROSE_MADE_FIVE]: true }, true);
    expect(screen.getByRole('region', { name: 'Play online' }).textContent).toContain('House rules: A made bid is worth 5.');
  });
});
