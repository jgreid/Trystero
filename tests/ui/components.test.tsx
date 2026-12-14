// React Testing Library harness — a first batch of component tests.
//
// The UI was previously covered only by Playwright e2e + manual testing; these
// render presentational components in jsdom and assert their DOM/ARIA output so
// unit-level regressions surface in `npm test`. The vitest config gives just
// `tests/ui/**` a jsdom environment (see vitest.config.ts).
import { describe, it, expect } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { LiveAnnouncer } from '../../src/ui/components/LiveAnnouncer.js';
import { SpeechBubble } from '../../src/ui/components/SpeechBubble.js';
import { PostHorn } from '../../src/ui/components/PostHorn.js';
import { AuctionLedger } from '../../src/ui/components/AuctionLedger.js';
import { DEFAULT_BRIDGE_SYSTEM } from '../../src/ui/data/bidCardSeats.js';
import { Table } from '../../src/ui/components/Table.js';
import { BotPanel } from '../../src/ui/components/BotPanel.js';
import { MatchBadge } from '../../src/ui/components/MatchBadge.js';
import { ScorePad } from '../../src/ui/components/ScorePad.js';
import { SuitPulse } from '../../src/ui/components/scoreboards.js';
import { SpadesBreakdown, SpadesColumns } from '../../src/ui/components/HandSummaryModal/SpadesBreakdown.js';
import type {
  Card,
  HandScoreResult,
  HandState,
  MatchState,
  SeatIndex,
} from '../../src/core/types.js';

describe('LiveAnnouncer', () => {
  it('exposes a polite, atomic status region carrying the message', () => {
    render(<LiveAnnouncer message="North wins the trick" />);
    const region = screen.getByRole('status');
    expect(region.getAttribute('aria-live')).toBe('polite');
    expect(region.getAttribute('aria-atomic')).toBe('true');
    expect(region.textContent).toBe('North wins the trick');
  });

  it('appends a zero-width space on odd nonces so a repeated message re-announces', () => {
    const msg = 'North wins the trick';
    const { rerender } = render(<LiveAnnouncer message={msg} nonce={0} />);
    // Even nonce: text is verbatim.
    expect(screen.getByRole('status').textContent).toBe(msg);
    // Odd nonce: a trailing ZWSP forces the text node to change so an identical
    // message is re-read by the screen reader (the round-1 a11y fix).
    rerender(<LiveAnnouncer message={msg} nonce={1} />);
    expect(screen.getByRole('status').textContent).toBe(`${msg}\u200B`);
  });

  it('stays empty (no stray ZWSP) when there is no message', () => {
    render(<LiveAnnouncer message="" nonce={1} />);
    expect(screen.getByRole('status').textContent).toBe('');
  });
});

describe('SpeechBubble', () => {
  it('renders the quoted line while the speech is fresh', () => {
    const { container } = render(<SpeechBubble speech={{ text: 'your lead', at: Date.now() }} />);
    expect(container.textContent).toContain('"your lead"');
  });

  it('renders no quoted line when there is no speech', () => {
    const { container } = render(<SpeechBubble speech={null} />);
    expect(container.textContent).not.toContain('"');
  });
});

describe('PostHorn', () => {
  it('honours the size prop and toggles the mute bar with `muted`', () => {
    const { container, rerender } = render(<PostHorn size={40} />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('width')).toBe('40');
    expect(svg?.getAttribute('height')).toBe('40');
    // Muted by default → the diagonal mute bar (a <rect>) is present.
    expect(container.querySelector('rect')).not.toBeNull();
    rerender(<PostHorn size={40} muted={false} />);
    expect(container.querySelector('rect')).toBeNull();
  });
});

describe('AuctionLedger compass labels', () => {
  // Regression: the ledger labelled each seat's column with a VIEWER-RELATIVE
  // compass (the viewer always 'S'). But Bridge vulnerability and scoring are
  // ABSOLUTE — seats {0,2} = N-S, {1,3} = E-W (VulnerabilityBadge, the engine's
  // declarerVulnerable resolution, vulnerabilityForBoard). For a viewer at seat
  // 1/2/3 (all of remote play, and hot-seat after handoff) the ledger named the
  // wrong pair, directly contradicting the vulnerability badge on the same
  // screen. The compass letter must be absolute regardless of viewerSeat.
  const names: readonly [string, string, string, string] = ['Sam', 'Wei', 'Nora', 'Eve'];
  const compassForSeatName = (name: string): string | null => {
    // Each column is `<div title={name}><span>{compass}</span></div>`: the name is the seat's on the felt, and a tooltip here.
    return screen.getByTitle(name).firstElementChild?.textContent ?? null;
  };

  it('labels seats by absolute compass (0=S,1=W,2=N,3=E) even for a seat-1 viewer', () => {
    render(
      <AuctionLedger
        calls={[]}
        dealer={0}
        viewerSeat={1 as SeatIndex}
        playerNames={names}
        contract={null}
        toCall={0 as SeatIndex}
        complete={false}
      />,
    );
    // Seat 1's own column must read 'W' (it is E-W), NOT 'S' — the pre-fix bug
    // told a seat-1 viewer they were the N-S pair.
    expect(compassForSeatName('Wei')).toContain('W');
    expect(compassForSeatName('Wei')).not.toContain('S');
    // Seat 0 is the dealer → 'S · D'; the rest follow the fixed mapping.
    expect(compassForSeatName('Sam')).toContain('S');
    expect(compassForSeatName('Nora')).toContain('N');
    expect(compassForSeatName('Eve')).toContain('E');
  });
});

describe('AuctionLedger call explanations', () => {
  const names: readonly [string, string, string, string] = ['Sam', 'Wei', 'Nora', 'Eve'];
  const calls = [
    { seat: 0 as SeatIndex, call: { kind: 'bid', level: 1, strain: 'notrump' } as const },
    { seat: 1 as SeatIndex, call: { kind: 'pass' } as const },
    { seat: 2 as SeatIndex, call: { kind: 'bid', level: 2, strain: 'clubs' } as const },
  ];

  it('explains the latest call, alerts Stayman, and explains a tapped call', async () => {
    render(
      <AuctionLedger calls={calls} dealer={0} viewerSeat={0 as SeatIndex} playerNames={names} contract={null} toCall={3 as SeatIndex} complete={false} />,
    );
    const stayman = await screen.findByRole('button', { name: /^N 2♣, alerted: Stayman/ });
    expect(stayman).toBeTruthy();
    expect(screen.getByText(/asks for a 4-card major/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^S 1NT: Balanced 15–17/ }));
    expect(screen.getByText(/— Balanced 15–17/)).toBeTruthy();
  });

  it('explains each side by its own system', async () => {
    render(
      <AuctionLedger
        calls={[{ seat: 0 as SeatIndex, call: { kind: 'bid', level: 1, strain: 'clubs' } }]}
        dealer={0}
        viewerSeat={0 as SeatIndex}
        playerNames={names}
        contract={null}
        toCall={1 as SeatIndex}
        complete={false}
        agreements={{ systems: ['forcingClub', 'sa'] }}
      />,
    );
    expect(await screen.findByRole('button', { name: /^S 1♣, alerted: Forcing 1♣/ })).toBeTruthy();
    // The panel says which pair plays what (a friend expected a forcing 1♣ and nothing on screen said otherwise).
    expect(screen.getByTestId('auction-systems').textContent).toBe('We: Forcing 1♣ · They: Standard American');
  });

  it('names the systems from the viewer\'s side, and the default for the player\'s pair is the Forcing 1♣', () => {
    expect(DEFAULT_BRIDGE_SYSTEM).toBe('forcingClub');
    render(
      <AuctionLedger calls={[]} dealer={0} viewerSeat={1 as SeatIndex} playerNames={names} contract={null} toCall={0 as SeatIndex} complete={false} agreements={{ systems: ['forcingClub', 'sa'] }} />,
    );
    expect(screen.getByTestId('auction-systems').textContent).toBe('We: Standard American · They: Forcing 1♣');
  });
});

describe('Table: "Show all hands (debug)"', () => {
  const card = (suit: Card['suit'], rank: number, id: string): Card => ({ suit, rank, id });
  const tableHand = (): HandState => ({
    handNumber: 1,
    dealer: 0 as SeatIndex,
    hands: [
      [card('clubs', 5, 'c5'), card('hearts', 10, 'h10')], // seat 0 (viewer)
      [card('spades', 2, 's2'), card('spades', 9, 's9')], // seat 1 (west)
      [card('diamonds', 14, 'd14'), card('clubs', 3, 'c3')], // seat 2 (north)
      [card('hearts', 7, 'h7'), card('diamonds', 4, 'd4')], // seat 3 (east)
    ],
    wonCards: [[], [], [], []],
    trump: { suit: 'spades', ineligible: null },
    breakStatus: {},
    completedTricks: [],
    bids: [null, null, null, null],
    phase: { kind: 'playing', trick: { leadSuit: null, plays: [] }, currentPlayer: 0, tricksPlayed: 0 },
  });

  const tableProps = (showAllHands: boolean) =>
    ({
      hand: tableHand(),
      gameId: 'spades' as const,
      playerNames: ['You', 'West', 'North', 'East'] as [string, string, string, string],
      scores: [0, 0, 0, 0] as [number, number, number, number],
      tricksWon: [0, 0, 0, 0] as [number, number, number, number],
      handCounts: [2, 2, 2, 2] as [number, number, number, number],
      lastTrick: null,
      resolvedTrick: null,
      trickHoldActive: false,
      dealer: 0 as SeatIndex,
      bids: [null, null, null, null],
      viewerSeat: 0 as SeatIndex,
      seats: ['human', 'tactician', 'tactician', 'tactician'] as [string, string, string, string],
      showAllHands,
      seatSpeech: [null, null, null, null],
    });

  it('reveals the three opponent hands face-up when enabled (not the viewer\'s)', () => {
    render(<Table {...tableProps(true)} />);
    // One revealed group per opponent seat (west/north/east) — never the viewer.
    const revealed = screen.getAllByRole('group', { name: /hand \(revealed\)/i });
    expect(revealed).toHaveLength(3);
  });

  it('reveals nothing when disabled (the pre-fix behaviour of the no-op toggle)', () => {
    render(<Table {...tableProps(false)} />);
    expect(screen.queryAllByRole('group', { name: /hand \(revealed\)/i })).toHaveLength(0);
  });
});

// ─── Score-display fixes (game-rules audit follow-up) ──────────────────────

describe('MatchBadge', () => {
  it('shows the current (1-based) hand number, not the completed-hand count', () => {
    // Regression: the badge used to read MatchState.handNumber (completed hands,
    // 0 during hand 1), so it sat one behind all match. It now takes the live
    // HandState.handNumber.
    const { container } = render(
      <MatchBadge
        handNumber={1}
        targetScore={100}
        lowScoreWins={false}
        currentHandSize={13}
        handSizeVaries={false}
      />,
    );
    const flat = container.textContent?.replace(/\s+/g, '') ?? '';
    expect(flat).toContain('hand1');
    expect(flat).not.toContain('hand0');
    expect(flat).toContain('target100');
  });
});

describe('SuitPulse', () => {
  it('uses 91 (ace = 1 point) as the per-suit denominator, not 104', () => {
    const fullSpades: Card[] = Array.from({ length: 13 }, (_, i) => ({
      suit: 'spades',
      rank: i + 2,
      id: `spades-${i + 2}`,
    })) as Card[];
    const state = {
      handNumber: 1,
      dealer: 0 as SeatIndex,
      hands: [fullSpades, [], [], []],
      bids: [null, null, null, null],
      trump: { suit: null, ineligible: null },
      breakStatus: { broken: false },
      wonCards: [[], [], [], []],
      completedTricks: [],
      phase: { kind: 'playing', currentPlayer: 0, trick: { leadSuit: null, plays: [] }, tricksPlayed: 0 },
    } as unknown as HandState;
    const { container } = render(<SuitPulse state={state} />);
    const text = container.textContent ?? '';
    // A whole suit still in hand is worth exactly 91, and the denominator reads 91.
    expect(text).toContain('/91');
    expect(text).not.toContain('/104');
    expect(text).toContain('91/91');
  });
});

describe('SpadesBreakdown', () => {
  const names = ['P1', 'P2', 'P3', 'P4'] as [string, string, string, string];
  const match = { aux: { bags: [2, 0] } } as unknown as MatchState;

  it('labels a set-with-failed-nil hand "set", not "made" (reads teamMade)', () => {
    // Team 0 (seats 0,2): contract bid 4, but a failed nil pushed TOTAL tricks
    // to 5. teamTricks(5) >= teamBid(4) would naively read "made"; the engine's
    // teamMade=false (contract tricks alone fell short) must win.
    const result = {
      handScores: [0, 0, 0, 0],
      breakdown: [
        { teamBid: 4, teamTricks: 5, teamMade: false, nil: true, nilBonus: -100 },
        { teamBid: 3, teamTricks: 8, teamMade: true },
        {},
        {},
      ],
    } as unknown as HandScoreResult;
    const { container } = render(<><SpadesColumns result={result} match={match} /><SpadesBreakdown result={result} playerNames={names} /></>);
    // Columns bid, took, bags; the first line is team 0's.
    const line = (n: number) => [...container.querySelectorAll('.t-tally-col')].map((col) => col.children[n]!.textContent);
    expect(line(1)).toEqual(['4', '5set', '2']);
    expect(line(2)).toEqual(['3', '8made', '0']);
    expect(screen.getByText(/nil failed: −100/)).toBeTruthy();
  });
});

describe('BotPanel: presence chip (remote mode)', () => {
  const base = {
    name: 'Seat 2',
    score: 0,
    handCount: 13,
    tricksWon: 0,
    isActive: false,
    isDealer: false,
    position: 'north' as const,
  };

  it('draws "away" and "bot", nothing for connected / empty / absent', () => {
    const { rerender } = render(<BotPanel {...base} presence="away" />);
    const away = screen.getByText('away');
    expect(away).toBeTruthy();
    expect(away.getAttribute('title')).toMatch(/waiting/);
    rerender(<BotPanel {...base} presence="bot" />);
    expect(screen.getByText('bot')).toBeTruthy();
    expect(screen.queryByText('away')).toBeNull();
    rerender(<BotPanel {...base} presence="connected" />);
    expect(screen.queryByText('bot')).toBeNull();
    rerender(<BotPanel {...base} presence="empty" />);
    expect(screen.queryByText('away')).toBeNull();
    rerender(<BotPanel {...base} />);
    expect(screen.queryByText('away')).toBeNull();
    expect(screen.queryByText('bot')).toBeNull();
  });

  it('the vertical panel draws it too', () => {
    render(<BotPanel {...base} position="west" presence="away" />);
    expect(screen.getByText('away')).toBeTruthy();
  });
});

describe('ScorePad (a row a side; Spades sandbags, ROADMAP 7)', () => {
  it('gives each pair its bags and score, warns near the penalty, keeps the rule in a tooltip and draws the distance to the target', () => {
    render(<ScorePad bags={[3, 9]} partnerships={[[0, 2], [1, 3]]} playerNames={['You', 'West', 'North', 'East']} scores={[250, 40, 250, 40]} viewerSeat={0} target={500} />);
    const pad = screen.getByRole('group', { name: 'Match score' });
    expect([...pad.querySelectorAll('tbody tr')].map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent))).toEqual([['You & North', '3', '250'], ['West & East', '9', '40']]);
    // The rule is a tooltip on the word, not a standing sentence.
    expect(pad.querySelector('[title="10 bags cost 100 points"]')?.textContent).toBe('Bags');
    expect(pad.querySelector('[title="West & East: 9 bags, 1 more cost 100"]')).not.toBeNull();
    expect(pad.querySelector('[title="You & North: 3 bags, 7 more cost 100"]')).not.toBeNull();
    // Half way to 500 is half a rule under the side's name.
    expect((pad.querySelector('tbody tr td span[aria-hidden]') as HTMLElement).style.width).toBe('50%');
    expect(pad.querySelector('thead')?.textContent).toContain('Score to 500');
  });
});

describe('ScoreLine (the match so far, a line a side)', () => {
  it('draws nothing until two hands are in, then a line a side from zero and says the scores', async () => {
    const { default: ScoreLine } = await import('../../src/ui/components/ScoreLine.js');
    const sides = [[0, 2], [1, 3]] as const;
    const names = ['You', 'West', 'North', 'East'];
    const { container, rerender } = render(<ScoreLine history={[[60, -20, 60, -20]]} sides={sides} playerNames={names} viewerSeat={0} />);
    expect(container.querySelector('svg')).toBeNull();
    rerender(<ScoreLine history={[[60, -20, 60, -20], [130, 40, 130, 40]]} sides={sides} playerNames={names} viewerSeat={0} />);
    const chart = screen.getByRole('img', { name: 'Score after each hand: You & North 60, 130; West & East -20, 40' });
    const lines = [...chart.querySelectorAll('polyline')].map((l) => l.getAttribute('points'));
    // Scale: the top is 130 (y 0); each line starts at nothing (y 130).
    expect(lines).toEqual(['0,130 1,70 2,0', '0,130 1,150 2,90']);
  });
});
