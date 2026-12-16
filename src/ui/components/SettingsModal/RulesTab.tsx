// Rules tab: renders the active game's concept list and rules text (RulesProse,
// lazy), then its history and sources (GameSourcesPanel, lazy).

import { lazy, Suspense, useState } from 'react';
import { GAME_CATALOG, type GameId } from '../../data/gameCatalog.js';
import { GAME_COPY } from '../../data/gameCopy.js';
import { CopyButton } from '../CopyButton.js';
import { ReportButton } from '../ReportButton.js';

// History, the standard rules and the sources: a few KB of prose per game,
// in its own chunk so the Settings modal stays inside its budget.
const RulesProse = lazy(() => import('./RulesProse.js').then((m) => ({ default: m.RulesProse })));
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
  const [page, setPage] = useState<'brief' | 'rules' | 'history' | 'variants' | 'sources'>('brief');
  return (
    <div className="t-rules space-y-3">
      {/* One row: the game, and which page of its rules is open. Each page fits the window, so neither needs a scroll bar on a wide screen. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <div
          className="text-2xl italic leading-tight"
          style={{ color: 'var(--t-text)', fontFamily: 'Cormorant Garamond, serif' }}
        >
          {c.def.name}
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Rules pages">
          {(['brief', 'rules', 'history', 'variants', 'sources'] as const).map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={page === p}
              onClick={() => setPage(p)}
              className="t-hover-fill min-h-9 rounded-full border px-3 text-xs"
              style={{
                background: page === p ? 'var(--t-border-soft)' : 'transparent',
                color: page === p ? 'var(--t-gold-bright)' : 'var(--t-text-3)',
                borderColor: page === p ? 'var(--t-gold)' : 'var(--t-border-mid)',
                fontFamily: 'Outfit, sans-serif',
              }}
            >
              {p === 'brief' ? 'In brief' : p === 'rules' ? 'Full rules' : p === 'history' ? 'History' : p === 'variants' ? 'Variants' : 'Sources'}
            </button>
          ))}
        </div>
      </div>
      {page === 'brief' ? (
        <div className="t-rules-body">
          {GAME_COPY[gameId].concepts.map((concept) => (
            <div
              key={concept.num}
              className="flex items-baseline gap-3 border-t py-1.5"
              style={{ borderColor: 'var(--t-border-soft)', breakInside: 'avoid' }}
            >
              <span
                className="font-sans tabular-nums text-xs uppercase tracking-widest"
                style={{ color: 'var(--t-gold-bright)' }}
              >
                {concept.num}
              </span>
              <span
                className="text-sm leading-snug"
                style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' }}
              >
                {concept.text}
              </span>
            </div>
          ))}
        </div>
      ) : page === 'rules' ? (
        <div className="t-rules-body">
          <Suspense fallback={null}>
            <RulesProse def={c.def} />
          </Suspense>
        </div>
      ) : (
        <div className="t-rules-body">
          <Suspense fallback={null}>
            <GameSourcesPanel gameId={gameId} part={page} />
          </Suspense>
        </div>
      )}
      {/* The report line sits on the two short pages, so the long ones keep the whole window. */}
      {diagnostics !== undefined && (page === 'brief' || page === 'sources') && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-xs"
          style={{ borderColor: 'var(--t-border-soft)', color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}
        >
          <span>
            Trystero {__APP_VERSION__} ({__GIT_SHA__}) · something odd? Report it with the diagnostics attached.
          </span>
          <span className="flex flex-wrap gap-2">
            <ReportButton
              diagnostics={diagnostics}
              className="min-h-9 rounded-sm border px-3 py-1 text-xs uppercase tracking-widest"
              style={{ background: 'transparent', color: 'var(--t-gold-bright)', borderColor: 'var(--t-gold)' }}
            />
            <CopyButton
              text={diagnostics}
              label="copy diagnostics"
              className="min-h-9 rounded-sm border px-3 py-1 text-xs uppercase tracking-widest"
              style={{ background: 'transparent', color: 'var(--t-text-muted)', borderColor: 'var(--t-border-mid)' }}
            />
          </span>
        </div>
      )}
    </div>
  );
}
