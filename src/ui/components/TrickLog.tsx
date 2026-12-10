// The tricks played so far this hand, in the log: one row a trick, one column
// a seat, so a suit's history reads down a column. The card that led is
// underlined and the card that won is boxed in gold. It fills the log column
// with the thing a player looks for mid-hand ("what went on that trick?")
// instead of leaving it empty; the same cards are on each seat's card.
// Thirteen rows have to share the column with the scores, so the rows are
// set small and tight: it is reference, read a row at a time.

import type { HandState, SeatIndex } from '../../core/types.js';
import { IS_RED, SUIT_SYM, rankLabel } from '../data/cardLabels.js';

interface TrickLogProps {
  readonly state: HandState;
  readonly playerNames: readonly [string, string, string, string];
  /** The seats at the table (Ninety-Nine leaves seat 3 empty). */
  readonly seats: readonly SeatIndex[];
}

export default function TrickLog({ state, playerNames, seats }: TrickLogProps) {
  const tricks = state.completedTricks;
  if (tricks.length === 0) return null;
  return (
    <section
      aria-label="Tricks so far"
      className="rounded-xl px-3 py-2"
      style={{ background: 'var(--t-panel)', border: '1px solid var(--t-border-mid)', fontFamily: 'Outfit, sans-serif' }}
    >
      <table className="w-full table-fixed leading-tight" style={{ fontSize: '0.8rem' }}>
        <thead>
          <tr className="text-xs" style={{ color: 'var(--t-text-muted)' }}>
            <th className="w-7 text-left font-normal">
              <span className="sr-only">Trick</span>
            </th>
            {seats.map((s) => (
              <th key={s} className="truncate px-1 text-center font-normal">
                {playerNames[s]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tricks.map((t, i) => (
            <tr key={i}>
              <td className="text-xs" style={{ color: 'var(--t-text-muted)' }}>
                {i + 1}
              </td>
              {seats.map((s) => {
                const play = t.plays.find((p) => p.seat === s);
                if (!play) return <td key={s} />;
                const won = t.winner === s;
                return (
                  <td key={s} className="px-1 text-center">
                    <span
                      className="inline-block rounded px-1 font-semibold leading-none"
                      style={{
                        color: IS_RED[play.card.suit] ? 'var(--t-red)' : 'var(--t-text)',
                        border: `1px solid ${won ? 'var(--t-gold)' : 'transparent'}`,
                        textDecoration: t.plays[0] === play ? 'underline' : 'none',
                        textUnderlineOffset: 3,
                      }}
                    >
                      {rankLabel(play.card)}
                      {SUIT_SYM[play.card.suit]}
                      {won && <span className="sr-only"> (won)</span>}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="m-0 mt-1 text-xs" style={{ color: 'var(--t-text-muted)' }}>
        Underlined led · boxed won
      </p>
    </section>
  );
}
