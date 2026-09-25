// The auction ledger: a persistent who-bid-what record for Bridge.
//
// Renders the running auction as the canonical four-column grid (dealer first,
// then clockwise), one row per round. It is shown LIVE during the auction and
// then kept on screen for the rest of the hand from `state.auctionRecord`, so a
// player can always see exactly who bid what — addressing "it is unclear who is
// bidding what" and giving the dummy/contract its provenance.

import type { Contract, SeatIndex, SeatedCall } from '../../core/types.js';
import { seatPositionOf, type SeatPosition } from '../data/seatPosition.js';
import { auctionColumns, auctionRows, callLabel, cellOf, finalBidIndex } from '../data/auctionLedger.js';

const COMPASS_LETTER: Record<SeatPosition, string> = {
  south: 'S',
  west: 'W',
  north: 'N',
  east: 'E',
};

const DOUBLING_TAG: Record<Contract['doubling'], string> = {
  none: '',
  doubled: ' X',
  redoubled: ' XX',
};

interface AuctionLedgerProps {
  readonly calls: readonly SeatedCall[];
  readonly dealer: SeatIndex;
  readonly viewerSeat: SeatIndex;
  readonly playerNames: readonly [string, string, string, string];
  readonly contract: Contract | null;
  /** The seat on turn while the auction is live; null once it has ended. */
  readonly toCall: SeatIndex | null;
  /** True once the auction has closed (phase is no longer 'auction'). */
  readonly complete: boolean;
}

export function AuctionLedger({
  calls,
  dealer,
  viewerSeat,
  playerNames,
  contract,
  toCall,
  complete,
}: AuctionLedgerProps) {
  const columns = auctionColumns(dealer);
  const filledRows = auctionRows(calls);
  // A live auction whose call count is a multiple of four (including the
  // very first call) has no trailing empty cell, so the "…" seat-on-turn
  // marker below would have nowhere to render and vanish for a beat at the
  // start of every round. Open the next round's row while the auction runs.
  const rows =
    !complete && calls.length % 4 === 0
      ? [...filledRows, [null, null, null, null] as const]
      : filledRows;
  const finalIdx = finalBidIndex(calls);
  const finalCell = finalIdx === null ? null : cellOf(finalIdx);

  return (
    <section
      aria-label="Auction record"
      className="rounded-xl border px-3 py-3"
      style={{
        background: 'var(--t-panel)',
        borderColor: 'var(--t-border-mid)',
        boxShadow: '0 4px 12px rgba(0,0,0,0.25)',
      }}
    >
      <div
        className="mb-2 text-xs font-semibold uppercase tracking-widest"
        style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.18em' }}
      >
        Auction
      </div>

      <div className="grid grid-cols-4 gap-1" style={{ fontFamily: 'JetBrains Mono, monospace' }}>
        {columns.map((seat) => {
          const isDealer = seat === dealer;
          const isDeclarer = contract != null && contract.declarer === seat;
          const isViewer = seat === viewerSeat;
          return (
            <div
              key={seat}
              className="flex flex-col items-center gap-0.5 border-b pb-1 text-center"
              style={{ borderColor: 'var(--t-border-soft)' }}
            >
              <span
                className="text-[10px] font-semibold uppercase tracking-wider"
                style={{ color: isViewer ? 'var(--t-gold-bright)' : 'var(--t-text-dim)' }}
              >
                {/* ABSOLUTE compass (seat 0=S, 1=W, 2=N, 3=E), NOT viewer-relative.
                    In Bridge the compass letters name the fixed N-S / E-W pairs that
                    vulnerability (VulnerabilityBadge, vulnerabilityForBoard) and the
                    engine's declarerVulnerable resolution key off — seats {0,2}=N-S,
                    {1,3}=E-W. Labelling this viewer-relative (the viewer always 'S')
                    told a seat-1/2/3 viewer they were in the opposite pair from what
                    the vulnerability badge showed. The table LAYOUT stays
                    viewer-relative (you sit at the bottom); only this label is fixed. */}
                {COMPASS_LETTER[seatPositionOf(seat)]}
                {isDealer ? ' · D' : ''}
                {isDeclarer ? ' · decl' : ''}
              </span>
              <span
                className="max-w-full truncate text-[11px]"
                style={{ color: isViewer ? 'var(--t-gold-mid)' : 'var(--t-text-fade)' }}
                title={playerNames[seat]}
              >
                {playerNames[seat]}
              </span>
            </div>
          );
        })}

        {rows.map((row, r) =>
          row.map((call, c) => {
            const isFinalBid = finalCell !== null && finalCell.row === r && finalCell.col === c;
            const key = `${r}-${c}`;
            if (call === null) {
              // Empty cell. During the live auction, mark the seat on turn.
              const seat = columns[c]!;
              const awaitingHere =
                !complete && toCall === seat && r === rows.length - 1;
              return (
                <div
                  key={key}
                  className={`rounded-sm py-1 text-center text-[12px] ${awaitingHere ? 'animate-pulse' : ''}`}
                  style={{ color: 'var(--t-text-fade)' }}
                >
                  {awaitingHere ? '…' : ''}
                </div>
              );
            }
            const lbl = callLabel(call);
            return (
              <div
                key={key}
                className="rounded-sm py-1 text-center text-[12px] font-semibold"
                style={{
                  color: lbl.kind === 'pass' ? 'var(--t-text-fade)' : lbl.red ? '#e06666' : 'var(--t-gold-bright)',
                  background: isFinalBid ? 'var(--t-border-soft)' : 'transparent',
                  border: isFinalBid ? '1px solid var(--t-gold)' : '1px solid transparent',
                }}
              >
                {lbl.text}
              </div>
            );
          }),
        )}
      </div>

      <div
        className="mt-2 text-[11px]"
        style={{ color: 'var(--t-text-fade)', fontFamily: 'JetBrains Mono, monospace' }}
      >
        {captionFor(calls, contract, complete, toCall, playerNames)}
      </div>
    </section>
  );
}

function captionFor(
  calls: readonly SeatedCall[],
  contract: Contract | null,
  complete: boolean,
  toCall: SeatIndex | null,
  names: readonly [string, string, string, string],
): string {
  if (!complete) {
    if (toCall !== null) return `${names[toCall]} to call`;
    return 'Auction in progress';
  }
  if (contract === null) return calls.length > 0 ? 'Passed out — no contract' : 'No auction';
  const bid = callLabel({ kind: 'bid', level: contract.level, strain: contract.strain });
  return `Contract: ${bid.text}${DOUBLING_TAG[contract.doubling]} by ${names[contract.declarer]}`;
}
