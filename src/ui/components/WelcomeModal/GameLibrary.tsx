// The home screen's game library: every game once, in one grid that the
// stylesheet fits to the window (theme.css, "The home screen"). A game is its
// name, how long a match runs (and your record at it once you have one), and
// the game in a sentence, which wraps and is never cut short. Where every row
// counts (a phone, either way up) a game is its name alone, a full tap target,
// and the filter chips stand down: every game is already on the screen.
// Nothing else: no column headings (each word says what it is), no emblem, and
// no "Learn" button (each game asks on its first deal, NewToGame).

import { useState } from 'react';
import { GAME_CATALOG, GAME_ORDER, type GameId } from '../../data/gameCatalog.js';
import { FILTERS, OPPOSITE, type FilterId, gameTraits, passesFilters } from '../../data/gameFilters.js';
import { ownRecord } from '../../data/rivals.js';

const sans = { fontFamily: 'Outfit, sans-serif' } as const;

export function GameLibrary({
  onSelect,
}: {
  readonly onSelect: (id: GameId) => void;
}) {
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
    <section aria-label="Games" className="mb-4">
      {/* The heading and the filters share a row. */}
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="text-base font-semibold" style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif' }}>
          Pick a game
        </h2>
      <div className="t-idx-x flex flex-wrap gap-1.5" role="group" aria-label="Filter games">
        {FILTERS.map((f) => {
          const pressed = on.has(f.id);
          return (
            <button
              key={f.id}
              type="button"
              aria-pressed={pressed}
              onClick={() => toggle(f.id)}
              className="t-hover-fill min-h-9 rounded-full border px-3 text-sm"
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
        <span className="ml-auto text-xs" style={{ color: 'var(--t-text-muted)' }} aria-live="polite">
          {on.size > 0 && `${shown.length} of ${GAME_ORDER.length}`}
        </span>
      </div>

      {shown.length === 0 && (
        <p className="text-sm" style={{ color: 'var(--t-text-3)' }}>
          No game has all of those. Turn a filter off.
        </p>
      )}

      <div className="t-index">
        {shown.map((id) => {
          const c = GAME_CATALOG[id];
          const r = ownRecord(id);
          const played = r.wins + r.losses + r.ties;
          return (
            <div key={id} role="group" aria-label={c.def.name}>
              <button type="button" onClick={() => onSelect(id)} className="t-hover-tile">
                <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: '1.2rem', fontWeight: 600, color: 'var(--t-text)', lineHeight: 1.1 }}>
                  {c.def.name}
                </span>
                <span className="t-idx-x text-sm" style={{ ...sans, color: 'var(--t-text-3)' }}>
                  {gameTraits(id, c.def).length}
                  {played > 0 && <strong style={{ color: 'var(--t-gold-bright)' }}>{` · won ${r.wins} of ${played}`}</strong>}
                </span>
                <span className="t-idx-x text-sm leading-snug" style={{ ...sans, color: 'var(--t-text-2)' }}>
                  {c.tagline}
                </span>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}
