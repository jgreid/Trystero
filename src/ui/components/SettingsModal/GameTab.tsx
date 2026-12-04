// Game tab: game picker + target-score presets.

import { GAME_CATALOG, GAME_ORDER, type GameId } from '../../data/gameCatalog.js';
import { Row, selectStyle } from './primitives.js';

export function GameTab({
  gameId,
  targetScore,
  onChangeGameId,
  onChangeTargetScore,
  locked,
}: {
  readonly gameId: GameId;
  readonly targetScore: number | undefined;
  readonly onChangeGameId: (g: GameId) => void;
  readonly onChangeTargetScore: (t: number | undefined) => void;
  /** Remote mode: the room fixes the game and its target; say why instead of offering them. */
  readonly locked?: string;
}) {
  const def = GAME_CATALOG[gameId].def;
  if (locked !== undefined) {
    return (
      <div className="space-y-3">
        <Row label="Game">
          <span className="text-sm" style={{ color: 'var(--t-text)' }}>
            {def.name}
          </span>
        </Row>
        <p className="text-sm italic" style={{ color: 'var(--t-text-fade)', fontFamily: 'Cormorant Garamond, serif' }}>
          {locked}
        </p>
      </div>
    );
  }
  return (
    <div className="space-y-5">
      <Row label="Game">
        <select
          aria-label="Game"
          value={gameId}
          onChange={(e) => onChangeGameId(e.target.value as GameId)}
          className="rounded-sm border px-3 py-1.5 text-sm"
          style={selectStyle}
        >
          {GAME_ORDER.map((id) => (
            <option key={id} value={id}>
              {GAME_CATALOG[id].def.name}
            </option>
          ))}
        </select>
      </Row>
      {def.targetScorePresets.length > 0 && (
      <Row label={def.matchLength === 'hands' ? 'Match length (boards)' : 'Target score'}>
        <div className="flex flex-wrap items-center gap-2">
          {def.targetScorePresets.map((preset) => {
            const active = (targetScore ?? def.defaultTargetScore) === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => onChangeTargetScore(preset === def.defaultTargetScore ? undefined : preset)}
                className="rounded-sm border px-3 py-1.5 text-sm font-semibold transition-colors"
                style={{
                  background: active ? 'var(--t-border-soft)' : 'transparent',
                  color: active ? 'var(--t-gold-bright)' : 'var(--t-text-2)',
                  borderColor: active ? 'var(--t-gold)' : 'var(--t-border-mid)',
                  fontFamily: 'JetBrains Mono, monospace',
                }}
              >
                {preset}
              </button>
            );
          })}
          <span
            className="text-[11px] italic"
            style={{ color: 'var(--t-text-fade)', fontFamily: 'Cormorant Garamond, serif' }}
          >
            (default {def.defaultTargetScore}
            {def.lowScoreWins ? ' — low score wins' : ''})
          </span>
        </div>
      </Row>
      )}
    </div>
  );
}
