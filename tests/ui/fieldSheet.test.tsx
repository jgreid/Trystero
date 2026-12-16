// How a Bridge board's IMPs are shown and explained (Duplicate Bridge (IMPs) and
// the daily board): the field sheet's arithmetic (each table's IMPs and their
// average, the board's figure), the viewer's own line among the field's, the
// hand summary read from the viewer's side with the sides' standing signed
// ("+0.2" and "−5.7", not two sums), no IMPs credited "to defenders" on a
// field board, the side column's net figure, and the daily card's words.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { HandSummaryModal } from '../../src/ui/components/HandSummaryModal.js';
import { FieldTable } from '../../src/ui/components/FieldTable.js';
import { ScorePad } from '../../src/ui/components/ScorePad.js';
import { dealHand, finalizeHand, makeMatch } from '../../src/core/engine.js';
import { bridgeImps } from '../../src/games/index.js';
import { mulberry32 } from '../../src/modules/prng.js';
import { fieldSheet, resultOnly, signedFigure, type FieldRow } from '../../src/ui/data/fieldResults.js';
import { parWords, playedText } from '../../src/ui/data/dailyBoard.js';
import type { Card, HandState, ReferenceTableResult, SeatIndex, SeatTuple } from '../../src/core/types.js';

afterEach(cleanup);

/** N-S −150 here (2♥ by North, three down, not vulnerable); the field: one −100, six −150, two −200. */
const FIELD_NS = [-100, -150, -150, -150, -150, -150, -150, -200, -200];
const label = (ns: number): string =>
  `${ns === -200 ? 3 : ns === -100 ? 3 : 2}♥ by N, ${ns === -100 ? 7 : 5} tricks, −${-ns} N-S`;
const ROWS: FieldRow[] = FIELD_NS.map((ns) => ({ label: label(ns), result: ns }));

describe('the field sheet', () => {
  it('gives each result its IMPs against the viewer and averages them into the board', () => {
    const sheet = fieldSheet(-150, ROWS);
    expect(sheet.rows.map((r) => [r.result, r.count, r.imps])).toEqual([
      [-100, 1, -2],
      [-150, 6, 0],
      [-200, 2, 2],
    ]);
    // (−2 × 1 + 0 × 6 + 2 × 2) / 9 = 0.22: three down, and still ahead of the field.
    expect(sheet.imps).toBe(0.2);
    expect(sheet.above).toBe(1);
    expect(sheet.tables).toBe(9);
  });

  it('drops the score from a field label and signs a figure with a true minus', () => {
    expect(resultOnly('4♠X by S, 9 tricks, −200 N-S')).toBe('4♠X by S, 9 tricks');
    expect(resultOnly('3NT by W, 9 tricks, −400')).toBe('3NT by W, 9 tricks');
    expect(resultOnly('Passed out')).toBe('Passed out');
    expect([signedFigure(620), signedFigure(-2.5), signedFigure(0)]).toEqual(['+620', '−2.5', '0']);
  });

  it('puts the viewer’s line under the tables that beat it, and the average at the foot', () => {
    render(<FieldTable played="2♥ by N, 5 tricks" score={-150} field={ROWS} />);
    const table = screen.getByRole('table', { name: 'Your result against the field' });
    const lines = within(table).getAllByRole('row').map((r) => r.textContent);
    expect(lines).toEqual([
      'ResultTablesScoreIMPs',
      '3♥ by N, 7 tricks1−100−2',
      '2♥ by N, 5 tricksyou−150',
      '2♥ by N, 5 tricks6−1500',
      '3♥ by N, 5 tricks2−200+2',
      'Your board: average of 9 tables+0.2',
    ]);
  });
});

const filler = (n: number, tag: string): Card[] =>
  Array.from({ length: 4 * n }, (_, i) => ({ suit: 'spades', rank: 100 + i, id: `x-${tag}-${i}` }) as unknown as Card);

/** Board 1: North (seat 2) plays 2♥ and takes five tricks, against the field above. */
function board(): HandState {
  const table = (ns: number): ReferenceTableResult => ({
    handScores: (ns >= 0 ? [ns, 0, ns, 0] : [0, -ns, 0, -ns]) as unknown as SeatTuple<number>,
    label: label(ns),
  });
  const tables = FIELD_NS.map(table);
  const s: HandState = {
    ...dealHand(bridgeImps, makeMatch(bridgeImps), mulberry32(3)),
    contract: { level: 2, strain: 'hearts', doubling: 'none', declarer: 2, dummy: 0 },
    declarerVulnerable: false,
    wonCards: [[], filler(8, 'ew'), filler(5, 'ns'), []],
    reference: { ...tables[0]!, field: tables },
  };
  return { ...s, phase: { kind: 'scoring', result: bridgeImps.scoring(s) } };
}

function summary(viewerSeat: SeatIndex) {
  const hand = board();
  if (hand.phase.kind !== 'scoring') throw new Error('expected scoring');
  // The other side came to this board 5.9 IMPs up.
  const match = finalizeHand(bridgeImps, hand, { ...makeMatch(bridgeImps), cumulativeScores: [0, 5.9, 0, 5.9] });
  render(
    <HandSummaryModal
      gameId="bridgeImps"
      result={hand.phase.result}
      match={match}
      playerNames={['South', 'West', 'North', 'East']}
      gameOver={false}
      winnerSeats={null}
      onContinue={() => {}}
      viewerSeat={viewerSeat}
    />,
  );
}

describe('the hand summary of a board scored against the field', () => {
  it('says how the sides stand, signed, and never credits the IMPs to the defenders', async () => {
    summary(0);
    await screen.findByRole('table');
    const sheet = screen.getByRole('group', { name: 'Scores' });
    // Three down gained 0.2 on the field; the match stands 5.7 under it.
    expect(within(sheet).getByText('board')).toBeTruthy();
    expect(within(sheet).getByText('+0.2')).toBeTruthy();
    expect(within(sheet).getByText('−0.2')).toBeTruthy();
    expect(within(sheet).getByText('−5.7')).toBeTruthy();
    expect(within(sheet).getByText('+5.7')).toBeTruthy();
    expect(document.body.textContent).not.toContain('to defenders');
    const you = within(screen.getByRole('table')).getByText('you').closest('tr')!;
    expect(you.textContent).toBe('2♥ by N, 5 tricksyou−150');
    expect(screen.getByRole('table').textContent).toContain('Your board: average of 9 tables+0.2');
  });

  it('reads the sheet from the other side when the viewer sits East-West', async () => {
    summary(1);
    await screen.findByRole('table');
    const lines = within(screen.getByRole('table')).getAllByRole('row').map((r) => r.textContent);
    // For East-West the best tables are the ones where North-South lost most.
    expect(lines.slice(1)).toEqual([
      '3♥ by N, 5 tricks2+200−2',
      '2♥ by N, 5 tricksyou+150',
      '2♥ by N, 5 tricks6+1500',
      '3♥ by N, 7 tricks1+100+2',
      'Your board: average of 9 tables−0.2',
    ]);
  });
});

describe('the side column and the daily card', () => {
  it('the score pad shows each side’s standing against the field, not two running sums', () => {
    render(<ScorePad partnerships={bridgeImps.partnerships!} playerNames={['You', 'West', 'North', 'East']} scores={[0.2, 5.9, 0.2, 5.9]} viewerSeat={0} bags={null} target={null} net />);
    const pad = screen.getByRole('group', { name: 'Match score' });
    expect(pad.textContent).toContain('IMPs against the field');
    expect(within(pad).getByText('−5.7')).toBeTruthy();
    expect(within(pad).getByText('+5.7')).toBeTruthy();
  });

  it('writes the played contract as the field’s lines are written, and par in words', () => {
    expect(playedText({ contract: '1NT by W', result: '+3' })).toBe('1NT by W, 10 tricks');
    expect(playedText({ contract: '4♠x by S', result: '−2' })).toBe('4♠x by S, 8 tricks');
    expect(playedText({ contract: '6♥ by N', result: '=' })).toBe('6♥ by N, 12 tricks');
    expect(playedText({ contract: null, result: null })).toBe('Passed out');
    expect([parWords(-2), parWords(1), parWords(0)]).toEqual(['2 IMPs under par', '1 IMP over par', 'level with par']);
  });
});

describe('the match scorecard', () => {
  it('writes a line a board from the viewer’s side, with the IMPs and the running total', async () => {
    const { scorecard, hasScorecard } = await import('../../src/ui/data/impScorecard.js');
    const hand = board();
    if (hand.phase.kind !== 'scoring') throw new Error('expected scoring');
    const boards = [
      { handNumber: 1, breakdown: hand.phase.result.breakdown },
      { handNumber: 2, breakdown: hand.phase.result.breakdown },
    ];
    expect(hasScorecard(boards)).toBe(true);
    expect(hasScorecard([{ handNumber: 1, breakdown: [{}, {}, {}, {}] }])).toBe(false);
    // Board 1: nobody vulnerable. Board 2: North-South.
    expect(scorecard(boards, 0)).toEqual([
      { board: 1, vul: 'none', contract: '2♥ by N', result: 'down 3', score: -150, imps: 0.2, total: 0.2 },
      { board: 2, vul: 'you', contract: '2♥ by N', result: 'down 3', score: -150, imps: 0.2, total: 0.4 },
    ]);
    expect(scorecard(boards, 1).map((l) => [l.vul, l.score, l.imps, l.total])).toEqual([
      ['none', 150, -0.2, -0.2],
      ['them', 150, -0.2, -0.4],
    ]);
  });

  it('is drawn with the total at its foot', async () => {
    const { default: ImpScorecard } = await import('../../src/ui/components/ImpScorecard.js');
    const hand = board();
    if (hand.phase.kind !== 'scoring') throw new Error('expected scoring');
    render(<ImpScorecard boards={[{ handNumber: 1, breakdown: hand.phase.result.breakdown }]} viewerSeat={0} />);
    const rows = within(screen.getByRole('table')).getAllByRole('row').map((r) => r.textContent);
    expect(rows).toEqual(['BoardVulContractScoreIMPsTotal', '1none2♥ by N down 3−150+0.2+0.2', 'Against the field after 1 board+0.2']);
  });
});

describe('the match-complete summary of a match scored in IMPs', () => {
  it('closes on the scorecard, every board a line, in place of the last board’s trick chart', async () => {
    const hand = board();
    if (hand.phase.kind !== 'scoring') throw new Error('expected scoring');
    const match = finalizeHand(bridgeImps, hand, { ...makeMatch(bridgeImps), cumulativeScores: [0, 5.9, 0, 5.9] });
    const bd = hand.phase.result.breakdown;
    render(
      <HandSummaryModal
        gameId="bridgeImps"
        result={hand.phase.result}
        match={match}
        playerNames={['South', 'West', 'North', 'East']}
        gameOver
        winnerSeats={[1, 3]}
        onContinue={() => {}}
        boards={[{ handNumber: 1, breakdown: bd }, { handNumber: 2, breakdown: bd }]}
      />,
    );
    const card = await screen.findByRole('table', { name: /^Scorecard/ });
    expect(within(card).getAllByRole('row')).toHaveLength(4);
    expect(card.textContent).toContain('Against the field after 2 boards+0.4');
    // A summary that is not the match's last keeps the trick chart and shows no card.
    cleanup();
    render(
      <HandSummaryModal gameId="bridgeImps" result={hand.phase.result} match={match} playerNames={['South', 'West', 'North', 'East']} gameOver={false} winnerSeats={null} onContinue={() => {}} boards={[{ handNumber: 1, breakdown: bd }]} />,
    );
    await screen.findByRole('table', { name: 'Your result against the field' });
    expect(screen.queryByRole('table', { name: /^Scorecard/ })).toBeNull();
  });
});
