// The score column beside the felt is laid out to fit without a scroll bar.
// These pin the mark-up that makes room: the Hearts rows the seats already
// show sit in a block the wide column hides (`t-all-at-seat`) while the match
// totals stay; the per-seat stats are a fold, shut until asked for; and the
// parts a tight column drops first carry `t-tight-hide` (the plain hand line
// where there is one: a partnership's score pad names the target instead;
// partners' separate trick counts, a finished auction). The fitting itself needs real layout: e2e/local.spec.ts
// ("a laptop window") measures it in a browser. Outside the wide column (a
// phone's sheet, and here) the trick list shows every trick.

import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { hearts, sloppySeconds, whist } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { Sidebar } from '../../src/ui/components/Sidebar.js';
import { StatsPanel } from '../../src/ui/components/StatsPanel.js';
import TrickLog from '../../src/ui/components/TrickLog.js';
import type { GameDef, HandState } from '../../src/core/types.js';
import type { GameId } from '../../src/ui/data/gameCatalog.js';

const NAMES = ['You', 'West', 'North', 'East'] as const;

function playing(def: GameDef): { hand: HandState; match: ReturnType<typeof makeMatch> } {
  const match = makeMatch(def);
  const dealt = dealHand(def, match, mulberry32(4));
  const hand = { ...dealt, phase: { kind: 'playing', currentPlayer: 0, trick: { leadSuit: null, plays: [] }, tricksPlayed: 0 } } as HandState;
  return { hand, match };
}

function column(def: GameDef, gameId: GameId, scores?: readonly number[]) {
  const dealt = playing(def);
  const hand = dealt.hand;
  const match = (scores ? { ...dealt.match, cumulativeScores: scores } : dealt.match) as typeof dealt.match;
  return render(<Sidebar def={def} gameId={gameId} hand={hand} match={match} playerNames={NAMES} viewerSeat={0} className="t-log" />);
}

describe('the score column makes room', () => {
  it('Hearts: the points the seats show are in the block the wide column hides; the match totals are not', () => {
    const { container } = column(hearts, 'hearts', [13, 0, 12, 1]);
    const dup = container.querySelector('.t-all-at-seat');
    expect(dup?.textContent).toMatch(/points this hand/i);
    const totals = container.querySelector('.t-col-score');
    expect(totals).toBeTruthy();
    expect(dup!.contains(totals)).toBe(false);
  });

  it('Hearts, before a hand is scored: no row of zero totals, and the panel stands down with the seats\u2019 rows', () => {
    const { container } = column(hearts, 'hearts');
    expect(container.querySelector('.t-col-score')).toBeNull();
    expect(container.querySelector('.t-all-at-seat .t-all-at-seat')?.textContent).toMatch(/points this hand/i);
  });

  it('Whist: a tight column drops each seat’s share of the tricks; the score pad names the target, so there is no hand line', () => {
    const { container } = column(whist, 'whist');
    const drops = Array.from(container.querySelectorAll('.t-tight-hide'), (e) => e.textContent ?? '');
    expect(drops.some((t) => /Tricks/.test(t))).toBe(true);
    expect(container.textContent).toMatch(/Score to \d+/);
    expect(container.querySelector('.t-match-badge')).toBeNull();
    // The match score is not among the parts a tight column drops.
    expect(drops.some((t) => /Score to/.test(t))).toBe(false);
  });

  it('Hearts (no score pad): the plain hand line stays, and is the first thing a tight column drops', () => {
    const { container } = column(hearts, 'hearts');
    const line = container.querySelector('.t-match-badge');
    expect(line?.textContent).toMatch(/hand\s*1/i);
    expect(line?.classList.contains('t-tight-hide')).toBe(true);
  });

  it('Sloppy Seconds: the points still to come in each suit count the cards played, so only Beginner shows them', () => {
    const { hand, match } = playing(sloppySeconds);
    const col = (aids: boolean) => render(<Sidebar def={sloppySeconds} gameId="sloppySeconds" hand={hand} match={match} playerNames={NAMES} viewerSeat={0} className="t-log" aids={aids} />);
    const normal = col(false);
    expect(normal.container.textContent).not.toMatch(/suit pulse/i);
    normal.unmount();
    expect(col(true).container.textContent).toMatch(/suit pulse/i);
  });

  it('the per-seat stats are a fold, shut until asked for', () => {
    const log = [{ handNumber: 1, handScores: [13, 0, 12, 1], cumulativeScores: [13, 0, 12, 1] }];
    const { container } = render(
      <StatsPanel strategies={['human', 'tactician', 'tactician', 'tactician']} playerNames={NAMES} lowScoreWins onReset={() => {}} handHistory={log} />,
    );
    const fold = container.querySelector('details');
    expect(fold?.open).toBe(false);
    expect(fold?.querySelector('summary')?.textContent).toMatch(/stats · 1 hand/i);
  });

  it('outside the wide column the trick list shows every trick', () => {
    const { hand } = playing(whist);
    const trick = (n: number) => ({
      winner: 0 as const,
      plays: ([0, 1, 2, 3] as const).map((seat) => ({ seat, card: hand.hands[seat][n]! })),
    });
    const state = { ...hand, completedTricks: Array.from({ length: 9 }, (_, i) => trick(i)) } as unknown as HandState;
    render(<TrickLog state={state} playerNames={NAMES} seats={[0, 1, 2, 3]} />);
    expect(screen.getByRole('region', { name: 'Tricks so far' }).querySelectorAll('tbody tr')).toHaveLength(9);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('every level but Beginner: the list is the last trick alone, under its own number', () => {
    const { hand } = playing(whist);
    const trick = (n: number) => ({
      winner: 0 as const,
      plays: ([0, 1, 2, 3] as const).map((seat) => ({ seat, card: hand.hands[seat][n]! })),
    });
    const state = { ...hand, completedTricks: Array.from({ length: 9 }, (_, i) => trick(i)) } as unknown as HandState;
    render(<TrickLog state={state} playerNames={NAMES} seats={[0, 1, 2, 3]} lastOnly />);
    expect(screen.queryByRole('region', { name: 'Tricks so far' })).toBeNull();
    const rows = screen.getByRole('region', { name: 'The last trick' }).querySelectorAll('tbody tr');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.querySelector('td')!.textContent).toBe('9');
    expect(screen.queryByRole('button')).toBeNull();
  });
});
