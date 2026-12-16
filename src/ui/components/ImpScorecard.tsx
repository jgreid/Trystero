// The match scorecard for Duplicate Bridge (IMPs): every board played, a line
// each, from the viewer's side (data/impScorecard.ts). In the Data view while
// the match runs, and on the match-complete summary, where it is the answer to
// "where did the IMPs go". Set like the field sheet (styles/field.css).

import { hasScorecard, scorecard, type ScoredBoard } from '../data/impScorecard.js';
import { signedFigure } from '../data/fieldResults.js';
import { SUIT_COLOR } from '../data/cardLabels.js';
import type { SeatIndex } from '../../core/types.js';
import '../styles/field.css';

const GLYPH: Readonly<Record<string, string>> = { '♣': SUIT_COLOR.clubs, '♦': SUIT_COLOR.diamonds, '♥': SUIT_COLOR.hearts, '♠': SUIT_COLOR.spades };

interface ImpScorecardProps {
  readonly boards: readonly ScoredBoard[];
  readonly viewerSeat: SeatIndex;
}

export default function ImpScorecard({ boards, viewerSeat }: ImpScorecardProps) {
  if (!hasScorecard(boards)) return null;
  const lines = scorecard(boards, viewerSeat);
  const last = lines[lines.length - 1];
  return (
    <table className="t-field t-card" aria-label="Scorecard: every board, its score and its IMPs against the field">
      <thead>
        <tr>
          <th scope="col">Board</th>
          <th scope="col">Vul</th>
          <th scope="col">Contract</th>
          <th scope="col">Score</th>
          <th scope="col">IMPs</th>
          <th scope="col">Total</th>
        </tr>
      </thead>
      <tbody>
        {lines.map((l) => (
          <tr key={l.board}>
            <th scope="row">{l.board}</th>
            <td>{l.vul}</td>
            <td>
              {[...l.contract].map((ch, i) => (GLYPH[ch] !== undefined ? <span key={i} style={{ color: GLYPH[ch] }}>{ch}</span> : ch))}
              {l.result !== '' && <span className="t-card-res"> {l.result}</span>}
            </td>
            <td>{signedFigure(l.score)}</td>
            <td className={l.imps < 0 ? 't-card-lost' : undefined}>{signedFigure(l.imps)}</td>
            <td>{signedFigure(l.total)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row" colSpan={5}>
            Against the field after {lines.length} board{lines.length === 1 ? '' : 's'}
          </th>
          <td>{signedFigure(last?.total ?? 0)}</td>
        </tr>
      </tfoot>
    </table>
  );
}
