// React Testing Library harness — a first batch of component tests.
//
// The UI was previously covered only by Playwright e2e + manual testing; these
// render presentational components in jsdom and assert their DOM/ARIA output so
// unit-level regressions surface in `npm test`. The vitest config gives just
// `tests/ui/**` a jsdom environment (see vitest.config.ts).
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import './setup.js';
import { LiveAnnouncer } from '../../src/ui/components/LiveAnnouncer.js';
import { SpeechBubble } from '../../src/ui/components/SpeechBubble.js';
import { ShortcutsHint } from '../../src/ui/components/ShortcutsHint.js';
import { PostHorn } from '../../src/ui/components/PostHorn.js';
import { AuctionLedger } from '../../src/ui/components/AuctionLedger.js';
import { Table } from '../../src/ui/components/Table.js';
import type { Card, HandState, SeatIndex } from '../../src/core/types.js';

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

describe('ShortcutsHint', () => {
  it('lists the picker / settings / close key hints in order', () => {
    const { container } = render(<ShortcutsHint />);
    const keys = [...container.querySelectorAll('kbd')].map((k) => k.textContent);
    expect(keys).toEqual(['?', ',', 'esc']);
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
    // Each column is `<span>{compass}</span><span title={name}>{name}</span>`.
    const nameSpan = screen.getByTitle(name);
    return nameSpan.previousElementSibling?.textContent ?? null;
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
