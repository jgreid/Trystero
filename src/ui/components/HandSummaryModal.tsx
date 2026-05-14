// Per-hand scoring modal with per-game variants.
//   plain-trick   — Whist: hand-score + match
//   suits         — SS: per-suit credited points, with floor indicator
//   ohHell        — bid / took rows
//   wizard        — bid / took / diff rows
//   hearts        — ♥ count, Q♠ indicator, total, moon ribbon
//
// Port of artifact/trystero.jsx:4517-4740.

import type { HandScoreResult, MatchState } from '../../core/types.js';
import { STANDARD_SUITS } from '../../core/types.js';
import { IS_RED, SUIT_NAME, SUIT_SYM } from '../data/cardLabels.js';
import type { GameId } from '../data/gameCatalog.js';
import { PostHorn } from './PostHorn.js';

export interface HandSummaryModalProps {
  readonly gameId: GameId;
  readonly result: HandScoreResult;
  readonly match: MatchState;
  readonly playerNames: readonly [string, string, string, string];
  readonly gameOver: boolean;
  readonly winnerSeats: readonly number[] | null;
  readonly continueLabel?: string;
  readonly onContinue: () => void;
  readonly onReplay?: () => void;
}

const SEATS = [0, 1, 2, 3] as const;

export function HandSummaryModal({
  gameId,
  result,
  match,
  playerNames,
  gameOver,
  winnerSeats,
  continueLabel,
  onContinue,
  onReplay,
}: HandSummaryModalProps) {
  // V3 prefixed the game-over winner line with ✦ — small punchline that
  // tells the eye "this is the result" before the name registers.
  const heading = gameOver
    ? `✦ ${formatWinnerHeading(winnerSeats, playerNames)}`
    : 'The hand is scored';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'var(--t-modal-backdrop)' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={gameOver ? 'Match complete' : 'Hand complete'}
        className="w-full overflow-y-auto rounded-lg p-8"
        style={{
          maxWidth: 720,
          maxHeight: '90vh',
          background: 'var(--t-modal-bg)',
          border: '1px solid var(--t-gold)',
          boxShadow: '0 0 60px rgba(201,169,97,0.2)',
        }}
      >
        <div
          className="mb-6 flex items-center gap-3 border-b pb-4"
          style={{ borderColor: 'var(--t-border-mid)' }}
        >
          <PostHorn size={36} style={{ color: 'var(--t-gold)' }} />
          <div>
            <div
              className="text-xs font-semibold uppercase tracking-widest"
              style={{
                color: 'var(--t-text-muted)',
                fontFamily: 'Outfit, sans-serif',
                letterSpacing: '0.2em',
              }}
            >
              {gameOver ? 'match complete' : 'hand complete'}
            </div>
            <div
              className="text-3xl"
              style={{
                color: 'var(--t-text)',
                fontFamily: 'Cormorant Garamond, serif',
                fontStyle: 'italic',
              }}
            >
              {heading}
            </div>
          </div>
        </div>

        <Header playerNames={playerNames} />

        {gameId === 'sloppySeconds' && <SuitsBreakdown result={result} />}
        {gameId === 'ohHell' && <BidTookRows result={result} />}
        {gameId === 'wizard' && <BidTookDiffRows result={result} />}
        {gameId === 'hearts' && <HeartsBreakdown result={result} playerNames={playerNames} />}

        <ScoreRow
          label="hand"
          values={SEATS.map((s) => result.handScores[s])}
          highlight
        />
        <ScoreRow
          label="match"
          values={SEATS.map((s) => match.cumulativeScores[s])}
          big
        />

        <div className="mt-6 flex flex-col items-stretch gap-2 sm:flex-row">
          {onReplay && (
            <button
              type="button"
              onClick={onReplay}
              className="rounded-md border px-4 py-3 text-sm font-semibold uppercase tracking-widest transition-colors sm:flex-1"
              style={{
                background: 'transparent',
                color: 'var(--t-text-muted)',
                borderColor: 'var(--t-border-mid)',
                fontFamily: 'Outfit, sans-serif',
                letterSpacing: '0.18em',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.color = 'var(--t-gold-bright)';
                e.currentTarget.style.borderColor = 'var(--t-gold)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.color = 'var(--t-text-muted)';
                e.currentTarget.style.borderColor = 'var(--t-border-mid)';
              }}
            >
              Replay hand
            </button>
          )}
          <button
            type="button"
            onClick={onContinue}
            className="rounded-md border px-4 py-3 text-sm font-semibold uppercase tracking-widest transition-colors sm:flex-[2]"
            style={{
              background: 'transparent',
              color: 'var(--t-gold-bright)',
              borderColor: 'var(--t-gold)',
              fontFamily: 'Outfit, sans-serif',
              letterSpacing: '0.18em',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'var(--t-gold)';
              e.currentTarget.style.color = '#0a0e1a';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'transparent';
              e.currentTarget.style.color = 'var(--t-gold-bright)';
            }}
          >
            {continueLabel ?? (gameOver ? 'New Match' : 'Next Hand')}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Header row ────────────────────────────────────────────────────────────

function Header({
  playerNames,
}: {
  readonly playerNames: readonly [string, string, string, string];
}) {
  return (
    <div
      className="mb-1 grid grid-cols-5 gap-2 border-b pb-2 text-sm font-semibold uppercase tracking-widest"
      style={{
        color: 'var(--t-text-muted)',
        fontFamily: 'Outfit, sans-serif',
        borderColor: 'var(--t-border-soft)',
        letterSpacing: '0.16em',
      }}
    >
      <div></div>
      {SEATS.map((s) => (
        <div
          key={s}
          className="text-center"
          style={{ color: s === 0 ? 'var(--t-gold-bright)' : 'var(--t-text-3)' }}
        >
          {playerNames[s]}
        </div>
      ))}
    </div>
  );
}

// ─── Sloppy Seconds: per-suit credited points ──────────────────────────────

function SuitsBreakdown({ result }: { readonly result: HandScoreResult }) {
  return (
    <div className="mb-2 space-y-1.5">
      {STANDARD_SUITS.map((suit) => (
        <div key={suit} className="grid grid-cols-5 items-center gap-2 py-1">
          <div className="flex items-center gap-2">
            <span
              style={{
                color: IS_RED[suit] ? 'var(--t-red)' : 'var(--t-gold-bright)',
                fontSize: '1.5rem',
                lineHeight: 1,
              }}
            >
              {SUIT_SYM[suit]}
            </span>
            <span
              style={{
                color: 'var(--t-text-3)',
                fontFamily: 'Outfit, sans-serif',
                fontSize: '0.95rem',
              }}
            >
              {SUIT_NAME[suit]}
            </span>
          </div>
          {SEATS.map((s) => {
            const credited = (result.breakdown[s] as Record<string, unknown>)[suit];
            return (
              <div
                key={s}
                className="text-center"
                style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '1.15rem' }}
              >
                {credited !== undefined ? (
                  <span style={{ color: 'var(--t-gold-bright)', fontWeight: 800 }}>{String(credited)}</span>
                ) : (
                  <span style={{ color: 'var(--t-text-fade)', fontWeight: 500 }}>—</span>
                )}
              </div>
            );
          })}
        </div>
      ))}
      <FloorRow result={result} />
    </div>
  );
}

function FloorRow({ result }: { readonly result: HandScoreResult }) {
  if (!result.floored.some(Boolean)) return null;
  return (
    <div className="grid grid-cols-5 items-center gap-2 py-1">
      <div
        className="text-xs uppercase tracking-widest"
        style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}
      >
        floor
      </div>
      {SEATS.map((s) => (
        <div
          key={s}
          className="text-center"
          style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.95rem' }}
        >
          {result.floored[s] ? (
            <span style={{ color: 'var(--t-gold-mid)' }}>floored to {result.handScores[s]}</span>
          ) : (
            <span style={{ color: 'var(--t-text-fade)' }}>—</span>
          )}
        </div>
      ))}
    </div>
  );
}

// ─── Oh Hell / Wizard ──────────────────────────────────────────────────────

function BidTookRows({ result }: { readonly result: HandScoreResult }) {
  const bids: readonly (number | null)[] = SEATS.map((s) =>
    readNumber(result.breakdown[s], 'bid'),
  );
  const tooks: readonly (number | null)[] = SEATS.map((s) =>
    readNumber(result.breakdown[s], 'tricks'),
  );
  return (
    <div className="mb-2 space-y-1">
      <Row label="bid" values={bids.map((b) => (b === null ? '—' : String(b)))} />
      <Row
        label="took"
        values={tooks.map((took, i) => ({
          text: took === null ? '—' : String(took),
          color: hitColor(bids[i] ?? null, took),
        }))}
        bold
      />
    </div>
  );
}

function BidTookDiffRows({ result }: { readonly result: HandScoreResult }) {
  const bids: readonly (number | null)[] = SEATS.map((s) =>
    readNumber(result.breakdown[s], 'bid'),
  );
  const tooks: readonly (number | null)[] = SEATS.map((s) =>
    readNumber(result.breakdown[s], 'tricks'),
  );
  const diffs: readonly (number | null)[] = SEATS.map((i) => {
    const b = bids[i] ?? null;
    const t = tooks[i] ?? null;
    if (b === null || t === null) return null;
    return t - b;
  });
  return (
    <div className="mb-2 space-y-1">
      <Row label="bid" values={bids.map((b) => (b === null ? '—' : String(b)))} />
      <Row
        label="took"
        values={tooks.map((took, i) => ({
          text: took === null ? '—' : String(took),
          color: hitColor(bids[i] ?? null, took),
        }))}
        bold
      />
      <Row
        label="diff"
        values={diffs.map((d) => {
          if (d === null) return '—';
          if (d === 0) return { text: '✓', color: 'var(--t-gold-mid)' };
          return { text: d > 0 ? `+${d}` : `${d}`, color: 'var(--t-red)' };
        })}
        small
      />
    </div>
  );
}

// ─── Hearts ─────────────────────────────────────────────────────────────────

function HeartsBreakdown({
  result,
  playerNames,
}: {
  readonly result: HandScoreResult;
  readonly playerNames: readonly [string, string, string, string];
}) {
  const hearts = SEATS.map((s) => readNumber(result.breakdown[s], 'hearts'));
  const queens = SEATS.map((s) => readBool(result.breakdown[s], 'queen'));
  const points = SEATS.map((s) => readNumber(result.breakdown[s], 'points'));
  const shotSeat = SEATS.find((s) => readBool(result.breakdown[s], 'shotTheMoon'));

  return (
    <div className="mb-2 space-y-1">
      <Row label="hearts" values={hearts.map((h) => (h === null ? '—' : String(h)))} />
      <Row
        label="queen"
        values={queens.map((q) => (q ? { text: 'Q♠', color: 'var(--t-red)' } : '—'))}
      />
      <Row
        label="points"
        values={points.map((p) => ({
          text: p === null ? '—' : String(p),
          color: p === 0 ? 'var(--t-gold-bright)' : p && p >= 13 ? 'var(--t-red)' : 'var(--t-text)',
        }))}
        bold
      />
      {shotSeat !== undefined && (
        <div
          className="mt-2 rounded border px-3 py-2 text-center text-sm uppercase tracking-widest"
          style={{
            color: 'var(--t-gold-bright)',
            borderColor: 'var(--t-gold)',
            background: 'var(--t-border-soft)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.18em',
          }}
        >
          ✦ {playerNames[shotSeat]} shot the moon — others +26
        </div>
      )}
    </div>
  );
}

// ─── Shared row primitives ──────────────────────────────────────────────────

type CellValue = string | { text: string; color: string };

function Row({
  label,
  values,
  bold = false,
  small = false,
}: {
  readonly label: string;
  readonly values: readonly CellValue[];
  readonly bold?: boolean;
  readonly small?: boolean;
}) {
  return (
    <div className="grid grid-cols-5 items-center gap-2 py-1">
      <div
        className="text-xs uppercase tracking-widest"
        style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}
      >
        {label}
      </div>
      {values.map((v, i) => {
        const text = typeof v === 'string' ? v : v.text;
        const color = typeof v === 'string' ? 'var(--t-text-3)' : v.color;
        return (
          <div
            key={i}
            className="text-center"
            style={{
              fontFamily: 'JetBrains Mono, monospace',
              fontSize: small ? '1rem' : '1.15rem',
              color,
              fontWeight: bold ? 700 : 500,
            }}
          >
            {text}
          </div>
        );
      })}
    </div>
  );
}

function ScoreRow({
  label,
  values,
  highlight = false,
  big = false,
}: {
  readonly label: string;
  readonly values: readonly number[];
  readonly highlight?: boolean;
  readonly big?: boolean;
}) {
  return (
    <div
      className="grid grid-cols-5 items-center gap-2 py-1"
      style={highlight ? { borderTop: '1px dashed var(--t-border-soft)' } : undefined}
    >
      <div
        className="text-xs font-semibold uppercase tracking-widest"
        style={{
          color: 'var(--t-text-muted)',
          fontFamily: 'Outfit, sans-serif',
          letterSpacing: '0.18em',
        }}
      >
        {label}
      </div>
      {values.map((v, i) => (
        <div
          key={i}
          className="text-center"
          style={{
            fontFamily: big ? 'Outfit, sans-serif' : 'JetBrains Mono, monospace',
            fontSize: big ? '1.85rem' : '1.15rem',
            fontWeight: big ? 600 : highlight ? 700 : 500,
            color: big || highlight ? 'var(--t-gold-bright)' : 'var(--t-text)',
            lineHeight: big ? 1.05 : undefined,
          }}
        >
          {v}
        </div>
      ))}
    </div>
  );
}

// ─── Helpers ────────────────────────────────────────────────────────────────

function readNumber(blob: Record<string, unknown> | undefined, key: string): number | null {
  if (!blob) return null;
  const v = blob[key];
  return typeof v === 'number' ? v : null;
}

function readBool(blob: Record<string, unknown> | undefined, key: string): boolean {
  if (!blob) return false;
  return blob[key] === true;
}

function hitColor(bid: number | null, took: number | null): string {
  if (bid === null || took === null) return 'var(--t-text-3)';
  if (bid === took) return 'var(--t-gold-bright)';
  return 'var(--t-red)';
}

function formatWinnerHeading(
  winnerSeats: readonly number[] | null,
  names: readonly [string, string, string, string],
): string {
  if (!winnerSeats || winnerSeats.length === 0) return 'Match complete';
  if (winnerSeats.length === 1) {
    const seat = winnerSeats[0]!;
    return seat === 0 ? `${names[0]} win` : `${names[seat]} wins`;
  }
  const tied = winnerSeats.map((s) => names[s]).join(', ');
  return `${tied} tie`;
}
