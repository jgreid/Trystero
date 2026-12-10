// The home screen's game library (3.1 redesign step 5): filter chips (partners,
// bidding, quick, three players) over the game tiles. Each tile names the
// game, its era and tagline, and one line of traits ("4 players · partners ·
// bidding · quick"); beside it a "Learn" button starts the game in Learn mode.

import { useState } from 'react';
import { GAME_CATALOG, GAME_ORDER, type GameId } from '../../data/gameCatalog.js';
import { FILTERS, OPPOSITE, type FilterId, gameTraits, passesFilters, traitLine } from '../../data/gameFilters.js';

/**
 * Each game's emblem: a card from it, drawn as a small tilted card on its tile,
 * so twenty tiles of text become twenty things to recognise (Hearts its heart,
 * Euchre its bower, Ninety-Nine its number). Red when it shows a red suit.
 */
const EMBLEM: Readonly<Record<GameId, string>> = {
  sloppySeconds: '2♣',
  whist: 'A♦',
  cutthroatWhist: 'K♣',
  ohHell: '0',
  hearts: '♥',
  wizard: '★',
  diminishingWhist: '7♥',
  spades: 'A♠',
  bridge: 'NT',
  bridgeImps: '±',
  euchre: 'J♣',
  knockoutWhist: '✕',
  ninetyNine: '99',
  fiveHundred: '500',
  blackMaria: 'Q♠',
  romanianWhist: '8♦',
  contractWhist: '♣',
  pitch: '2♠',
  bidWhist: 'JK',
  pinochle: 'J♦',
};

export function GameLibrary({
  friends,
  onSelect,
  onLearn,
}: {
  readonly friends: boolean;
  readonly onSelect: (id: GameId) => void;
  readonly onLearn?: (id: GameId) => void;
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
    <section aria-label="Games" className="mb-6">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold" style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif' }}>
          {friends ? 'Pick a game to play with friends' : 'Pick a game'}
        </h2>
        <span className="text-xs" style={{ color: 'var(--t-text-muted)' }} aria-live="polite">
          {on.size > 0 ? `${shown.length} of ${GAME_ORDER.length}` : `${GAME_ORDER.length} games`}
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
              <button type="button" onClick={() => onSelect(id)} className="t-hover-tile flex min-w-0 flex-1 items-center gap-3 px-3 py-3 text-left">
                <span
                  aria-hidden="true"
                  className="t-emblem flex h-14 w-10 shrink-0 items-center justify-center rounded text-base font-bold"
                  style={{ background: '#f4ede0', color: /[♥♦]/.test(EMBLEM[id]) ? '#8b1a1a' : '#1a1a1a', fontFamily: 'Outfit, sans-serif', boxShadow: '0 2px 6px rgba(0,0,0,0.45)' }}
                >
                  {EMBLEM[id]}
                </span>
                <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span
                    style={{
                      fontFamily: 'Cormorant Garamond, serif',
                      fontStyle: 'italic',
                      fontSize: '1.4rem',
                      fontWeight: 600,
                      color: 'var(--t-text)',
                      lineHeight: 1.1,
                    }}
                  >
                    {c.def.name}
                  </span>
                  <span style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.875rem', color: 'var(--t-text-muted)' }}>{c.era}</span>
                </span>
                <span className="mt-1 block text-xs" style={{ fontFamily: 'Outfit, sans-serif', color: 'var(--t-text-3)' }}>
                  {c.tagline}
                </span>
                <span className="mt-1 block text-xs" style={{ fontFamily: 'Outfit, sans-serif', color: 'var(--t-text-muted)' }}>
                  {traitLine(gameTraits(id, c.def))}
                </span>
                </span>
              </button>
              {onLearn && (
                <button
                  type="button"
                  onClick={() => onLearn(id)}
                  aria-label="Learn mode"
                  title="Start in Learn mode: the table explains itself as you play"
                  className="t-hover-fill shrink-0 border-l px-3 text-xs font-semibold"
                  style={{ borderColor: 'var(--t-border-mid)', color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif' }}
                >
                  Learn
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
