// Bridge bid cards (data/bidCard.ts, data/bidCardSeats.ts, BidCardModal) and
// the contract panel (ContractBoard): the bots' card for each system with a
// source on every line, the player's own card (fill in, save, reload, reset,
// malformed storage), which seats get a card button, and the contract panel's
// per-side tricks, targets and vulnerability.

import { afterEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { BidCardModal } from '../../src/ui/components/BidCardModal.js';
import { ContractBoard } from '../../src/ui/components/ContractBoard.js';
import { MY_BID_CARD_KEY, SOURCES, botBidCard, loadMyBidCard, parseMyBidCard, presetCard } from '../../src/ui/data/bidCard.js';
import { seatCardLabel, seatCardSubject } from '../../src/ui/data/bidCardSeats.js';
import { dealHand, makeMatch } from '../../src/core/engine.js';
import { bridge } from '../../src/games/bridge.js';
import { mulberry32 } from '../../src/modules/prng.js';
import type { HandState, SeatIndex } from '../../src/core/types.js';

afterEach(() => window.localStorage.clear());

describe('the bots’ bid cards', () => {
  it('Standard American: five-card majors, the Rule of 20, and a source on every system line', () => {
    const card = botBidCard('sa');
    expect(card.system).toBe('Standard American');
    const openings = card.sections.find((s) => s.id === 'openings')!;
    expect(openings.rows.find((r) => r.label === '1♥ / 1♠')!.value).toMatch(/5\+ cards/);
    expect(openings.rows.some((r) => /Rule of 20/.test(r.value))).toBe(true);
    for (const s of card.sections) {
      if (s.id === 'notPlayed') continue;
      for (const r of s.rows) expect(r.source, `${s.title}: ${r.label}`).toBeDefined();
    }
    for (const src of Object.values(SOURCES)) expect(src.url).toMatch(/^https:\/\//);
    // The reply to the strong 2♣ is the negative 2♦ (0–7), not a waiting bid.
    const strong = card.sections.find((s) => s.id === 'strongTwo')!;
    expect(strong.rows.find((r) => r.label === '2♦')!.value).toMatch(/Negative: 0–7 HCP/);
    expect(openings.rows.find((r) => r.label === '2♣')!.value).not.toMatch(/waiting/);
  });

  it('the Forcing 1♣ card swaps in its openings and the responses to 1♣', () => {
    const card = botBidCard('forcingClub');
    expect(card.system).toMatch(/Forcing 1♣/);
    expect(card.sections.map((s) => s.id)).toContain('clubResponses');
    expect(card.sections.find((s) => s.id === 'openings')!.rows[0]!.value).toMatch(/Forcing/);
  });
});

describe('a styled bot’s card', () => {
  it('leads with where its ranges differ, and names the style beside the system', () => {
    const plain = botBidCard('sa');
    for (const [style, word] of [['dasher', 'aggressive'], ['anchor', 'cautious']] as const) {
      const card = botBidCard('sa', style);
      expect(card.system).toBe(`Standard American, ${word} style`);
      expect(card.sections[0]!.id).toBe('style');
      expect(card.sections[0]!.title).toContain(word);
      expect(card.sections.slice(1)).toEqual(plain.sections);
    }
    expect(botBidCard('sa', 'dasher').sections[0]!.rows.find((r) => r.label === 'Openings')!.value).toContain('11+ HCP');
    expect(botBidCard('sa', 'standard')).toEqual(plain);
  });

  it('the seat hands the card its style, and only when it has one', () => {
    const ctx = {
      viewerSeat: 0 as SeatIndex,
      playerNames: ['You', 'W', 'N', 'E'],
      isBot: (s: SeatIndex) => s !== 0,
      agreements: { systems: ['forcingClub', 'sa'] as const, styles: ['standard', 'dasher', 'standard', 'standard'] as const },
    };
    expect(seatCardSubject(ctx, 1)).toEqual({ kind: 'bot', name: 'W', system: 'sa', style: 'dasher' });
    expect(seatCardSubject(ctx, 3)).toEqual({ kind: 'bot', name: 'E', system: 'sa' });
    // The seat's button still reads the system alone: the style is on the card and in the explanations.
    expect(seatCardLabel(ctx, 1)).toBe('SA');
    render(<BidCardModal subject={seatCardSubject(ctx, 1)} onClose={() => {}} />);
    expect(screen.getByText('Standard American, aggressive style')).toBeTruthy();
    expect(screen.getByText(/Style: aggressive/)).toBeTruthy();
  });
});

describe('the player’s own card', () => {
  it('parses defensively: junk is null, overlong text is cut, unknown sources dropped', () => {
    expect(parseMyBidCard(null)).toBeNull();
    expect(parseMyBidCard('{not json')).toBeNull();
    expect(parseMyBidCard('{"sections":3}')).toBeNull();
    const parsed = parseMyBidCard(
      JSON.stringify({ basedOn: 'nope', system: 'Mine', notes: 'x'.repeat(5000), sections: [{ id: 'a', title: 'A', rows: [{ label: '1NT', value: '12–14', source: 'evil' }, { bad: 1 }] }] }),
    )!;
    expect(parsed.basedOn).toBe('sa');
    expect(parsed.notes.length).toBe(2000);
    expect(parsed.sections[0]!.rows).toEqual([{ label: '1NT', value: '12–14' }]);
  });

  it('is filled in from the seat, saved to this browser, and reset to the preset', () => {
    const onClose = () => {};
    const { unmount } = render(<BidCardModal subject={{ kind: 'me', name: 'You', partnershipSystem: 'sa' }} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: /fill in my card/i }));
    const nt = screen.getByRole('textbox', { name: 'Openings: 1NT' });
    fireEvent.change(nt, { target: { value: '12–14, weak notrump' } });
    fireEvent.click(screen.getByRole('button', { name: /save card/i }));
    expect(loadMyBidCard()!.sections.find((s) => s.id === 'openings')!.rows.find((r) => r.label === '1NT')!.value).toBe('12–14, weak notrump');
    unmount();

    render(<BidCardModal subject={{ kind: 'me', name: 'You', partnershipSystem: 'sa' }} onClose={onClose} />);
    // Read, the card is pages of sections: turn to the one that holds the openings.
    const turnTo = (text: string) => {
      while (screen.queryByText(text) === null) fireEvent.click(screen.getByRole('button', { name: /next/i }));
      return screen.getByText(text);
    };
    expect(turnTo('12–14, weak notrump')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /reset to the preset/i }));
    expect(window.localStorage.getItem(MY_BID_CARD_KEY)).toBeNull();
    expect(turnTo('15–17, balanced')).toBeTruthy();
  });

  it('a bot’s card links its sources and explains where the explanations come from', () => {
    render(<BidCardModal subject={{ kind: 'bot', name: 'Pökler', system: 'sa' }} onClose={() => {}} />);
    const dialog = screen.getByRole('dialog', { name: 'Pökler’s bid card' });
    // The card is pages of whole sections, sized to the window: count the links on every page.
    let links = within(dialog).queryAllByRole('link', { name: /source/ }).length;
    for (let next = within(dialog).queryByRole('button', { name: /next/i }); next && !(next as HTMLButtonElement).disabled; ) {
      fireEvent.click(next);
      links += within(dialog).queryAllByRole('link', { name: /source/ }).length;
      next = within(dialog).queryByRole('button', { name: /next/i });
    }
    expect(links).toBeGreaterThan(10);
    fireEvent.click(within(dialog).getByRole('button', { name: /where these explanations come from/i }));
    expect(within(dialog).getByText(/automated test bids thousands of deals/)).toBeTruthy();
    expect(within(dialog).getByRole('link', { name: /Rule of 20 \(ACBL\)/ }).getAttribute('href')).toBe(SOURCES.ruleOf20.url);
  });

  it('a preset card copies the system', () => {
    expect(presetCard('forcingClub').basedOn).toBe('forcingClub');
  });
});

describe('which seats show a card', () => {
  const ctx = {
    viewerSeat: 0 as SeatIndex,
    playerNames: ['You', 'W', 'N', 'E'],
    isBot: (s: SeatIndex) => s !== 0 && s !== 3,
    agreements: { systems: ['forcingClub', 'sa'] as const },
  };
  it('the viewer has "Your" card, bots their side’s system, other humans none', () => {
    expect(seatCardLabel(ctx, 0)).toBe('Your');
    expect(seatCardLabel(ctx, 2)).toBe('1♣');
    expect(seatCardLabel(ctx, 1)).toBe('SA');
    expect(seatCardLabel(ctx, 3)).toBeNull();
    expect(seatCardSubject(ctx, 0)).toEqual({ kind: 'me', name: 'You', partnershipSystem: 'forcingClub' });
    expect(seatCardSubject(ctx, 1)).toEqual({ kind: 'bot', name: 'W', system: 'sa' });
    expect(seatCardSubject(ctx, 3)).toEqual({ kind: 'unknown', name: 'E' });
  });
});

describe('ContractBoard', () => {
  const names = ['You', 'Pökler', 'Cyprian', 'Frenesi'] as const;
  const dealt = (): HandState => dealHand(bridge, makeMatch(bridge), mulberry32(1));
  it('during the auction: one line of vulnerability, marked as the goal bar’s to say on a wide screen', () => {
    const hand = { ...dealt(), vulnerability: { ns: false, ew: true } };
    const { container } = render(<ContractBoard state={hand} playerNames={names} viewerSeat={0} />);
    expect(screen.getByText('Opponents vulnerable')).toBeTruthy();
    expect(screen.queryByText(/^Dealer:/)).toBeNull(); // the seats and the auction mark the dealer
    expect(container.querySelector('section.t-in-bar')).toBeTruthy();
  });
  it('during play: the contract, tricks to make and to set, by side', () => {
    const base = dealt();
    const hand: HandState = {
      ...base,
      vulnerability: { ns: true, ew: false },
      contract: { level: 4, strain: 'hearts', doubling: 'doubled', declarer: 1, dummy: 3 },
      completedTricks: [
        { plays: [], winner: 1, leadSuit: 'hearts' },
        { plays: [], winner: 0, leadSuit: 'hearts' },
        { plays: [], winner: 3, leadSuit: 'hearts' },
      ] as unknown as HandState['completedTricks'],
    };
    render(<ContractBoard state={hand} playerNames={names} viewerSeat={0} />);
    expect(screen.getByText(/4♥/)).toBeTruthy();
    expect(screen.getByText(/by Pökler \(W\)/)).toBeTruthy();
    expect(screen.getAllByText(/to make|to set/).map((n) => n.textContent)).toEqual(['to set', 'to make']); // one row a side, said once
    expect(screen.getByText('Your side vulnerable').className).toContain('t-in-bar');
    expect(screen.getByText('/10')).toBeTruthy(); // declarers need 10
    expect(screen.getByText('/4')).toBeTruthy(); // defenders need 4 to set
  });
});
