// V3_HARDENING_PLAN E10: the pieces App and RemoteApp now share — the trick
// announcer, the score sidebar, the pickers and the action dock, the Bridge
// dummy (drawn in its own seat on the felt), the header, and the per-seat tallies.

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { useTrickAnnouncer } from '../../src/ui/hooks/useTrickAnnouncer.js';
import { Sidebar } from '../../src/ui/components/Sidebar.js';
import { ActionDock, PhasePickers } from '../../src/ui/components/ActionDock.js';
import { BidPicker } from '../../src/ui/components/BidPicker.js';
import { Header, HeaderButton } from '../../src/ui/components/Header.js';
import { Table } from '../../src/ui/components/Table.js';
import { handCountsBySeat, passReceiverName, tricksWonBySeat } from '../../src/ui/data/tableCounts.js';
import { runBotRequest } from '../../src/ui/workers/botProtocol.js';
import { applyMove, dealHand, makeMatch } from '../../src/core/engine.js';
import { bridge, hearts, ohHell, spades, whist } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import type { CompletedTrick, GameDef, HandState, SeatIndex } from '../../src/core/types.js';
import { TrickArea } from '../../src/ui/components/TrickArea.js';

const NAMES = ['You', 'West', 'North', 'East'] as const;

function actor(state: HandState): SeatIndex {
  if (state.phase.kind === 'auction') return state.phase.toCall;
  if (state.phase.kind === 'bidding') return state.phase.bidder;
  if (state.phase.kind === 'playing') return state.phase.currentPlayer;
  throw new Error(`no single actor in ${state.phase.kind}`);
}

/** Let the Tactician play `def` from `state` until `done` holds. */
function playUntil(def: GameDef, state: HandState, done: (s: HandState) => boolean): HandState {
  let s = state;
  for (let i = 0; i < 200 && !done(s); i++) {
    const r = runBotRequest({ id: 0, strategyId: 'tactician', defId: def.id, state: s, seat: actor(s), rngState: i });
    if (!r.ok || !r.move) throw new Error('bot stalled');
    s = applyMove(def, s, r.move);
  }
  return s;
}

/** A Bridge hand just after the opening lead: the dummy is face-up and on turn. */
function bridgeAfterLead(): HandState {
  const dealt = dealHand(bridge, makeMatch(bridge), mulberry32(4));
  return playUntil(bridge, dealt, (s) => s.phase.kind === 'playing' && s.exposedSeat != null);
}

describe('useTrickAnnouncer', () => {
  it('announces each trick winner and phase change, never a trick won before mount', () => {
    let hand = dealHand(whist, makeMatch(whist), mulberry32(1));
    hand = playUntil(whist, hand, (s) => s.completedTricks.length === 1);
    const { result, rerender } = renderHook(({ h }) => useTrickAnnouncer(h, NAMES), { initialProps: { h: hand } });
    expect(result.current).toEqual({ text: '', seq: 0 });
    hand = playUntil(whist, hand, (s) => s.completedTricks.length === 2);
    rerender({ h: hand });
    const winner = hand.completedTricks.at(-1)!.winner;
    expect(result.current).toEqual({ text: `${NAMES[winner]} wins the trick.`, seq: 1 });
    // The same seat winning again still re-announces: the nonce moves.
    hand = playUntil(whist, hand, (s) => s.completedTricks.length === 3);
    rerender({ h: hand });
    expect(result.current.seq).toBe(2);
    hand = playUntil(whist, hand, (s) => s.phase.kind === 'scoring');
    rerender({ h: hand });
    expect(result.current.text).toBe('Hand complete.');
  });
});

describe('Sidebar', () => {
  it('shows the game\'s scoreboard and the match badge, and its children', () => {
    const hand = dealHand(hearts, makeMatch(hearts), mulberry32(2));
    render(
      <Sidebar def={hearts} gameId="hearts" hand={hand} match={makeMatch(hearts)} playerNames={NAMES} viewerSeat={0} className="x">
        <p>extra panel</p>
      </Sidebar>,
    );
    expect(screen.queryByLabelText('Auction record')).toBeNull();
    expect(screen.getByText('extra panel')).toBeTruthy();
    expect(screen.getByText('target')).toBeTruthy(); // the match badge
  });

  it('shows the Bridge auction record once there are calls', () => {
    const hand = bridgeAfterLead();
    render(<Sidebar def={bridge} gameId="bridge" hand={hand} match={makeMatch(bridge)} playerNames={NAMES} viewerSeat={0} className="x" />);
    expect(screen.getByLabelText('Auction record')).toBeTruthy();
  });

  it('Beginner: lists the tricks played so far, one row a trick, once a trick is complete; other levels show the last trick alone', async () => {
    const dealt = dealHand(whist, makeMatch(whist), mulberry32(2));
    const { unmount } = render(<Sidebar def={whist} gameId="whist" hand={dealt} match={makeMatch(whist)} playerNames={NAMES} viewerSeat={0} className="x" />);
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByLabelText('Tricks so far')).toBeNull();
    unmount();
    const hand = playUntil(whist, dealt, (s) => s.completedTricks.length === 2);
    const beginner = render(<Sidebar def={whist} gameId="whist" hand={hand} match={makeMatch(whist)} playerNames={NAMES} viewerSeat={0} className="x" aids />);
    const log = await screen.findByLabelText('Tricks so far');
    expect(log.querySelectorAll('tbody tr').length).toBe(2);
    expect(log.textContent).toContain('(won)');
    beginner.unmount();
    render(<Sidebar def={whist} gameId="whist" hand={hand} match={makeMatch(whist)} playerNames={NAMES} viewerSeat={0} className="x" />);
    const last = await screen.findByLabelText('The last trick');
    expect(last.querySelectorAll('tbody tr').length).toBe(1);
    expect(screen.queryByLabelText('Tricks so far')).toBeNull();
  });

  it('shows the Spades sandbag counter from the deal (zeros before the first hand is scored) and the accumulator after', () => {
    const hand = dealHand(spades, makeMatch(spades), mulberry32(4));
    const { unmount } = render(<Sidebar def={spades} gameId="spades" hand={hand} match={makeMatch(spades)} playerNames={NAMES} viewerSeat={0} className="x" />);
    // One row a side: the side, its bags, its score.
    const rows = () => [...screen.getByRole('group', { name: 'Match score' }).querySelectorAll('tbody tr')].map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent));
    expect(rows()).toEqual([['You & North', '0', '0'], ['West & East', '0', '0']]);
    unmount();
    const match = { ...makeMatch(spades), aux: { bags: [4, 11] } };
    render(<Sidebar def={spades} gameId="spades" hand={hand} match={match} playerNames={NAMES} viewerSeat={0} className="x" />);
    expect(rows()).toEqual([['You & North', '4', '0'], ['West & East', '11', '0']]);
  });

  it('shows no vulnerability box for a game without vulnerability, though a remote hand always carries the field', () => {
    // The wire sends `vulnerability` for every game (NOT_VULNERABLE where the
    // engine stamped none), so a remote Spades table read "Vulnerable: None".
    const hand = { ...dealHand(spades, makeMatch(spades), mulberry32(4)), vulnerability: { ns: false, ew: false } };
    render(<Sidebar def={spades} gameId="spades" hand={hand} match={makeMatch(spades)} playerNames={NAMES} viewerSeat={0} className="x" />);
    expect(screen.queryByText('Vulnerable')).toBeNull();
  });

  it('shows no sandbag column for a game without sandbags', () => {
    const hand = dealHand(whist, makeMatch(whist), mulberry32(4));
    render(<Sidebar def={whist} gameId="whist" hand={hand} match={makeMatch(whist)} playerNames={NAMES} viewerSeat={0} className="x" />);
    expect(screen.queryByText('Bags')).toBeNull();
  });
});

describe('PhasePickers', () => {
  it('states what the bids so far add up to, the one figure no seat carries', () => {
    const dealt = dealHand(ohHell, makeMatch(ohHell), mulberry32(3));
    const seat = actor(dealt);
    const bids = dealt.bids.map((_, i) => (i === seat ? null : i === (seat + 1) % 4 ? 0 : 1));
    const hand = { ...dealt, bids } as unknown as typeof dealt;
    const { container } = render(<PhasePickers def={ohHell} hand={hand} viewerSeat={seat} playerNames={NAMES} bidding calling={false} onBid={() => {}} onCall={() => {}} />);
    expect(container.textContent).toMatch(new RegExp(`Bids so far add up to 2 of ${dealt.hands[seat].length} tricks`));
  });

  it('tells the dealer the sum and the barred bid in one short line', () => {
    const { container } = render(<BidPicker maxBid={10} hookForbidden={6} spoken={{ sum: 4, of: 10 }} onPick={() => {}} />);
    expect(container.textContent).toContain('Bids add up to 4 of 10, so you may not bid 6');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Bid 6 (forbidden by hook rule)' }).disabled).toBe(true);
  });

  it('labels the pick for the one human, and names the seat in hot-seat', () => {
    const hand = dealHand(ohHell, makeMatch(ohHell), mulberry32(3));
    const seat = actor(hand);
    const onBid = vi.fn();
    const names = NAMES.map((n, i) => (i === seat ? 'You' : n)) as unknown as typeof NAMES;
    const { unmount } = render(
      <PhasePickers def={ohHell} hand={hand} viewerSeat={seat} playerNames={names} bidding calling={false} onBid={onBid} onCall={() => {}} />,
    );
    // The goal bar says "Your bid": the tray does not say it again.
    expect(screen.queryByText('Your bid')).toBeNull();
    // No bid made yet: no total to state.
    expect(screen.queryByText(/Bids so far/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Bid 1' }));
    expect(onBid).toHaveBeenCalledWith(1);
    unmount();
    const hotSeat = NAMES.map((n, i) => (i === seat ? 'P2' : n)) as unknown as typeof NAMES;
    render(<PhasePickers def={ohHell} hand={hand} viewerSeat={seat} playerNames={hotSeat} bidding calling={false} onBid={onBid} onCall={() => {}} />);
    expect(screen.getByText('P2 bids')).toBeTruthy();
  });
});

describe('the Bridge dummy, in its own seat', () => {
  const hand = bridgeAfterLead();
  const contract = hand.contract!;
  const zeros = [0, 0, 0, 0] as const;
  type Seats = readonly [string, string, string, string];
  const table = (viewerSeat: SeatIndex, onPlay: (c: unknown) => void = () => {}, local: { readonly seats: Seats } | null = null) =>
    render(
      <Table
        hand={hand}
        gameId="bridge"
        playerNames={NAMES}
        scores={zeros}
        tricksWon={zeros}
        handCounts={handCountsBySeat(hand) as readonly [number, number, number, number]}
        lastTrick={null}
        resolvedTrick={null}
        trickHoldActive={false}
        dealer={hand.dealer}
        bids={hand.bids}
        viewerSeat={viewerSeat}
        seats={local?.seats ?? ['human', 'tactician', 'tactician', 'tactician']}
        showAllHands={false}
        seatSpeech={[null, null, null, null]}
        dummyPlay={{ def: bridge, enabled: true, onPlay, ...(local ? { peek: true } : {}) }}
      />,
    );
  const dock = (viewerSeat: SeatIndex, extra: Partial<Parameters<typeof ActionDock>[0]> = {}) =>
    render(
      <ActionDock
        def={bridge}
        hand={hand}
        viewerSeat={viewerSeat}
        playerNames={NAMES}
        passing={false}
        onPass={() => {}}
        canPlay={false}
        onPlay={() => {}}
        {...extra}
      />,
    );

  it('the declarer sees the dummy across the table (north) and plays it on the dummy\'s turn', () => {
    const onPlay = vi.fn();
    const { container } = table(contract.declarer, onPlay);
    const dummy = screen.getByRole('group', { name: /^Dummy hand/ });
    expect(container.querySelector('.t-felt-north')!.contains(dummy)).toBe(true);
    const playable = within(dummy).getAllByRole('button').filter((b) => !(b as HTMLButtonElement).disabled);
    expect(playable.length).toBeGreaterThan(0);
    fireEvent.click(playable[0]!);
    expect(onPlay).toHaveBeenCalledTimes(1);
  });

  it('a defender sees the dummy face-up in its seat but cannot play it', () => {
    const defender = ((contract.declarer + 1) % 4) as SeatIndex; // the dummy is this seat's left
    const { container } = table(defender);
    const dummy = screen.getByRole('group', { name: /^Dummy hand/ });
    expect(container.querySelector('.t-felt-west')!.contains(dummy)).toBe(true);
    expect(within(dummy).queryAllByRole('button').every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
    expect(dummy.getAttribute('aria-label')).toMatch(/: 13 cards$/); // face-up, all thirteen
    expect(within(dummy).getAllByRole('button')).toHaveLength(13);
  });

  it('is no longer drawn in the dock above the viewer\'s hand', () => {
    dock(contract.declarer, { canPlay: true });
    expect(screen.queryByRole('group', { name: /^Dummy hand/ })).toBeNull();
    expect(screen.getByRole('group', { name: /^Your hand/ })).toBeTruthy();
  });

  it('the dummy sees only its own fan; at a local table a bot declarer\'s cards lie face up in the declarer\'s seat', () => {
    // No peek asked for (a remote table, where the declarer's cards are not known).
    const t = table(contract.dummy);
    expect(screen.queryByRole('group', { name: /^Dummy hand/ })).toBeNull();
    expect(screen.queryByRole('group', { name: /^Declarer hand/ })).toBeNull();
    t.unmount();
    const d = dock(contract.dummy);
    expect(screen.getAllByRole('group')).toHaveLength(1); // the viewer's own hand and no second one above it
    expect(screen.getByRole('group', { name: /^Your hand/ })).toBeTruthy();
    d.unmount();
    // A local table with a bot declarer: the partner's cards are across the table, read-only.
    const bots = ['tactician', 'tactician', 'tactician', 'tactician'] as const;
    const local = table(contract.dummy, () => {}, { seats: bots });
    const peek = screen.getByRole('group', { name: /^Declarer hand/ });
    expect(local.container.querySelector('.t-felt-north')!.contains(peek)).toBe(true);
    expect(within(peek).getAllByRole('button').every((b) => (b as HTMLButtonElement).disabled)).toBe(true);
    local.unmount();
    // A human declarer's cards are theirs alone.
    table(contract.dummy, () => {}, { seats: bots.map((s, i) => (i === contract.declarer ? 'human' : s)) as unknown as typeof bots });
    expect(screen.queryByRole('group', { name: /^Declarer hand/ })).toBeNull();
  });
});

describe('ActionDock: the pass', () => {
  it('keeps the pass picker mounted but inert while the connection is down', async () => {
    const hand = dealHand(hearts, makeMatch(hearts), mulberry32(2));
    const { container } = render(
      <ActionDock def={hearts} hand={hand} viewerSeat={0} playerNames={NAMES} live={false} passing onPass={() => {}} canPlay={false} onPlay={() => {}} />,
    );
    // The picker is its own chunk (ActionDock loads it when a hand first asks for a pass), so it is awaited.
    const picker = await screen.findByRole('group', { name: /^Pass \d cards/ });
    expect(picker.closest('[inert]')).not.toBeNull();
    expect(container.querySelector('[aria-disabled="true"]')).not.toBeNull();
  });
});

describe('Header', () => {
  it('shows the title, the game and whatever buttons the app passes', () => {
    const onClick = vi.fn();
    render(
      <Header gameName="Whist" title="Trystero · Remote">
        <HeaderButton onClick={onClick}>Back to local</HeaderButton>
      </Header>,
    );
    expect(screen.getByRole('heading', { name: 'Trystero · Remote' })).toBeTruthy();
    // The dot is its own span (the Ledger look's title block drops it), so the words are read off the banner.
    expect(screen.getByRole('banner').textContent).toContain('· Whist');
    fireEvent.click(screen.getByRole('button', { name: 'Back to local' }));
    expect(onClick).toHaveBeenCalled();
  });
});

describe('tableCounts', () => {
  it('tallies tricks and cards per seat, and names the pass receiver', () => {
    const dealt = dealHand(hearts, makeMatch(hearts), mulberry32(2));
    expect(handCountsBySeat(dealt)).toEqual([13, 13, 13, 13]);
    expect(tricksWonBySeat(dealt)).toEqual([0, 0, 0, 0]);
    expect(passReceiverName(dealt, NAMES, 0)).toBe('West'); // hand 1 passes left
    const w = dealHand(whist, makeMatch(whist), mulberry32(1));
    expect(passReceiverName(w, NAMES, 0)).toBe('—');
  });
});

describe('TrickArea: the resolved trick', () => {
  // The result used to be a headline across the top of the felt, under the
  // north card (smoke test 2026-12-08); it is now the winning card's label.
  const trick: CompletedTrick = {
    leadSuit: 'hearts',
    trumpSuit: 'spades',
    winner: 2,
    plays: [
      { seat: 0, card: { id: 'h9', suit: 'hearts', rank: 9 } },
      { seat: 1, card: { id: 'hK', suit: 'hearts', rank: 13 } },
      { seat: 2, card: { id: 's2', suit: 'spades', rank: 2 } },
      { seat: 3, card: { id: 'h3', suit: 'hearts', rank: 3 } },
    ],
  } as CompletedTrick;

  it('says who won and why under the winning card, with no headline', () => {
    render(<TrickArea trick={{ leadSuit: null, plays: [] }} trumpSuit="spades" lastTrick={trick} resolved={trick} playerNames={NAMES} />);
    expect(screen.getByTestId('trick-result').textContent).toBe('Wins · trump');
    expect(screen.queryByText(/takes the trick/)).toBeNull();
    expect(screen.getAllByTestId('trick-card')).toHaveLength(4);
  });

  it('names the high card of the suit led when no trump was played', () => {
    const plain = { ...trick, winner: 1 as const, plays: trick.plays.map((p) => (p.seat === 2 ? { seat: 2 as const, card: { id: 'h4', suit: 'hearts', rank: 4 } } : p)) } as CompletedTrick;
    render(<TrickArea trick={{ leadSuit: null, plays: [] }} trumpSuit="spades" lastTrick={plain} resolved={plain} playerNames={NAMES} />);
    expect(screen.getByTestId('trick-result').textContent).toBe('Wins · high card');
  });
});

// Each number once (docs/DESIGN_ETHOS.md, the 2026-12-10 clutter pass): what
// the goal bar says, the felt and the score column do not say again, and a
// figure lives either at the seat or in the column's table, by look.
describe('each number once', () => {
  const zeros = [0, 0, 0, 0] as const;
  const tableFor = (gameId: 'bridge' | 'spades', hand: HandState) =>
    render(
      <Table
        hand={hand}
        gameId={gameId}
        playerNames={NAMES}
        scores={zeros}
        tricksWon={tricksWonBySeat(hand) as readonly [number, number, number, number]}
        handCounts={handCountsBySeat(hand) as readonly [number, number, number, number]}
        lastTrick={null}
        resolvedTrick={null}
        trickHoldActive={false}
        dealer={hand.dealer}
        bids={hand.bids}
        viewerSeat={0}
        seats={['human', 'tactician', 'tactician', 'tactician']}
        showAllHands={false}
        seatSpeech={[null, null, null, null]}
        bidCards={{ label: () => 'SA', open: () => {} }}
      />,
    );

  it('Bridge in play: no seat counts its own tricks, the felt does not repeat the turn, and the bid cards have left the plates', () => {
    const { container } = tableFor('bridge', bridgeAfterLead());
    const felt = container.querySelector('.t-felt')!;
    expect(within(felt as HTMLElement).queryByText(/^\d+ tricks?$/)).toBeNull();
    expect(within(felt as HTMLElement).queryByText(/leads$|is playing…$|^Your turn$/)).toBeNull();
    expect(screen.queryByRole('button', { name: /bid card/ })).toBeNull();
    expect(container.querySelector('.t-cards-left')).toBeNull();
    // The turn is said once, by the goal bar.
    expect(within(screen.getByTestId('goal-bar')).getAllByRole('status').length).toBeGreaterThan(0);
  });

  it('Bridge in the auction: every seat offers its bid card', () => {
    tableFor('bridge', dealHand(bridge, makeMatch(bridge), mulberry32(4)));
    expect(screen.getAllByRole('button', { name: /bid card: SA$/ }).length).toBe(4);
  });

  it('Spades: bids and tricks stand at the seats, so the column marks those cells as the seats’ (and keeps a Bid column for the Ledger look)', () => {
    const hand = dealHand(spades, makeMatch(spades), mulberry32(4));
    const { container } = render(<Sidebar def={spades} gameId="spades" hand={hand} match={makeMatch(spades)} playerNames={NAMES} viewerSeat={0} className="" />);
    const head = [...container.querySelectorAll('.t-scores th')].map((th) => `${th.textContent}:${th.className.includes('t-at-seat')}`);
    // No Score column: two sides have two scores, and the score pad has a row for each.
    expect(head).toEqual(['Player:false', 'Bid:true', 'Tricks:true']);
    expect(container.querySelector('.t-scores')!.textContent).not.toMatch(/trump/i); // trump is the goal bar's
  });

  it('Whist: partners count together, so the column is where each seat’s tricks are', () => {
    const hand = dealHand(whist, makeMatch(whist), mulberry32(4));
    const { container } = render(<Sidebar def={whist} gameId="whist" hand={hand} match={makeMatch(whist)} playerNames={NAMES} viewerSeat={0} className="" />);
    expect(container.querySelector('.t-scores .t-at-seat')).toBeNull();
  });

  it('Bridge: the column has one line for the match score, a side each', () => {
    const hand = bridgeAfterLead();
    render(<Sidebar def={bridge} gameId="bridge" hand={hand} match={makeMatch(bridge)} playerNames={NAMES} viewerSeat={0} className="" />);
    const pad = screen.getByRole('group', { name: 'Match score' });
    expect([...pad.querySelectorAll('tbody tr')].map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent))).toEqual([['You & North', '0'], ['West & East', '0']]);
    // Bridge has no sandbags: no Bags column.
    expect(pad.textContent).not.toContain('Bags');
  });
});
