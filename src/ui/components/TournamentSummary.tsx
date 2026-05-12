// Post-tournament summary modal. Shows per-run + cumulative stats for the
// completed N hands, with a small per-seat histogram of wins / shared-best /
// shared-worst. Port of artifact/trystero.jsx:4189-4500.

import type { HandResult, TournamentStats } from '../data/tournament.js';
import { statsFor } from '../data/tournament.js';
import { PostHorn } from './PostHorn.js';

interface TournamentSummaryProps {
  readonly thisRun: readonly HandResult[];
  readonly cumulative: readonly HandResult[];
  readonly playerNames: readonly [string, string, string, string];
  readonly lowScoreWins: boolean;
  readonly onClose: () => void;
  readonly onRunAgain?: () => void;
}

export function TournamentSummary({
  thisRun,
  cumulative,
  playerNames,
  lowScoreWins,
  onClose,
  onRunAgain,
}: TournamentSummaryProps) {
  const runStats = statsFor(thisRun, lowScoreWins);
  const cumStats = statsFor(cumulative, lowScoreWins);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4"
      style={{ background: 'var(--t-modal-backdrop)' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Tournament summary"
        className="w-full overflow-y-auto rounded-lg p-7"
        style={{
          maxWidth: 880,
          maxHeight: '92vh',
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
              tournament complete
            </div>
            <div
              className="text-3xl italic"
              style={{ color: 'var(--t-text)', fontFamily: 'Cormorant Garamond, serif' }}
            >
              {thisRun.length} hands
            </div>
          </div>
        </div>

        <StatsTable
          label="this run"
          stats={runStats}
          playerNames={playerNames}
          lowScoreWins={lowScoreWins}
        />
        {cumulative.length > thisRun.length && (
          <div className="mt-6">
            <StatsTable
              label={`cumulative · ${cumulative.length} hands`}
              stats={cumStats}
              playerNames={playerNames}
              lowScoreWins={lowScoreWins}
            />
          </div>
        )}

        <div className="mt-6 flex flex-col items-stretch gap-2 sm:flex-row sm:justify-end">
          {onRunAgain && (
            <button
              type="button"
              onClick={onRunAgain}
              className="rounded-md border px-4 py-2 text-xs font-semibold uppercase tracking-widest transition-colors"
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
              run again
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-md border px-4 py-2 text-xs font-semibold uppercase tracking-widest transition-colors"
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
            close
          </button>
        </div>
      </div>
    </div>
  );
}

function StatsTable({
  label,
  stats,
  playerNames,
  lowScoreWins,
}: {
  readonly label: string;
  readonly stats: TournamentStats;
  readonly playerNames: readonly [string, string, string, string];
  readonly lowScoreWins: boolean;
}) {
  const seats = [0, 1, 2, 3] as const;
  const winShares = seats.map((s) => (stats.N > 0 ? (stats.wins[s] / stats.N) * 100 : 0));
  const maxBar = Math.max(1, ...winShares);
  return (
    <div>
      <div
        className="mb-2 flex items-baseline justify-between border-b pb-1"
        style={{ borderColor: 'var(--t-border-soft)' }}
      >
        <span
          className="text-xs font-semibold uppercase tracking-widest"
          style={{
            color: 'var(--t-gold-bright)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.18em',
          }}
        >
          {label}
        </span>
        <span
          className="text-[10px] uppercase tracking-widest"
          style={{ color: 'var(--t-text-fade)', fontFamily: 'JetBrains Mono, monospace' }}
        >
          {stats.tiedHands} tied · {lowScoreWins ? 'low wins' : 'high wins'}
        </span>
      </div>
      <table
        className="w-full text-sm"
        style={{ fontFamily: 'JetBrains Mono, monospace' }}
      >
        <thead>
          <tr
            className="text-[10px] uppercase tracking-widest"
            style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}
          >
            <th className="text-left">seat</th>
            <th className="text-right">wins</th>
            <th className="text-right">shared best</th>
            <th className="text-right">shared worst</th>
            <th className="text-right">mean</th>
            <th className="text-right">median</th>
            <th className="text-right">max</th>
            <th className="text-right">longest</th>
          </tr>
        </thead>
        <tbody>
          {seats.map((s) => (
            <tr
              key={s}
              className="border-b"
              style={{ borderColor: 'var(--t-border-soft)' }}
            >
              <td className="py-1.5">
                <span
                  className="italic"
                  style={{
                    color: 'var(--t-text)',
                    fontFamily: 'Cormorant Garamond, serif',
                  }}
                >
                  {playerNames[s]}
                </span>
                <div
                  className="mt-1 h-1.5 rounded-full"
                  style={{ background: 'var(--t-border-soft)' }}
                >
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${(winShares[s]! / maxBar) * 100}%`,
                      background:
                        'linear-gradient(90deg, var(--t-gold-mid), var(--t-gold-bright))',
                    }}
                  />
                </div>
              </td>
              <td className="text-right" style={{ color: 'var(--t-gold-bright)' }}>
                {stats.wins[s]}
                <span style={{ color: 'var(--t-text-fade)', fontSize: '0.75rem' }}>
                  {' '}
                  ({winShares[s]!.toFixed(1)}%)
                </span>
              </td>
              <td className="text-right" style={{ color: 'var(--t-text)' }}>
                {stats.sharedBest[s]}
              </td>
              <td className="text-right" style={{ color: 'var(--t-text-fade)' }}>
                {stats.sharedWorst[s]}
              </td>
              <td className="text-right" style={{ color: 'var(--t-text)' }}>
                {stats.means[s].toFixed(2)}
              </td>
              <td className="text-right" style={{ color: 'var(--t-text)' }}>
                {stats.medians[s]}
              </td>
              <td className="text-right" style={{ color: 'var(--t-text)' }}>
                {stats.maxes[s]}
              </td>
              <td className="text-right" style={{ color: 'var(--t-text-muted)' }}>
                {stats.longest[s]}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
