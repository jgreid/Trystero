// Replay viewer modal. Steps through the recorded series of HandState snapshots
// using the existing TrickArea, letting a player walk the just-finished hand's
// trick play again without replaying it. Pre-play snapshots (bids, Hearts pass
// selections, auction calls) are present in the series but render only as the
// pre-trick table — the viewer surfaces the card play, not those earlier
// decisions.

import { useEffect, useState } from 'react';
import type { CompletedTrick, HandState, SeatIndex } from '../../core/types.js';
import { GAME_CATALOG, type GameId } from '../data/gameCatalog.js';
import { playingSeats } from '../../core/types.js';
import { PostHorn } from './PostHorn.js';
import { TrickArea } from './TrickArea.js';
import { backdropClose, useDialog } from '../hooks/useDialog.js';
import { tricksWonBySeat } from '../data/tableCounts.js';

interface ReplayViewerProps {
  readonly snapshots: readonly HandState[];
  readonly playerNames: readonly [string, string, string, string];
  readonly onClose: () => void;
  /** Seat whose perspective the table renders from (hot-seat), default 0. */
  readonly viewerSeat?: SeatIndex;
  readonly gameId?: GameId;
}

export function ReplayViewer({ snapshots, playerNames, onClose, viewerSeat = 0, gameId }: ReplayViewerProps) {
  const [idx, setIdx] = useState(0);
  const max = Math.max(0, snapshots.length - 1);
  const cur = snapshots[Math.min(idx, max)] ?? snapshots[0];

  const dialogRef = useDialog<HTMLDivElement>(onClose);
  // A three-player game leaves the fourth chair empty: no column for it.
  const seats = gameId !== undefined ? playingSeats(GAME_CATALOG[gameId].def) : ([0, 1, 2, 3] as const);
  const players = seats.length === 3 ? 3 : 4;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The scrubber moves itself on arrow keys: handling them here as well
      // stepped twice per press (K16).
      if (e.target instanceof HTMLInputElement && e.target.type === 'range') return;
      if (e.key === 'ArrowLeft') setIdx((i) => Math.max(0, i - 1));
      else if (e.key === 'ArrowRight') setIdx((i) => Math.min(max, i + 1));
      else if (e.key === 'Home') setIdx(0);
      else if (e.key === 'End') setIdx(max);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [max]);

  if (!cur) return null;

  const trickNum =
    cur.phase.kind === 'playing'
      ? cur.completedTricks.length + (cur.phase.trick.plays.length > 0 ? 1 : 0)
      : cur.completedTricks.length;
  const totalTricks = lastSnapshotTricks(snapshots);
  const lastTrick: CompletedTrick | null =
    cur.completedTricks.length > 0 ? cur.completedTricks.at(-1)! : null;
  const tricksWonRow = tricksWonBySeat(cur);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4"
      style={{ background: 'var(--t-modal-backdrop)' }}
      // Mouse-only convenience: keyboard users close with Escape (useDialog).
      role="presentation"
      onClick={backdropClose(onClose)}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Replay viewer"
        className="w-full overflow-y-auto rounded-lg p-6"
        style={{
          maxWidth: 760,
          maxHeight: '92vh',
          background: 'var(--t-modal-bg)',
          border: '1px solid var(--t-gold)',
          boxShadow: '0 0 60px rgba(201,169,97,0.2)',
        }}
      >
        <div
          className="mb-4 flex items-center justify-between border-b pb-3"
          style={{ borderColor: 'var(--t-border-mid)' }}
        >
          <div className="flex items-center gap-3">
            <PostHorn size={28} style={{ color: 'var(--t-gold)' }} />
            <div>
              <div
                className="text-xs font-semibold uppercase tracking-widest"
                style={{
                  color: 'var(--t-text-muted)',
                  fontFamily: 'Outfit, sans-serif',
                  letterSpacing: '0.08em',
                }}
              >
                replay · hand {cur.handNumber}
              </div>
              <div
                className="text-2xl italic"
                style={{ color: 'var(--t-text)', fontFamily: 'Cormorant Garamond, serif' }}
              >
                trick {trickNum} of {totalTricks}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="t-hover-text flex min-h-11 min-w-11 items-center justify-center rounded-sm p-1 transition-colors"
            style={{ color: 'var(--t-text-muted)' }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="6" y1="6" x2="18" y2="18" />
              <line x1="6" y1="18" x2="18" y2="6" />
            </svg>
          </button>
        </div>

        {/* Trick-area slot reuses the runtime TrickArea component. */}
        <div
          className="mb-4 rounded-lg"
          style={{
            background:
              'radial-gradient(circle at 50% 35%, var(--t-felt-1), var(--t-felt-2) 60%, var(--t-felt-3) 100%)',
            border: '1px solid var(--t-felt-border)',
            boxShadow: 'inset 0 0 60px var(--t-felt-shadow)',
            height: 280,
            position: 'relative',
          }}
        >
          <TrickArea
            trick={
              cur.phase.kind === 'playing' ? cur.phase.trick : { leadSuit: null, plays: [] }
            }
            trumpSuit={cur.trump.suit}
            lastTrick={lastTrick}
            playerNames={playerNames}
            viewerSeat={viewerSeat}
            players={players}
            {...(gameId !== undefined ? { gameId } : {})}
          />
        </div>

        {/* Per-seat tricks-won row */}
        <div
          className={`mb-4 grid ${players === 3 ? 'grid-cols-3' : 'grid-cols-4'} gap-2 text-sm`}
          style={{ fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums' }}
        >
          {seats.map((s) => (
            <div
              key={s}
              className="rounded-sm border px-2 py-1.5 text-center"
              style={{
                background: 'var(--t-panel-soft)',
                borderColor: 'var(--t-border-soft)',
              }}
            >
              <div
                className="text-xs uppercase tracking-widest"
                style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}
              >
                {playerNames[s]}
              </div>
              <div style={{ color: 'var(--t-gold-bright)', fontSize: '1.1rem', fontWeight: 700 }}>
                {tricksWonRow[s]}
              </div>
            </div>
          ))}
        </div>

        {/* Scrubber + step buttons */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setIdx(0)}
            disabled={idx === 0}
            className="min-h-11 min-w-11 rounded-sm border px-2 py-1 text-xs uppercase tracking-widest disabled:cursor-not-allowed disabled:opacity-30"
            style={{ borderColor: 'var(--t-border-mid)', color: 'var(--t-text-2)' }}
          >
            ⏮
          </button>
          <button
            type="button"
            onClick={() => setIdx((i) => Math.max(0, i - 1))}
            disabled={idx === 0}
            className="min-h-11 min-w-11 rounded-sm border px-2 py-1 text-xs uppercase tracking-widest disabled:cursor-not-allowed disabled:opacity-30"
            style={{ borderColor: 'var(--t-border-mid)', color: 'var(--t-text-2)' }}
          >
            prev
          </button>
          <input
            type="range"
            min={0}
            max={max}
            value={idx}
            onChange={(e) => setIdx(Number(e.target.value))}
            className="min-h-11 min-w-0 flex-1"
            aria-label="Replay position"
          />
          <button
            type="button"
            onClick={() => setIdx((i) => Math.min(max, i + 1))}
            disabled={idx === max}
            className="min-h-11 min-w-11 rounded-sm border px-2 py-1 text-xs uppercase tracking-widest disabled:cursor-not-allowed disabled:opacity-30"
            style={{ borderColor: 'var(--t-border-mid)', color: 'var(--t-text-2)' }}
          >
            next
          </button>
          <button
            type="button"
            onClick={() => setIdx(max)}
            disabled={idx === max}
            className="min-h-11 min-w-11 rounded-sm border px-2 py-1 text-xs uppercase tracking-widest disabled:cursor-not-allowed disabled:opacity-30"
            style={{ borderColor: 'var(--t-border-mid)', color: 'var(--t-text-2)' }}
          >
            ⏭
          </button>
        </div>
        <div
          className="mt-2 text-center text-xs uppercase tracking-widest"
          style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums' }}
        >
          step {idx + 1} / {snapshots.length} · ← / → arrow keys
        </div>
      </div>
    </div>
  );
}

function lastSnapshotTricks(snapshots: readonly HandState[]): number {
  const last = snapshots.at(-1);
  if (!last) return 0;
  return last.completedTricks.length;
}
