// The table's Data view (2026-12-11: "add some of the data elements and views
// to a data tab at the top, that way we can keep the default UI uncluttered").
// The look back at the match: the score as a line a side, and the stats or a
// partnership's score sheet. The header's "Data" button opens it
// (TableLayout); nothing here is on the table by default.
// Not here: anything that tracks the cards played. Played cards are not open
// information, so the pack map stays an aid a player asks for by choosing the
// Beginner level (Sidebar), and is not one press away at Normal.
// Lazy: it is fetched with the first table that has a hand scored.

import type { ComponentProps } from 'react';
import type { GameDef, SeatIndex } from '../../core/types.js';
import { playingSeats } from '../../core/types.js';
import ScoreLine from './ScoreLine.js';
import { StatsPanel } from './StatsPanel.js';

interface DataPanelsProps {
  readonly def: GameDef;
  readonly viewerSeat: SeatIndex;
  readonly playerNames: readonly [string, string, string, string];
  /** The cumulative scores after each finished hand (a local match keeps them). */
  readonly history: readonly (readonly number[])[];
  /** The stats panel's own props. */
  readonly stats: Omit<ComponentProps<typeof StatsPanel>, 'open' | 'playerNames'>;
}

export default function DataPanels({ def, viewerSeat, playerNames, history: sums, stats }: DataPanelsProps) {
  // Scored against other tables, the two sides' gains are one standing (and its reverse): the line draws that.
  const history = def.referenceTable && def.partnerships ? sums.map((s) => s.map((v, seat) => v - (s[(seat + 1) % 4] ?? 0))) : sums;
  return (
    <>
      {history.length > 1 && (
        <div>
          <ScoreLine history={history} sides={def.partnerships ?? playingSeats(def).map((s) => [s])} playerNames={playerNames} viewerSeat={viewerSeat} />
        </div>
      )}
      <StatsPanel {...stats} playerNames={playerNames} open />
    </>
  );
}
