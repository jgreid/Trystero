// The pack map (the data deep dive, 2026-12-10): the whole deck as one small
// table in the log column, a row a suit and a column a rank, each card marked
// by where the viewer knows it to be. The cards still unseen are the ones a
// player reasons about, so they are the loud ones; the played cards sit back
// (struck, in the quiet tone at full strength: fading them failed contrast).
// Cells are set in the text colour (the row's suit mark carries the suit's
// hue): a suit hue at this size failed contrast in the light theme.
// It is a memory aid, like the tricks-played list below it, so the Expert
// density and the scored daily board leave it out.

import type { GameDef, HandState, SeatIndex } from '../../core/types.js';
import { SUIT_COLOR, SUIT_NAME, SUIT_SYM, tenHigh } from '../data/cardLabels.js';
import { packMap, type PackCell } from '../data/packMap.js';

interface PackMapProps {
  readonly def: GameDef;
  readonly state: HandState;
  readonly viewerSeat: SeatIndex;
}

const where = (c: PackCell): 'mine' | 'shown' | 'unseen' | 'played' =>
  c.unseen > 0 ? 'unseen' : c.mine > 0 ? 'mine' : c.shown > 0 ? 'shown' : 'played';

const WORD = { mine: 'yours', shown: 'face up', unseen: 'not seen', played: 'played' } as const;

export default function PackMap({ def, state, viewerSeat }: PackMapProps) {
  const rows = packMap(def, state, viewerSeat, tenHigh(def, state));
  if (rows === null) return null;
  // The suits need not be the same length (Five Hundred's red suits run to the
  // four, its joker is a row of one): the table is as wide as the longest.
  const cols = Math.max(...rows.map((r) => r.cells.length));
  const anyShown = rows.some((r) => r.cells.some((c) => c.shown > 0));
  return (
    <section
      aria-label="The pack: where each card is"
      className="rounded-xl p-3"
      style={{ background: 'var(--t-panel)', border: '1px solid var(--t-border-mid)', fontFamily: 'Outfit, sans-serif' }}
    >
      <table className="w-full table-fixed border-separate text-sm" style={{ borderSpacing: '1px 2px', letterSpacing: '-0.03em' }}>
        <colgroup>
          <col style={{ width: '1.4rem' }} />
          {Array.from({ length: cols }, (_, i) => <col key={i} />)}
          <col style={{ width: '3.4rem' }} />
        </colgroup>
        <tbody>
          {rows.map((row) => (
            <tr key={row.suit}>
              <th scope="row" className="pr-1 text-left text-lg font-normal leading-none" style={{ color: SUIT_COLOR[row.suit] }}>
                <span aria-hidden="true">{SUIT_SYM[row.suit]}</span>
                <span className="sr-only">{SUIT_NAME[row.suit]}</span>
              </th>
              {row.cells.map((c) => {
                const w = where(c);
                // Two copies (Pinochle): the cell says how many are still unseen.
                const copies = c.mine + c.shown + c.played + c.unseen;
                return (
                  <td
                    key={c.rank}
                    data-where={w}
                    className="rounded-sm px-0 text-center leading-6"
                    style={
                      w === 'mine'
                        ? { background: 'var(--t-text)', color: 'var(--t-bg)', fontWeight: 700 }
                        : w === 'shown'
                          ? { boxShadow: 'inset 0 0 0 1.5px var(--t-text-2)', color: 'var(--t-text)', fontWeight: 600 }
                          : w === 'unseen'
                            ? { color: 'var(--t-text)', fontWeight: 700 }
                            : { color: 'var(--t-text-muted)', textDecoration: 'line-through' }
                    }
                  >
                    {c.label}
                    {copies > 1 && w === 'unseen' && c.unseen > 1 && <sup>{c.unseen}</sup>}
                    <span className="sr-only"> {WORD[w]}</span>
                  </td>
                );
              })}
              <td colSpan={cols - row.cells.length + 1} className="whitespace-nowrap pl-2 text-right" style={{ color: row.unseen > 0 ? 'var(--t-text)' : 'var(--t-text-muted)' }}>
                <b>{row.unseen}</b> out
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="m-0 mt-1 text-xs" style={{ color: 'var(--t-text-muted)' }}>
        Bright unseen · filled yours{anyShown ? ' · boxed face up' : ''} · struck played
      </p>
    </section>
  );
}
