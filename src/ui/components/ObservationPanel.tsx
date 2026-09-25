// Observation controls — visible only when seat 0 is a bot (i.e. you're
// watching, not playing). Port of artifact/trystero.jsx:6668-6753.
//
// Contents (top to bottom):
//   - Pause / Resume + Step (Step appears only while paused)
//   - Tournament: Run 10 / 50 / 200 / 1000  → progress + Stop while active
//
// The pause flag lives in SettingsSnapshot so it survives reloads, matching
// V3's behavior. Step is a one-shot bypass exposed by useMatch.

interface ObservationPanelProps {
  readonly paused: boolean;
  readonly onTogglePause: () => void;
  readonly onStep: () => void;
  readonly tournament: TournamentSlot;
  readonly onRun: (target: number) => void;
  readonly onStop: () => void;
}

type TournamentSlot =
  | { readonly active: true; readonly completed: number; readonly target: number; readonly etaSeconds?: number }
  | { readonly active: false };

const PRESETS = [10, 50, 200, 1000] as const;

export function ObservationPanel({
  paused,
  onTogglePause,
  onStep,
  tournament,
  onRun,
  onStop,
}: ObservationPanelProps) {
  return (
    <div
      className="rounded-xl p-3"
      style={{
        background: 'var(--t-panel-soft)',
        border: '1px solid var(--t-border-mid)',
        boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
      }}
    >
      <div
        className="mb-2.5 border-b pb-1.5 text-xs uppercase tracking-widest"
        style={{
          color: 'var(--t-gold)',
          borderColor: 'var(--t-border-mid)',
          fontFamily: 'Outfit, sans-serif',
          letterSpacing: '0.2em',
        }}
      >
        observation
      </div>

      {/* Pause / Step row — disabled while a tournament is running. */}
      <div className="mb-2 flex gap-1.5">
        <button
          type="button"
          onClick={onTogglePause}
          disabled={tournament.active}
          className="flex-1 rounded-sm py-1.5 text-[11px] uppercase tracking-widest transition-colors disabled:cursor-not-allowed disabled:opacity-40"
          style={{
            background: paused ? 'var(--t-gold)' : 'transparent',
            color: paused ? '#0a0e1a' : 'var(--t-gold)',
            border: '1px solid var(--t-gold)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.18em',
          }}
        >
          {paused ? '▶ resume' : '⏸ pause'}
        </button>
        {paused && !tournament.active && (
          <button
            type="button"
            onClick={onStep}
            className="flex-1 rounded-sm py-1.5 text-[11px] uppercase tracking-widest transition-colors"
            style={{
              background: 'transparent',
              color: 'var(--t-gold)',
              border: '1px solid var(--t-gold)',
              fontFamily: 'Outfit, sans-serif',
              letterSpacing: '0.18em',
            }}
          >
            step ▷
          </button>
        )}
      </div>

      {tournament.active ? (
        <TournamentActive
          completed={tournament.completed}
          target={tournament.target}
          {...(tournament.etaSeconds !== undefined ? { etaSeconds: tournament.etaSeconds } : {})}
          onStop={onStop}
        />
      ) : (
        <TournamentIdle onRun={onRun} />
      )}
    </div>
  );
}

function TournamentIdle({ onRun }: { readonly onRun: (target: number) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex gap-1.5">
        {([10, 50, 200] as const).map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onRun(n)}
            className="flex-1 rounded-sm py-1.5 text-[11px] uppercase tracking-widest transition-colors"
            style={{
              background: 'transparent',
              color: 'var(--t-text-3)',
              border: '1px solid var(--t-border-mid)',
              fontFamily: 'Outfit, sans-serif',
              letterSpacing: '0.18em',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = 'var(--t-gold-bright)';
              e.currentTarget.style.borderColor = 'var(--t-gold)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = 'var(--t-text-3)';
              e.currentTarget.style.borderColor = 'var(--t-border-mid)';
            }}
          >
            run {n}
          </button>
        ))}
      </div>
      <button
        type="button"
        onClick={() => onRun(PRESETS[3])}
        title="Fast batched simulation — no per-hand UI"
        className="w-full rounded-sm py-1.5 text-[11px] uppercase tracking-widest transition-colors"
        style={{
          background: 'transparent',
          color: 'var(--t-gold-mid)',
          border: '1px solid var(--t-border-strong)',
          fontFamily: 'Outfit, sans-serif',
          letterSpacing: '0.18em',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = 'var(--t-gold)';
          e.currentTarget.style.color = '#0a0e1a';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = 'transparent';
          e.currentTarget.style.color = 'var(--t-gold-mid)';
        }}
      >
        run 1000{' '}
        <span style={{ fontSize: '0.65rem', letterSpacing: '0.1em', opacity: 0.7, marginLeft: 4 }}>
          (fast)
        </span>
      </button>
    </div>
  );
}

function TournamentActive({
  completed,
  target,
  etaSeconds,
  onStop,
}: {
  readonly completed: number;
  readonly target: number;
  readonly etaSeconds?: number;
  readonly onStop: () => void;
}) {
  const pct = target > 0 ? Math.round((completed / target) * 100) : 0;
  return (
    <div>
      <div
        className="mb-1 flex items-baseline justify-between text-[10px] uppercase tracking-widest"
        style={{ color: 'var(--t-text-dim)', fontFamily: 'Outfit, sans-serif' }}
      >
        <span>
          tournament: {completed} / {target}
        </span>
        {etaSeconds !== undefined && etaSeconds > 0 && (
          <span style={{ color: 'var(--t-text-fade)' }}>~{etaSeconds.toFixed(0)}s</span>
        )}
      </div>
      <div
        className="mb-2 h-1 overflow-hidden rounded-full"
        style={{ background: 'var(--t-border-soft)' }}
      >
        <div
          className="h-full transition-all duration-100"
          style={{ width: `${pct}%`, background: 'var(--t-gold)' }}
        />
      </div>
      <button
        type="button"
        onClick={onStop}
        className="w-full rounded-sm py-1 text-[10px] uppercase tracking-widest"
        style={{
          background: 'transparent',
          color: 'var(--t-red)',
          border: '1px solid var(--t-red)',
          fontFamily: 'Outfit, sans-serif',
          letterSpacing: '0.18em',
        }}
      >
        stop
      </button>
    </div>
  );
}
