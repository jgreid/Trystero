// "History and sources" under a game's rules: where the game comes from, the
// standard rules our default is measured against, where our table differs,
// the popular variants, and links to read further (data/gameSources.ts).

import type { GameId } from '../../data/gameCatalog.js';
import { GAME_SOURCES } from '../../data/gameSources.js';

const HEAD = 'font-sans tabular-nums text-xs uppercase tracking-widest';
const body = { color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' } as const;
const gold = { color: 'var(--t-gold-bright)' } as const;

function List({ title, items }: { readonly title: string; readonly items: readonly string[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <div className={HEAD} style={gold}>{title}</div>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm" style={body}>
        {items.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </div>
  );
}

/** `part`: the Rules tab shows the panel as three pages, so each fits the window. */
export function GameSourcesPanel({ gameId, part }: { readonly gameId: GameId; readonly part: 'history' | 'variants' | 'sources' }) {
  const s = GAME_SOURCES[gameId];
  return (
    <section
      aria-label={part === 'history' ? 'History' : part === 'variants' ? 'Variants' : 'Sources'}
      className="space-y-3"
    >
      {part === 'history' ? (
        <>
        <div>
          <div className={HEAD} style={gold}>History</div>
          <p className="mt-1 text-sm leading-normal" style={body}>{s.history}</p>
        </div>
        <div>
          <div className={HEAD} style={gold}>The standard game</div>
          <p className="mt-1 text-sm leading-normal" style={body}>{s.standard}</p>
        </div>
        </>
      ) : part === 'variants' ? (
        <>
        <List title="Where this table differs" items={s.differences} />
        <List title="Popular variants" items={s.variants} />
        </>
      ) : (
        <>
        <div>
          <div className={HEAD} style={gold}>Sources and further reading</div>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm" style={body}>
            {s.sources.map((src) => (
              <li key={src.url}>
                <a
                  href={src.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="underline underline-offset-2"
                  style={{ color: 'var(--t-gold-mid)' }}
                >
                  {src.title}
                </a>
                {' '}
                {src.note}
              </li>
            ))}
          </ul>
        </div>
        </>
      )}
    </section>
  );
}
