// Rules tab: renders the active game's rules text + concept list, then its
// history and sources (GameSourcesPanel, lazy).

import { lazy, Suspense } from 'react';
import { GAME_CATALOG, type GameId } from '../../data/gameCatalog.js';
import { CopyButton } from '../CopyButton.js';
import { ReportButton } from '../ReportButton.js';

// History, the standard rules and the sources: a few KB of prose per game,
// in its own chunk so the Settings modal stays inside its budget.
const GameSourcesPanel = lazy(() =>
  import('./GameSourcesPanel.js').then((m) => ({ default: m.GameSourcesPanel })),
);

export function RulesTab({
  gameId,
  diagnostics,
}: {
  readonly gameId: GameId;
  /** Diagnostics text for the footer's copy button (E5); no footer without it. */
  readonly diagnostics?: () => string;
}) {
  const c = GAME_CATALOG[gameId];
  return (
    <div className="space-y-4">
      <div
        className="text-3xl italic"
        style={{ color: 'var(--t-text)', fontFamily: 'Cormorant Garamond, serif' }}
      >
        {c.def.name}
      </div>
      <p
        className="text-base leading-relaxed"
        style={{ color: 'var(--t-text-2)', fontFamily: 'Cormorant Garamond, serif' }}
      >
        {c.def.rulesText}
      </p>
      <div className="space-y-2">
        {c.concepts.map((concept) => (
          <div
            key={concept.num}
            className="flex items-baseline gap-3 rounded-md border px-3 py-2"
            style={{ background: 'var(--t-panel-soft)', borderColor: 'var(--t-border-soft)' }}
          >
            <span
              className="font-mono text-xs uppercase tracking-widest"
              style={{ color: 'var(--t-gold-bright)' }}
            >
              {concept.num}
            </span>
            <span
              className="text-sm"
              style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' }}
            >
              {concept.text}
            </span>
          </div>
        ))}
      </div>
      <Suspense fallback={null}>
        <GameSourcesPanel gameId={gameId} />
      </Suspense>
      {diagnostics !== undefined && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs"
          style={{ borderColor: 'var(--t-border-soft)', color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}
        >
          <span>
            Trystero {__APP_VERSION__} ({__GIT_SHA__}) · something odd? Report it with the diagnostics attached.
          </span>
          <span className="flex flex-wrap gap-2">
            <ReportButton
              diagnostics={diagnostics}
              className="min-h-11 rounded-sm border px-3 py-1 text-xs uppercase tracking-widest"
              style={{ background: 'transparent', color: 'var(--t-gold-bright)', borderColor: 'var(--t-gold)' }}
            />
            <CopyButton
              text={diagnostics}
              label="copy diagnostics"
              className="min-h-11 rounded-sm border px-3 py-1 text-xs uppercase tracking-widest"
              style={{ background: 'transparent', color: 'var(--t-text-muted)', borderColor: 'var(--t-border-mid)' }}
            />
          </span>
        </div>
      )}
    </div>
  );
}
