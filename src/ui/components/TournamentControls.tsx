// Tournament run controls. Visible whenever there are no human seats (i.e.
// observation mode: seat 0 is a bot). Run 10 / 50 / 200 / 1000 buttons; while
// a run is active, a progress bar + Stop button takes over.

interface TournamentControlsProps {
  readonly active: boolean;
  readonly completed: number;
  readonly target: number;
  readonly etaSeconds?: number;
  readonly onRun: (target: number) => void;
  readonly onStop: () => void;
}

const PRESETS = [10, 50, 200, 1000] as const;

export function TournamentControls({
  active,
  completed,
  target,
  etaSeconds,
  onRun,
  onStop,
}: TournamentControlsProps) {
  if (active) {
    const pct = target > 0 ? Math.round((completed / target) * 100) : 0;
    return (
      <div
        className="rounded-xl p-3"
        style={{
          background: 'var(--t-panel)',
          border: '1px solid var(--t-border-mid)',
          boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
        }}
      >
        <div className="mb-2 flex items-baseline justify-between">
          <div
            className="text-xs font-semibold uppercase tracking-widest"
            style={{
              color: 'var(--t-gold-bright)',
              fontFamily: 'Outfit, sans-serif',
              letterSpacing: '0.18em',
            }}
          >
            tournament · {completed} / {target}
          </div>
          {etaSeconds !== undefined && (
            <span
              className="text-[11px]"
              style={{ color: 'var(--t-text-fade)', fontFamily: 'JetBrains Mono, monospace' }}
            >
              ~{etaSeconds.toFixed(0)}s left
            </span>
          )}
        </div>
        <div
          className="h-2 overflow-hidden rounded-full"
          style={{ background: 'var(--t-border-soft)' }}
        >
          <div
            className="h-full transition-all duration-200"
            style={{
              width: `${pct}%`,
              background: 'linear-gradient(90deg, var(--t-gold-mid), var(--t-gold-bright))',
            }}
          />
        </div>
        <div className="mt-3 flex justify-end">
          <button
            type="button"
            onClick={onStop}
            className="rounded border px-3 py-1 text-xs font-semibold uppercase tracking-widest transition-colors"
            style={{
              background: 'transparent',
              color: 'var(--t-red)',
              borderColor: 'var(--t-red)',
              fontFamily: 'Outfit, sans-serif',
              letterSpacing: '0.18em',
            }}
          >
            stop
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="rounded-xl p-3"
      style={{
        background: 'var(--t-panel)',
        border: '1px solid var(--t-border-mid)',
        boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
      }}
    >
      <div
        className="mb-2 text-xs font-semibold uppercase tracking-widest"
        style={{
          color: 'var(--t-gold-bright)',
          fontFamily: 'Outfit, sans-serif',
          letterSpacing: '0.18em',
        }}
      >
        tournament
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {PRESETS.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onRun(n)}
            className="rounded border px-3 py-1 text-xs font-semibold uppercase tracking-widest transition-colors"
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
            run {n}
          </button>
        ))}
      </div>
      <div
        className="mt-2 text-[10px] italic"
        style={{
          color: 'var(--t-text-fade)',
          fontFamily: 'Cormorant Garamond, serif',
        }}
      >
        batched simulation — no per-hand UI, ~30–50 hands/sec
      </div>
    </div>
  );
}
