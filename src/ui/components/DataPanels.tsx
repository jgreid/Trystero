// The table's Data view (2026-12-11: "add some of the data elements and views
// to a data tab at the top, that way we can keep the default UI uncluttered").
// What a player studies rather than plays from: the pack map (where the table
// does not already show it, and never at the Expert level or on the scored
// daily board), the match as a line a side, and the stats or score sheet.
// The header's "Data" button opens it (TableLayout); nothing here is on the
// table by default. Lazy: it is fetched with the first table that has data.

import type { ComponentProps } from 'react';
import type { GameDef, HandState, SeatIndex } from '../../core/types.js';
import { playingSeats } from '../../core/types.js';
import { tenHigh } from '../data/cardLabels.js';
import { packMap } from '../data/packMap.js';
import PackMap from './PackMap.js';
import ScoreLine from './ScoreLine.js';
import { StatsPanel } from './StatsPanel.js';

interface DataPanelsProps {
  readonly def: GameDef;
  readonly hand: HandState;
  readonly viewerSeat: SeatIndex;
  readonly playerNames: readonly [string, string, string, string];
  /** Offer the pack map (the caller leaves it out where the column shows it, or the level forbids it). */
  readonly map: boolean;
  /** The cumulative scores after each finished hand (a local match keeps them). */
  readonly history?: readonly (readonly number[])[];
  /** The stats panel's own props, once a hand has been scored. */
  readonly stats?: Omit<ComponentProps<typeof StatsPanel>, 'open' | 'playerNames'>;
}

export default function DataPanels({ def, hand, viewerSeat, playerNames, map, history, stats }: DataPanelsProps) {
  const hasMap = map && packMap(def, hand, viewerSeat, tenHigh(def)) !== null;
  const hasLine = history !== undefined && history.length > 1;
  const hasStats = stats !== undefined && stats.handHistory.length > 0;
  if (!hasMap && !hasLine && !hasStats) {
    return (
      <p className="m-0 text-sm" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>
        {map ? 'Nothing yet: the cards played and still out are mapped here once the first card is led.' : 'Nothing yet: the match so far appears here once a hand is scored.'}
      </p>
    );
  }
  return (
    <>
      {hasMap && <PackMap def={def} state={hand} viewerSeat={viewerSeat} />}
      {hasLine && (
        <div>
          <ScoreLine history={history} sides={def.partnerships ?? playingSeats(def).map((s) => [s])} playerNames={playerNames} viewerSeat={viewerSeat} />
        </div>
      )}
      {hasStats && <StatsPanel {...stats} playerNames={playerNames} open />}
    </>
  );
}
