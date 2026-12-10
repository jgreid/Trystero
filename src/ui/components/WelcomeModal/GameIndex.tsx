// The home screen on a wide window: every game on one ruled index instead of
// a wall of tiles. A row is a game; its traits sit in columns that line up,
// so "which games have partners" or "which are quick" is one look down a
// column, and the last column is the player's own record at that game (blank
// until a match is finished). The words are the tiles' words. Lazy: a phone
// never loads it.

import { GAME_CATALOG, type GameId } from '../../data/gameCatalog.js';
import { gameTraits } from '../../data/gameFilters.js';
import { ownRecord } from '../../data/rivals.js';

// Players and Bidding are also filters above the index; on a window too narrow
// for three columns of four traits they stand down (class t-idx-x).
const CELLS = [
  ['Players', '3.9rem'],
  ['Bidding', '3.4rem'],
  ['Length', '3.4rem'],
  ['Won', '2.8rem'],
] as const;

const sans = { fontFamily: 'Outfit, sans-serif' } as const;

function Row({ id, onSelect }: { readonly id: GameId; readonly onSelect: (id: GameId) => void }) {
  const c = GAME_CATALOG[id];
  const t = gameTraits(id, c.def);
  const r = ownRecord(id);
  const played = r.wins + r.losses + r.ties;
  const cells = [
    t.partners ? 'partners' : t.players === 3 ? '3 players' : '',
    t.bidding ? 'bidding' : '',
    t.length,
    played > 0 ? `${r.wins} of ${played}` : '',
  ];
  return (
    <div role="group" aria-label={c.def.name} style={{ borderBottom: '1px solid var(--t-border-soft)' }}>
      <button type="button" onClick={() => onSelect(id)} className="t-hover-tile block w-full px-2 py-0.5 text-left">
        <span className="flex items-baseline gap-2">
          <span
            className="min-w-0 flex-1"
            style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: '1.2rem', fontWeight: 600, color: 'var(--t-text)', lineHeight: 1.1 }}
          >
            {c.def.name}
          </span>
          {cells.map((text, i) => (
            <span
              key={CELLS[i]![0]}
              className={`shrink-0 whitespace-nowrap text-sm tabular-nums${i < 2 ? ' t-idx-x' : i === 3 ? ' t-idx-w' : ''}`}
              style={{ ...sans, width: CELLS[i]![1], color: i === 3 ? 'var(--t-gold-bright)' : 'var(--t-text-3)' }}
            >
              {text}
            </span>
          ))}
        </span>
        {/* The game in a sentence runs under the whole row, so it never squeezes the name. */}
        <span className="block truncate text-sm leading-snug" style={{ ...sans, color: 'var(--t-text-2)' }}>
          {c.tagline}
        </span>
      </button>
    </div>
  );
}

export default function GameIndex({ ids, onSelect, columns = 3 }: { readonly ids: readonly GameId[]; readonly onSelect: (id: GameId) => void; readonly columns?: 2 | 3 }) {
  // Three columns read down, then across, so twenty games are seven rows and the page needs no scrolling.
  const per = Math.ceil(ids.length / columns);
  return (
    <div className="t-index grid items-start" style={{ columnGap: '28px', gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
      {Array.from({ length: columns }, (_, n) => ids.slice(n * per, (n + 1) * per)).map(
        (col, n) =>
          col.length > 0 && (
            <div key={n}>
              <div
                aria-hidden="true"
                className="flex gap-2 px-2 pb-1 text-xs"
                style={{
                  ...sans,
                  color: 'var(--t-text-muted)',
                  borderBottom: '1px solid var(--t-border-mid)',
                }}
              >
                <span className="flex-1">Game</span>
                {CELLS.map(([word, width], i) => (
                  <span key={word} className={`shrink-0${i < 2 ? ' t-idx-x' : i === 3 ? ' t-idx-w' : ''}`} style={{ width }}>
                    {word}
                  </span>
                ))}
              </div>
              {col.map((id) => (
                <Row key={id} id={id} onSelect={onSelect} />
              ))}
            </div>
          ),
      )}
    </div>
  );
}
