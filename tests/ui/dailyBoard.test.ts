// The daily Bridge board's pure half (src/ui/data/dailyBoard.ts): one deal per
// date for everyone, the 16-board cycle for dealer and vulnerability, scoring
// against par in IMPs with the sign kept, DDS par contracts in words, and a
// share line that gives nothing of the deal away.

import { describe, expect, it } from 'vitest';
import {
  contractText,
  dailyDeal,
  dailyKey,
  impsVsPar,
  parContractText,
  resultText,
  shareLine,
  verdict,
  type DailyResult,
} from '../../src/ui/data/dailyBoard.js';
import { vulnerabilityForBoard } from '../../src/modules/scoring.js';

const cardsOf = (key: string) => dailyDeal(key).hand.hands.map((h) => h.map((c) => c.id).sort().join(',')).join('|');

describe('dailyDeal', () => {
  it('deals the same cards for the same date, and different cards on other dates', () => {
    expect(cardsOf('2026-12-05')).toBe(cardsOf('2026-12-05'));
    const week = ['2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'];
    expect(new Set(week.map(cardsOf)).size).toBe(7);
  });

  it('numbers the days from launch and walks the 16-board cycle for dealer and vulnerability', () => {
    const first = dailyDeal('2026-12-05');
    expect(first.number).toBe(1);
    expect(first.board).toBe(1);
    for (let d = 0; d < 20; d++) {
      const key = dailyKey(new Date(2026, 11, 5 + d));
      const deal = dailyDeal(key);
      expect(deal.number).toBe(d + 1);
      expect(deal.board).toBe((d % 16) + 1);
      expect(deal.hand.handNumber).toBe(deal.board);
      expect(deal.hand.dealer).toBe((deal.board - 1) % 4);
      expect(deal.hand.hands.every((h) => h.length === 13)).toBe(true);
    }
    // Board 4 (the fourth day) is vulnerable for both sides.
    expect(vulnerabilityForBoard(dailyDeal('2026-12-08').board)).toEqual({ ns: true, ew: true });
  });

  it('keys a date in the local calendar, zero-padded', () => {
    expect(dailyKey(new Date(2027, 0, 3, 23, 59))).toBe('2027-01-03');
  });
});

describe('scoring against par', () => {
  it('keeps the sign: beating par is plus, falling short is minus', () => {
    expect(impsVsPar(450, 420)).toBe(1);
    expect(impsVsPar(-50, 420)).toBe(-10);
    expect(impsVsPar(420, 420)).toBe(0);
    expect(impsVsPar(-100, -620)).toBe(11);
    expect(verdict(5)).toBe('beat par');
    expect(verdict(0)).toBe('matched par');
    expect(verdict(-10)).toBe('under par');
  });

  it('writes contracts, results and DDS par contracts the way a scorecard does', () => {
    const c = { level: 4, strain: 'spades', doubling: 'doubled', declarer: 2, dummy: 0 } as const;
    expect(contractText(c)).toBe('4♠x by N');
    expect(resultText(c, 10)).toBe('=');
    expect(resultText(c, 11)).toBe('+1');
    expect(resultText(c, 8)).toBe('−2');
    expect(parContractText('6S-NS')).toBe('6♠ by N-S');
    expect(parContractText('4S*-EW-2')).toBe('4♠x by E-W −2');
    expect(parContractText('3C-EW+1')).toBe('3♣ by E-W +1');
    expect(parContractText('2N*-W-1')).toBe('2NTx by W −1');
    expect(parContractText('nonsense')).toBe('nonsense');
  });

  it('shares the IMPs and the tricks as squares, and nothing a friend could bid or play from', () => {
    const r: DailyResult = {
      key: '2026-12-05', number: 1, contract: '4♥ by S', result: '+1',
      nsScore: 450, parNs: 420, parContracts: ['4H-NS'], imps: 1,
    };
    const line = shareLine(r, 'https://example.test/?daily');
    // A result stored before 5.2 has no trick row: the text is a line shorter.
    expect(line).toBe('Trystero bridge #1: +1 IMP vs par (edged par)\nSame deal: https://example.test/?daily');
    const field = shareLine({ ...r, imps: 3.2, scoredAgainst: 'field', parImps: 1, field: [], tricks: '1101111011101' }, 'u');
    expect(field).toBe('Trystero bridge #1: +3.2 IMPs vs the field (beat the field)\n🟩🟩⬜🟩🟩🟩🟩⬜🟩🟩🟩⬜🟩 10 tricks\nSame deal: u');
    // The contract, its declarer and the score would tell the next player what to bid.
    expect(field).not.toMatch(/[♠♥♦♣]|NT|by [NESW]|450|420/);
    expect(shareLine({ ...r, contract: null, result: null, nsScore: 0, parNs: 0, imps: 0 }, 'u')).not.toContain('passed out');
  });
});
