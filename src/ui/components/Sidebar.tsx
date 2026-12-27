// The score column beside the felt, the same in both apps (E10): the Bridge
// auction ledger, the game's scoreboard, vulnerability and the match badge.
// Extra panels (the local shortcuts legend) go in as children.

import { Suspense, lazy, type ReactNode } from 'react';
import { houseRuleNames, matchShape } from '../../core/engine.js';
import { handNoun } from '../data/handNoun.js';
import type { BiddingAgreements, GameDef, HandState, MatchState, SeatIndex } from '../../core/types.js';
import { playingSeats } from '../../core/types.js';
import { scoreboardKind, type GameId } from '../data/gameCatalog.js';
import { AuctionLedger } from './AuctionLedger.js';
import { MatchBadge } from './MatchBadge.js';
import { TricksBoard } from './TricksBoard.js';
import { VulnerabilityBadge } from './VulnerabilityBadge.js';
import { HeartsBoard, SuitPulse, SuitsBoard } from './scoreboards.js';

// The partnership score pad: a small chunk of its own (the main chunk's size budget is full).
const ScorePad = lazy(() => import('./ScorePad.js').then((m) => ({ default: m.ScorePad })));
// Pinochle's bid-and-meld panel: off the first paint, and only that game's.
const PinochleBoard = lazy(() => import('./PinochleBoard.js'));
// Skat's bidding, game and card points: likewise.
const SkatBoard = lazy(() => import('./SkatBoard.js'));
const OrdersBoard = lazy(() => import('./CoopTable.js').then((m) => ({ default: m.OrdersBoard })));
const TrickLog = lazy(() => import('./TrickLog.js'));
// The pack map: a memory aid, so only where the table offers aids (`aids`).
const PackMap = lazy(() => import('./PackMap.js'));
// The contract panel: only the auction games' tables show one.
const ContractBoard = lazy(() => import('./ContractBoard.js').then((m) => ({ default: m.ContractBoard })));

interface SidebarProps {
  readonly def: GameDef;
  readonly gameId: GameId;
  readonly hand: HandState;
  readonly match: MatchState;
  readonly playerNames: readonly [string, string, string, string];
  readonly viewerSeat: SeatIndex;
  /** The <aside>'s classes: the grid order differs between the two layouts. */
  readonly className: string;
  /** Bridge: the partnerships' bidding systems, for the auction's explanations. */
  readonly agreements?: BiddingAgreements;
  /** Memory aids (the pack map, every trick played and not the last alone): at the Beginner level only; never on the scored daily board. */
  readonly aids?: boolean;
  /** One scored deal (the daily board): no match score and no hand count, which would say nothing. */
  readonly oneBoard?: boolean;
  readonly children?: ReactNode;
}

export function Sidebar({ def, gameId, hand, match, playerNames, viewerSeat, className, agreements, aids = false, oneBoard = false, children }: SidebarProps) {
  const board = scoreboardKind[gameId];
  const scores = match.cumulativeScores as readonly [number, number, number, number];
  // Auction ledger: live calls during the auction, the preserved record after.
  const auctionCalls = hand.phase.kind === 'auction' ? hand.phase.calls : (hand.auctionRecord ?? []);
  // Skat's bidding is not a round of four: its own board lists it.
  const showAuctionLedger = def.auction != null && gameId !== 'skat' && (hand.phase.kind === 'auction' || auctionCalls.length > 0);
  // Spades' sandbags: the accumulator exists once a hand has been scored; the
  // first hand shows zeros so the counter is in view from the deal.
  const auxBags = (match.aux as { readonly bags?: readonly number[] } | undefined)?.bags;
  const bags: readonly [number, number] | null =
    auxBags ? [auxBags[0] ?? 0, auxBags[1] ?? 0] : gameId === 'spades' ? [0, 0] : null;
  const shape = matchShape(def, match);
  const target = def.matchLength !== 'hands' && match.targetScore > 0 ? match.targetScore : null;
  return (
    // Focusable: the column scrolls on its own on a one-screen table, and a keyboard must be able to scroll it.
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scrollable region must take focus (axe scrollable-region-focusable)
    <aside className={className} tabIndex={0}>
      {/* In play the pack comes first: it is what a player looks across for most. */}
      {aids && (
        <Suspense fallback={null}>
          <PackMap def={def} state={hand} viewerSeat={viewerSeat} />
        </Suspense>
      )}
      {/* Contract games: the contract, each side's tricks (and Bridge's vulnerability), first.
          Five Hundred and Bid Whist have an auction but no vulnerability: they get the board too.
          Pitch bids points, not tricks: its goal bar carries the race instead.
          Pinochle bids points too, and has meld to show: a board of its own.
          Rook bids points as well: the goal bar counts them. */}
      {/* A co-operative game: the lot, every order and its courier. */}
      {def.coop && (
        <Suspense fallback={null}>
          <OrdersBoard def={def} hand={hand} playerNames={playerNames} viewerSeat={viewerSeat} sitting={{ cleared: match.cumulativeScores[viewerSeat] ?? 0, target: match.targetScore, attempt: typeof match.aux?.attempts === 'number' ? match.aux.attempts + 1 : 1 }} />
        </Suspense>
      )}
      {gameId === 'pinochle' && (
        <Suspense fallback={null}>
          <PinochleBoard state={hand} playerNames={playerNames} viewerSeat={viewerSeat} def={def} />
        </Suspense>
      )}
      {gameId === 'skat' && (
        <Suspense fallback={null}>
          <SkatBoard state={hand} playerNames={playerNames} viewerSeat={viewerSeat} aids={aids} />
        </Suspense>
      )}
      {def.auction != null && gameId !== 'pitch' && gameId !== 'pinochle' && gameId !== 'rook' && gameId !== 'skat' && (
        <Suspense fallback={null}>
          <ContractBoard state={hand} playerNames={playerNames} viewerSeat={viewerSeat} partnerships={def.partnerships} def={def} />
        </Suspense>
      )}
      {showAuctionLedger && (
        <AuctionLedger
          calls={auctionCalls}
          dealer={hand.dealer}
          viewerSeat={viewerSeat}
          playerNames={playerNames}
          contract={hand.contract ?? null}
          toCall={hand.phase.kind === 'auction' ? hand.phase.toCall : null}
          complete={hand.phase.kind !== 'auction'}
          {...(agreements ? { agreements } : {})}
          {...(def.auction?.describeBid ? { describeBid: def.auction.describeBid } : {})}
          {...(def.auction?.bidLabel ? { bidLabel: def.auction.bidLabel } : {})}
        />
      )}
      {/* A partnership game with no bids (Whist): the goal bar's line already draws each side's tricks,
          and a seat's own count decides nothing, so the column does not say it again (2026-12-11:
          "when in doubt leave it out"). */}
      {def.auction == null && !def.coop && board === 'tricks' && !(def.partnerships && def.bidding === undefined && hand.bids.every((b) => b === null)) && (
        <TricksBoard
          state={hand}
          playerNames={playerNames}
          cumulativeScores={scores}
          seats={playingSeats(def)}
          viewerSeat={viewerSeat}
          bids={def.bidding !== undefined || hand.bids.some((b) => b !== null)}
          atSeats={def.bidding !== undefined || def.partnerships === undefined}
          score={def.partnerships === undefined}
        />
      )}
      {board === 'suits' && (
        <>
          <SuitsBoard state={hand} playerNames={playerNames} cumulativeScores={scores} />
          {/* The points still to come in each suit is a count of the cards played: Beginner's. */}
          {aids && <SuitPulse state={hand} />}
        </>
      )}
      {board === 'avoidance' && (
        <HeartsBoard state={hand} playerNames={playerNames} cumulativeScores={scores} def={def} />
      )}
      {def.vulnerabilityForBoard && hand.vulnerability && def.auction == null && <VulnerabilityBadge vulnerability={hand.vulnerability} viewerSeat={viewerSeat} />}
      {/* One ruled row a side: the match score, its distance to the target, and Spades' bags. */}
      {def.partnerships && !oneBoard && (
        <Suspense fallback={null}>
          <ScorePad
            partnerships={def.partnerships}
            playerNames={playerNames}
            scores={scores}
            viewerSeat={viewerSeat}
            bags={bags}
            target={target}
            net={!!def.referenceTable}
          />
        </Suspense>
      )}
      {!oneBoard && !def.coop && (
      <MatchBadge
        handNumber={hand.handNumber}
        targetScore={match.targetScore}
        targetSaid={def.partnerships !== undefined && target !== null}
        lowScoreWins={def.lowScoreWins}
        currentHandSize={def.handSize(hand.handNumber, shape)}
        handSizeVaries={def.handSize(1, shape) !== def.handSize(2, shape)}
        endsByElimination={def.targetScorePresets.length === 0}
        countsHands={def.matchLength === 'hands'}
        noun={handNoun(def)}
      />
      )}
      {/* A table that plays other than the game's own rules says which, to every seat (a game with levels: the level). */}
      {houseRuleNames(def, match.houseRules).length > 0 && (
        <div className="t-house-rules px-3 text-sm" aria-label="House rules at this table" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>
          House rules: <span style={{ color: 'var(--t-text)' }}>{houseRuleNames(def, match.houseRules).join(' · ')}</span>
        </div>
      )}
      <Suspense fallback={null}>
        <TrickLog state={hand} playerNames={playerNames} seats={playingSeats(def)} lastOnly={!aids} />
      </Suspense>
      {children}
    </aside>
  );
}
