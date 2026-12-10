// The home screen's game library (3.1 redesign step 5): filter chips (partners,
// bidding, quick, three players) over the game tiles. Each tile is three lines
// of type: the game, its tagline, and its traits and era ("4 players ·
// partners · bidding · quick · 1742"). Nothing else: the emblem cards said
// nothing the name does not, and a "Learn" button on every tile repeated the
// one question each game asks on its first deal (NewToGame).

import { lazy, Suspense, useState } from 'react';
import { GAME_CATALOG, GAME_ORDER, type GameId } from '../../data/gameCatalog.js';
import { FILTERS, OPPOSITE, type FilterId, gameTraits, passesFilters, traitLine } from '../../data/gameFilters.js';
import { useMediaQuery } from '../../hooks/useMediaQuery.js';

const GameIndex = lazy(() => import('./GameIndex.js'));

export function GameLibrary({
  friends,
  onSelect,
}: {
  readonly friends: boolean;
  readonly onSelect: (id: GameId) => void;
}) {
  // A wide window gets the ruled index (one row a game, traits in columns);
  // tiles below that, where the columns would not fit.
  const wide = useMediaQuery('(min-width: 1100px)');
  const [on, setOn] = useState<ReadonlySet<FilterId>>(new Set());
  const toggle = (f: FilterId) =>
    setOn((prev) => {
      const next = new Set(prev);
      if (next.has(f)) next.delete(f);
      else {
        next.add(f);
        const opposite = OPPOSITE[f];
        if (opposite) next.delete(opposite);
      }
      return next;
    });

  const shown = GAME_ORDER.filter((id) => passesFilters(gameTraits(id, GAME_CATALOG[id].def), on));

  return (
    <section aria-label="Games" className="mb-6">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold" style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif' }}>
          {friends ? 'Pick a game to play with friends' : 'Pick a game'}
        </h2>
        <span className="text-xs" style={{ color: 'var(--t-text-muted)' }} aria-live="polite">
          {on.size > 0 && `${shown.length} of ${GAME_ORDER.length}`}
        </span>
      </div>
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Filter games">
        {FILTERS.map((f) => {
          const pressed = on.has(f.id);
          return (
            <button
              key={f.id}
              type="button"
              aria-pressed={pressed}
              onClick={() => toggle(f.id)}
              className="t-hover-fill min-h-9 rounded-full border px-3 text-xs"
              style={{
                background: pressed ? 'var(--t-border-soft)' : 'transparent',
                color: pressed ? 'var(--t-gold-bright)' : 'var(--t-text-3)',
                borderColor: pressed ? 'var(--t-gold)' : 'var(--t-border-mid)',
                fontFamily: 'Outfit, sans-serif',
              }}
            >
              {f.label}
            </button>
          );
        })}
        {on.size > 0 && (
          <button
            type="button"
            onClick={() => setOn(new Set())}
            className="t-hover-text min-h-9 px-2 text-xs underline"
            style={{ color: 'var(--t-text-muted)' }}
          >
            Clear
          </button>
        )}
      </div>

      {shown.length === 0 && (
        <p className="text-sm" style={{ color: 'var(--t-text-3)' }}>
          No game has all of those. Turn a filter off.
        </p>
      )}

      {wide ? (
        <Suspense fallback={null}>
          <GameIndex ids={shown} onSelect={onSelect} />
        </Suspense>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {shown.map((id) => {
            const c = GAME_CATALOG[id];
            return (
              <div
                key={id}
                role="group"
                aria-label={c.def.name}
                className="flex items-stretch overflow-hidden rounded-sm"
                style={{ background: 'var(--t-panel)', border: '1px solid var(--t-border-mid)' }}
              >
                <button type="button" onClick={() => onSelect(id)} className="t-hover-tile min-w-0 flex-1 px-3 py-2.5 text-left">
                  <span
                    className="block"
                    style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: '1.5rem', fontWeight: 600, color: 'var(--t-text)', lineHeight: 1.1 }}
                  >
                    {c.def.name}
                  </span>
                  <span className="mt-1 block text-sm" style={{ fontFamily: 'Outfit, sans-serif', color: 'var(--t-text-2)' }}>
                    {c.tagline}
                  </span>
                  <span className="mt-0.5 block text-xs" style={{ fontFamily: 'Outfit, sans-serif', color: 'var(--t-text-muted)' }}>
                    {traitLine(gameTraits(id, c.def))}
                    {/\d/.test(c.era) && ` · ${c.era}`}
                  </span>
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
