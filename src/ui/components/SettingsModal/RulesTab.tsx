// Rules tab: renders the active game's rules text + concept list.

import { GAME_CATALOG, type GameId } from '../../data/gameCatalog.js';

export function RulesTab({ gameId }: { readonly gameId: GameId }) {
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
    </div>
  );
}
