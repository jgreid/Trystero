// The score column beside the felt, the same in both apps (E10): the Bridge
// auction ledger, the game's scoreboard, vulnerability and the match badge.
// Extra panels (the local shortcuts legend) go in as children.

import type { ReactNode } from 'react';
import type { GameDef, HandState, MatchState, SeatIndex } from '../../core/types.js';
import { scoreboardKind, type GameId } from '../data/gameCatalog.js';
import { AuctionLedger } from './AuctionLedger.js';
import { MatchBadge } from './MatchBadge.js';
import { TricksBoard } from './TricksBoard.js';
import { VulnerabilityBadge } from './VulnerabilityBadge.js';
import { HeartsBoard, SuitPulse, SuitsBoard } from './scoreboards.js';

interface SidebarProps {
  readonly def: GameDef;
  readonly gameId: GameId;
  readonly hand: HandState;
  readonly match: MatchState;
  readonly playerNames: readonly [string, string, string, string];
  readonly viewerSeat: SeatIndex;
  /** The <aside>'s classes: the grid order differs between the two layouts. */
  readonly className: string;
  readonly children?: ReactNode;
}

export function Sidebar({ def, gameId, hand, match, playerNames, viewerSeat, className, children }: SidebarProps) {
  const board = scoreboardKind[gameId];
  const scores = match.cumulativeScores as readonly [number, number, number, number];
  // Auction ledger: live calls during the auction, the preserved record after.
  const auctionCalls = hand.phase.kind === 'auction' ? hand.phase.calls : (hand.auctionRecord ?? []);
  const showAuctionLedger = def.auction != null && (hand.phase.kind === 'auction' || auctionCalls.length > 0);
  return (
    <aside className={className}>
      {showAuctionLedger && (
        <AuctionLedger
          calls={auctionCalls}
          dealer={hand.dealer}
          viewerSeat={viewerSeat}
          playerNames={playerNames}
          contract={hand.contract ?? null}
          toCall={hand.phase.kind === 'auction' ? hand.phase.toCall : null}
          complete={hand.phase.kind !== 'auction'}
        />
      )}
      {board === 'tricks' && <TricksBoard state={hand} playerNames={playerNames} cumulativeScores={scores} />}
      {board === 'suits' && (
        <>
          <SuitsBoard state={hand} playerNames={playerNames} cumulativeScores={scores} />
          <SuitPulse state={hand} />
        </>
      )}
      {board === 'avoidance' && <HeartsBoard state={hand} playerNames={playerNames} cumulativeScores={scores} />}
      {hand.vulnerability && <VulnerabilityBadge vulnerability={hand.vulnerability} viewerSeat={viewerSeat} />}
      <MatchBadge
        handNumber={hand.handNumber}
        targetScore={match.targetScore}
        lowScoreWins={def.lowScoreWins}
        currentHandSize={def.handSize(hand.handNumber)}
        handSizeVaries={gameId === 'diminishingWhist'}
      />
      {children}
    </aside>
  );
}
