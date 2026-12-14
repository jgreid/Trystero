// The auction ledger: a persistent who-bid-what record for Bridge.
//
// Renders the running auction as the canonical four-column grid (dealer first,
// then clockwise), one row per round. It is shown LIVE during the auction and
// then kept on screen for the rest of the hand from `state.auctionRecord`, so a
// player can always see exactly who bid what — addressing "it is unclear who is
// bidding what" and giving the dummy/contract its provenance.
//
// Every call says what it means (bridgeExplain.describeCall, under the caller's
// side's system): hover a call, or tap it, and its meaning shows under the grid;
// with nothing chosen the latest call is explained, so a bot's call reads as it
// is made. Alerted (artificial) calls are ringed in amber, as a real table
// would alert them.

import { useMemo, useState } from 'react';
import type { BiddingAgreements, Call, Contract, SeatIndex, SeatedCall } from '../../core/types.js';
import { useCallExplainer } from '../hooks/useCallExplainer.js';
import { seatPositionOf, type SeatPosition } from '../data/seatPosition.js';
import { SYSTEM_NAME } from '../data/bidCardSeats.js';
import { auctionColumns, auctionGrid, callLabel, cellOf, columnOf, finalBidIndex } from '../data/auctionLedger.js';

const COMPASS_LETTER: Record<SeatPosition, string> = {
  south: 'S',
  west: 'W',
  north: 'N',
  east: 'E',
  northwest: 'NW',
  northeast: 'NE',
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
  /** The partnerships' bidding systems, for the explanations. Absent: Standard American. */
  readonly agreements?: BiddingAgreements;
  /** The game's own words for a bid (Five Hundred: its value), in place of the Bridge explanations. */
  readonly describeBid?: (call: Extract<Call, { kind: 'bid' }>) => string;
  /** The game's own way of printing a bid (Pitch: "3", "Smudge"). */
  readonly bidLabel?: (call: Extract<Call, { kind: 'bid' }>) => string;
}

/** The amber of an alert (artificial call), readable on both themes. */
const ALERT = '#e0a030';
const ALERT_TINT = 'rgba(224, 160, 48, 0.16)';

export function AuctionLedger({
  calls,
  dealer,
  viewerSeat,
  playerNames,
  contract,
  toCall,
  complete,
  agreements,
  describeBid,
  bidLabel,
}: AuctionLedgerProps) {
  const columns = auctionColumns(dealer);
  const describeCall = useCallExplainer(!describeBid);
  const meanings = useMemo(() => {
    if (describeBid) return calls.map(({ call }) => ({ text: call.kind === 'bid' ? describeBid(call) : '', alert: false }));
    return describeCall ? calls.map((_, i) => describeCall(calls, i, agreements)) : [];
  }, [describeBid, describeCall, calls, agreements]);
  const [hovered, setHovered] = useState<number | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const pickedValid = picked !== null && picked < calls.length ? picked : null;
  // Nothing pointed at: the latest call while the auction runs, the contract's bid once it is over.
  // On the viewer's own turn the bid box on the felt explains the latest call: it is not said here a second time.
  const fallbackIdx = complete ? finalBidIndex(calls) : calls.length > 0 && toCall !== viewerSeat ? calls.length - 1 : null;
  const shownIdx = hovered ?? pickedValid ?? fallbackIdx;
  const shown = shownIdx !== null ? meanings[shownIdx] : undefined;
  const shownCall = shownIdx !== null ? calls[shownIdx] : undefined;
  const filledRows = auctionGrid(calls, dealer);
  // When the seat on turn has no empty cell left of it in the last row (a
  // new round, or the very first call), the "…" seat-on-turn marker below
  // would have nowhere to render and vanish for a beat. Open the next row
  // while the auction runs.
  const last = calls[calls.length - 1];
  const needsRow =
    !complete && toCall !== null && (last === undefined || columnOf(toCall, dealer) <= columnOf(last.seat, dealer));
  const rows = needsRow ? [...filledRows, [null, null, null, null] as const] : filledRows;
  const finalIdx = finalBidIndex(calls);
  const finalCell = finalIdx === null ? null : cellOf(calls, dealer, finalIdx);

  return (
    <section
      aria-label="Auction record"
      // Once play starts the goal bar states the contract: a tight column drops a simple auction's record (TrickLog).
      // Bridge's calls are evidence for the play, so its record stays and only the notes under it go.
      className={`rounded-xl border px-3 py-3${complete && describeBid ? ' t-tight-hide' : ''}`}
      style={{
        background: 'var(--t-panel)',
        borderColor: 'var(--t-border-mid)',
        boxShadow: '0 4px 12px rgba(0,0,0,0.25)',
      }}
    >
      <div
        className="mb-2 text-xs font-semibold uppercase tracking-widest"
        style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.08em' }}
      >
        Auction
      </div>
      {agreements && !describeBid && (
        // Who plays what, so a forcing or artificial call is no surprise (seats 0/2 are one pair).
        // A tight column drops it: during the auction each seat's card button names its system.
        <p className="t-tight-hide mb-2 text-xs" style={{ color: 'var(--t-text-muted)' }} data-testid="auction-systems">
          We: <strong style={{ color: 'var(--t-text)' }}>{SYSTEM_NAME[agreements.systems[(viewerSeat % 2) as 0 | 1]]}</strong>
          {' · '}They: {SYSTEM_NAME[agreements.systems[((viewerSeat + 1) % 2) as 0 | 1]]}
        </p>
      )}

      <div className="grid grid-cols-4 gap-1" style={{ fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums' }}>
        {columns.map((seat) => {
          const isDealer = seat === dealer;
          const isDeclarer = contract != null && contract.declarer === seat;
          const isViewer = seat === viewerSeat;
          return (
            <div
              key={seat}
              className="flex flex-col items-center gap-0.5 border-b pb-1 text-center"
              style={{ borderColor: 'var(--t-border-soft)' }}
              title={playerNames[seat]}
            >
              <span
                className="whitespace-nowrap text-xs font-semibold uppercase tracking-wider"
                style={{ color: isViewer ? 'var(--t-gold-bright)' : 'var(--t-text-muted)' }}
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
                {/* Dealer and bidder at once ("S · D · BID") broke over two lines in a quarter of the column: the marks close up. */}
                {isDealer && isDeclarer ? `·D·${bidLabel ? 'bid' : 'decl'}` : isDealer ? ' · D' : isDeclarer ? (bidLabel ? ' · bid' : ' · decl') : ''}
              </span>
              {/* The letter is the seat's chip on the felt, where the name is: a name squeezed into a quarter of this column was cut short. */}
            </div>
          );
        })}

        {rows.map((row, r) =>
          row.map((idx, c) => {
            const call = idx === null ? null : calls[idx]!.call;
            const isFinalBid = finalCell !== null && finalCell.row === r && finalCell.col === c;
            const key = `${r}-${c}`;
            if (call === null || idx === null) {
              // Empty cell. During the live auction, mark the seat on turn.
              const seat = columns[c]!;
              const awaitingHere =
                !complete && toCall === seat && r === rows.length - 1;
              return (
                <div
                  key={key}
                  className={`rounded-sm py-1 text-center text-base font-semibold ${awaitingHere ? 'animate-pulse' : ''}`}
                  style={{ color: 'var(--t-gold-bright)' }}
                >
                  {awaitingHere ? '?' : ''}
                </div>
              );
            }
            const lbl = callLabel(call, bidLabel);
            const meaning = meanings[idx];
            const alert = meaning?.alert ?? false;
            const isShown = idx === shownIdx;
            const seatLetter = COMPASS_LETTER[seatPositionOf(columns[c]!)];
            return (
              <button
                key={key}
                type="button"
                className={`relative min-w-0 rounded-sm ${complete ? 'py-0' : 'py-1'} text-center font-semibold leading-tight [overflow-wrap:anywhere] ${lbl.text.length > 6 ? "text-xs" : "text-base"}`}
                aria-label={`${seatLetter} ${lbl.text}${alert ? ', alerted' : ''}: ${meaning?.text ?? ''}`}
                aria-pressed={pickedValid === idx}
                title={meaning?.text}
                onMouseEnter={() => setHovered(idx)}
                onMouseLeave={() => setHovered(null)}
                onFocus={() => setHovered(idx)}
                onBlur={() => setHovered(null)}
                onClick={() => setPicked(pickedValid === idx ? null : idx)}
                style={{
                  color: lbl.kind === 'pass' ? 'var(--t-text-muted)' : lbl.red ? '#e06666' : 'var(--t-gold-bright)',
                  // The call being explained: a wash of the rule colour and a rule round it (the full colour is near black
                  // in the paper looks, and a red suit could not be read on it).
                  background: isShown ? 'color-mix(in srgb, var(--t-border-mid) 35%, transparent)' : alert ? ALERT_TINT : isFinalBid ? 'var(--t-border-soft)' : 'transparent',
                  border: alert ? `1px solid ${ALERT}` : isFinalBid ? '1px solid var(--t-gold)' : isShown ? '1px solid var(--t-border-mid)' : '1px solid transparent',
                  cursor: 'pointer',
                }}
              >
                {lbl.text}
                {alert && (
                  <span
                    aria-hidden="true"
                    className="absolute right-0.5 top-0 text-xs font-bold"
                    style={{ color: ALERT }}
                  >
                    !
                  </span>
                )}
              </button>
            );
          }),
        )}
      </div>

      {shown && shownCall && shown.text && (
        <div
          className={`mt-2 rounded-sm px-2 py-1.5 text-xs leading-snug${complete ? ' t-tight-hide' : ''}`}
          aria-live="polite"
          style={{
            color: 'var(--t-text)',
            background: 'var(--t-border-soft)',
            borderLeft: `3px solid ${shown.alert ? ALERT : 'var(--t-gold)'}`,
            fontFamily: 'Outfit, sans-serif',
          }}
        >
          <span className="font-semibold" style={{ fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums' }}>
            {COMPASS_LETTER[seatPositionOf(shownCall.seat)]} {callLabel(shownCall.call, bidLabel).text}
          </span>
          {shown.alert && (
            <span className="ml-1.5 text-xs font-bold uppercase tracking-wider" style={{ color: ALERT }}>
              alert
            </span>
          )}
          <span style={{ color: 'var(--t-text-2)' }}> — {shown.text}</span>
        </div>
      )}

      {/* Who calls next and the final contract are the goal bar's and the "?" cell's to say. */}
      {complete && contract === null && (
        <div className="mt-2 text-sm font-semibold" style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' }}>
          {calls.length > 0 ? 'Passed out: no contract' : 'No auction'}
        </div>
      )}
    </section>
  );
}

