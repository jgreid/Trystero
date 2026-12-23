// The post-mortem on a daily board (src/ui/data/handCompare.ts,
// components/HandCompare.tsx): a finished hand's record plays back to the same
// hand; a record that does not fit the deal is refused; two plays of one deal
// part where their first different call or card is, and the sentences say so
// from the reader's chair; the IMPs between two tables go to whoever scored
// more; and the dialog shows both tables with the parting ringed at each.
// The deals are the daily board's own, so every date is another seed: the
// properties are checked on several.

import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { applyMove } from '../../src/core/engine.js';
import type { Call, Card, HandState, SeatIndex } from '../../src/core/types.js';
import { bridge } from '../../src/games/bridge.js';
import { dailyDeal } from '../../src/ui/data/dailyBoard.js';
import { callsOf, compareHands, partingWords, playsOf, recordOf, replayRecord, swingImps, swingWords } from '../../src/ui/data/handCompare.js';
import { HandCompare } from '../../src/ui/components/HandCompare.js';

const PASS: Call = { kind: 'pass' };
const NAMES = ['You', 'Pig Bodine', 'Oedipa Maas', 'Tyrone Slothrop'] as const;

/** Bid the calls given (then passes), and play each trick's cards by `pick` from the legal ones. */
function playOut(dealt: HandState, opening: readonly Call[], pick: (legal: readonly Card[], turn: number, seat: SeatIndex) => Card): HandState {
  let hand = dealt;
  let i = 0;
  while (hand.phase.kind === 'auction') {
    hand = applyMove(bridge, hand, { kind: 'call', seat: hand.phase.toCall, call: opening[i++] ?? PASS });
  }
  let turn = 0;
  while (hand.phase.kind === 'playing') {
    const seat = hand.phase.currentPlayer;
    hand = applyMove(bridge, hand, { kind: 'play', seat, card: pick(bridge.legalMoves(hand, seat), turn++, seat) });
  }
  return hand;
}
const first = (legal: readonly Card[]) => legal[0]!;
const ONE_NT: Call = { kind: 'bid', level: 1, strain: 'notrump' };
const DAYS = ['2026-12-05', '2026-12-09', '2026-12-23', '2027-01-14'];

describe('a hand record against its deal', () => {
  it('plays back to the hand it was taken from', () => {
    for (const day of DAYS) {
      const dealt = dailyDeal(day).hand;
      const played = playOut(dealt, [ONE_NT], (legal, turn) => legal[turn % legal.length]!);
      expect(played.phase.kind).toBe('scoring');
      const record = recordOf(played)!;
      expect(record.length).toBeLessThan(300);
      const again = replayRecord(bridge, dealt, record)!;
      expect(callsOf(again)).toEqual(callsOf(played));
      expect(playsOf(again)).toEqual(playsOf(played));
      expect(again.phase).toEqual(played.phase);
    }
  });

  it('holds a passed-out board', () => {
    const dealt = dailyDeal(DAYS[0]!).hand;
    const out = playOut(dealt, [], first);
    expect(recordOf(out)).toBe('PPPP|');
    expect(replayRecord(bridge, dealt, 'PPPP|')!.phase.kind).toBe('scoring');
  });

  it('refuses a record that does not fit the deal', () => {
    const dealt = dailyDeal(DAYS[0]!).hand;
    const record = recordOf(playOut(dealt, [ONE_NT], first))!;
    // Another day's cards: the same record leads a card its seat does not hold, or revokes.
    expect(DAYS.slice(1).every((d) => replayRecord(bridge, dailyDeal(d).hand, record) === null)).toBe(true);
    // An insufficient bid, a card before the auction is over, a card played twice, and not a record at all.
    expect(replayRecord(bridge, dealt, '2N1NPPP|')).toBeNull();
    expect(replayRecord(bridge, dealt, '1NP|AS')).toBeNull();
    const [auction, cards] = record.split('|') as [string, string];
    expect(replayRecord(bridge, dealt, `${auction}|${cards.slice(0, 2)}${cards.slice(0, 2)}`)).toBeNull();
    expect(replayRecord(bridge, dealt, 'nonsense')).toBeNull();
  });
});

describe('where two plays part', () => {
  const dealt = dailyDeal(DAYS[1]!).hand;
  const dealer = dealt.dealer;

  it('finds nothing between a hand and itself', () => {
    const a = playOut(dealt, [ONE_NT], first);
    const c = compareHands(a, replayRecord(bridge, dealt, recordOf(a)!)!);
    expect(c).toEqual({ auction: null, play: null, sameDeclarer: true });
    expect(partingWords(c, a, 0, NAMES, 'Riva')).toEqual(['You and Riva bid it and played it the same, card for card.']);
  });

  it('names the first different call, and whose it was', () => {
    const a = playOut(dealt, [ONE_NT], first);
    const b = playOut(dealt, [{ kind: 'bid', level: 1, strain: 'spades' }], first);
    const c = compareHands(a, b);
    expect(c.auction).toMatchObject({ index: 0, seat: dealer });
    expect(c.sameDeclarer).toBe(false);
    expect(c.play).toBeNull();
    const words = partingWords(c, a, dealer, NAMES, 'Riva');
    expect(words).toEqual(['You bid 1NT where Riva bid 1♠.']);
    // The same call seen from another chair is a regular's, named, at each table.
    const other = ((dealer + 1) % 4) as SeatIndex;
    expect(partingWords(c, a, other, NAMES, 'Chris')[0]).toBe(`${NAMES[dealer]} bid 1NT at your table and bid 1♠ at Chris’.`);
  });

  it('names the first different card, its trick, and whether it was led', () => {
    const a = playOut(dealt, [ONE_NT], first);
    // The same until the sixth card (trick 2, second to play), where this table plays its last legal card.
    let changed: SeatIndex | null = null;
    const b = playOut(dealt, [ONE_NT], (legal, turn, seat) => {
      if (turn >= 5 && changed === null && legal.length > 1) {
        changed = seat;
        return legal.at(-1)!;
      }
      return legal[0]!;
    });
    const c = compareHands(a, b);
    expect(c.auction).toBeNull();
    expect(c.sameDeclarer).toBe(true);
    expect(c.play).not.toBeNull();
    const p = c.play!;
    expect(p.index).toBeGreaterThanOrEqual(5);
    expect(p.trick).toBe(Math.floor(p.index / 4) + 1);
    expect(p.lead).toBe(p.index % 4 === 0);
    expect(p.seat).toBe(changed);
    expect(playsOf(a)[p.index]!.card).toEqual(p.mine);
    expect(playsOf(b)[p.index]!.card).toEqual(p.theirs);
    const [line] = partingWords(c, a, p.seat, NAMES, 'Riva');
    expect(line).toMatch(new RegExp(`^Trick ${p.trick}: you (led|played) [♠♥♦♣]\\S+ where Riva (led|played) [♠♥♦♣]\\S+\\.$`));
    // Declarer reads a card from the table's dummy as their own.
    const declarer = a.contract!.declarer;
    const dummy = a.contract!.dummy;
    const fromDummy = partingWords({ ...c, play: { ...p, seat: dummy } }, a, declarer, NAMES, 'Riva')[0]!;
    expect(fromDummy).toContain('from dummy where Riva');
  });

  it('scores the board between two tables in whole IMPs', () => {
    expect(swingImps(620, 620)).toBe(0);
    expect(swingImps(620, 170)).toBe(10);
    expect(swingImps(-100, 620)).toBe(-12);
    expect(swingImps(110, 90)).toBe(1);
    expect(swingWords(10, 'Riva')).toBe('You gained 10 IMPs on Riva');
    expect(swingWords(-1, 'Riva')).toBe('Riva gained 1 IMP on you');
    expect(swingWords(0, 'Riva')).toBe('A flat board between you and Riva');
  });
});

describe('HandCompare', () => {
  const dealt = dailyDeal(DAYS[2]!).hand;
  const mineHand = playOut(dealt, [ONE_NT], first);
  const theirHand = playOut(dealt, [ONE_NT], (legal, turn) => (turn === 0 ? legal.at(-1)! : legal[0]!));
  const side = (name: string, hand: HandState, nsScore: number) => ({ name, played: '1NT by S =', nsScore, figure: '+1 IMP', play: recordOf(hand) });
  const base = { def: bridge, dealt, title: 'Daily board #19', viewer: 0 as SeatIndex, names: NAMES, onClose: () => {} };

  it('shows both tables, the swing, and rings the parting card at each', () => {
    render(<HandCompare {...base} mine={side('You', mineHand, 90)} theirs={side('Riva', theirHand, -50)} />);
    const dialog = screen.getByRole('dialog', { name: 'You and Riva: Daily board #19' });
    expect(within(dialog).getByText('You gained 4 IMPs on Riva')).toBeTruthy();
    expect(within(dialog).getByText(/^Trick 1: .* led /)).toBeTruthy();
    const yours = within(dialog).getByRole('region', { name: 'Your table' });
    const theirs = within(dialog).getByRole('region', { name: 'Riva’s table' });
    for (const table of [yours, theirs]) {
      // A heading row and thirteen tricks.
      expect(within(table).getAllByRole('row').length).toBe(14);
      expect(table.querySelectorAll('[data-parting="card"]').length).toBe(1);
    }
    // Both tables bid alike: one auction, and no call ringed.
    expect(within(dialog).getByText('The auction, the same at both tables')).toBeTruthy();
    expect(dialog.querySelectorAll('[data-parting="call"]').length).toBe(0);
    expect(yours.querySelector('[data-parting="card"]')!.textContent).not.toBe(theirs.querySelector('[data-parting="card"]')!.textContent);
  });

  it('shows a friend’s table alone when the reader’s play was not kept, and says so when theirs cannot be read', () => {
    const view = render(<HandCompare {...base} mine={{ ...side('You', mineHand, 90), play: null }} theirs={side('Riva', theirHand, -50)} />);
    expect(screen.getByText(/Your own play of this board was not kept/)).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Your table' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Riva’s table' })).toBeTruthy();
    view.unmount();
  });

  it('shows each table’s auction, the parting call ringed, when the two bid differently', () => {
    const passedOut = playOut(dealt, [], first);
    render(<HandCompare {...base} mine={side('You', mineHand, 90)} theirs={{ ...side('Riva', passedOut, 0), played: 'Passed out' }} />);
    const dialog = screen.getByRole('dialog', { name: 'You and Riva: Daily board #19' });
    expect(within(dialog).getByText('Your auction')).toBeTruthy();
    expect(within(dialog).getByText('Riva’s auction')).toBeTruthy();
    expect([...dialog.querySelectorAll('[data-parting="call"]')].map((e) => e.textContent)).toEqual(['1NT', 'Pass']);
    // A passed-out table has no tricks to show.
    expect(within(screen.getByRole('region', { name: 'Riva’s table' })).queryAllByRole('row')).toHaveLength(0);
  });

  it('says a friend’s play could not be read when it does not fit the deal', () => {
    render(<HandCompare {...base} mine={side('You', mineHand, 90)} theirs={{ ...side('Riva', theirHand, -50), play: '1NPPP|ASAS' }} />);
    expect(screen.getByText('Riva’s play of this board could not be read.')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Riva’s table' })).toBeNull();
  });
});
