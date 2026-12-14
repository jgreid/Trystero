// Game tab: game picker, target-score presets, the Bridge system and the game's house rules.

import { GAME_CATALOG, GAME_ORDER, type GameId } from '../../data/gameCatalog.js';
import { BRIDGE_SYSTEMS, type BridgeSystemId } from '../../data/bridgeSystemsMeta.js';
import { DEFAULT_BRIDGE_SYSTEM } from '../../data/bidCardSeats.js';
import { Row, Toggle, selectStyle } from './primitives.js';
import { usesBiddingSystems } from '../../../core/types.js';
import { resolveHouseRules } from '../../../core/engine.js';
import { handNoun } from '../../data/handNoun.js';

export function GameTab({
  gameId,
  targetScore,
  onChangeGameId,
  onChangeTargetScore,
  bridgeSystem = DEFAULT_BRIDGE_SYSTEM,
  onChangeBridgeSystem,
  houseRules,
  onChangeHouseRule,
  locked,
}: {
  readonly gameId: GameId;
  readonly targetScore: number | undefined;
  readonly onChangeGameId: (g: GameId) => void;
  readonly onChangeTargetScore: (t: number | undefined) => void;
  /** Bridge: your partnership's bidding system (local tables). */
  readonly bridgeSystem?: BridgeSystemId;
  readonly onChangeBridgeSystem?: (s: BridgeSystemId) => void;
  /** This game's house-rule choices (a rule left out plays its default). */
  readonly houseRules?: Readonly<Record<string, boolean>>;
  readonly onChangeHouseRule?: (ruleId: string, on: boolean) => void;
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
        <p className="text-sm italic" style={{ color: 'var(--t-text-muted)', fontFamily: 'Cormorant Garamond, serif' }}>
          {locked}
        </p>
      </div>
    );
  }
  // What the chosen length means, where the number alone does not say.
  const lengthHint = def.describeMatchLength?.({
    targetScore: targetScore ?? def.defaultTargetScore,
    houseRules: resolveHouseRules(def, houseRules),
  });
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
      <Row
        label={def.matchLength === 'hands' ? `Match length (${handNoun(def)}s)` : 'Target score'}
        {...(lengthHint !== undefined ? { hint: lengthHint } : {})}
      >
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
                  fontFamily: 'Outfit, sans-serif', fontVariantNumeric: 'tabular-nums',
                }}
              >
                {preset}
              </button>
            );
          })}
          <span
            className="text-xs italic"
            style={{ color: 'var(--t-text-muted)', fontFamily: 'Cormorant Garamond, serif' }}
          >
            (default {def.defaultTargetScore}
            {def.lowScoreWins ? ' — low score wins' : ''})
          </span>
        </div>
      </Row>
      )}
      {usesBiddingSystems(def) && onChangeBridgeSystem && (
        <Row label="Your partnership's system" hint={BRIDGE_SYSTEMS[bridgeSystem].blurb + ' East-West play Standard American.'}>
          <select
            aria-label="Your partnership's bidding system"
            value={bridgeSystem}
            onChange={(e) => onChangeBridgeSystem(e.target.value as BridgeSystemId)}
            className="rounded-sm border px-3 py-1.5 text-sm"
            style={selectStyle}
          >
            {Object.values(BRIDGE_SYSTEMS).map((sys) => (
              <option key={sys.id} value={sys.id}>
                {sys.name}
              </option>
            ))}
          </select>
        </Row>
      )}
      {def.houseRules && def.houseRules.length > 0 && onChangeHouseRule && (
        <div className="space-y-3">
          {def.houseRules.map((rule) => (
            <Toggle
              key={rule.id}
              label={rule.label}
              hint={`${rule.description} ${rule.default ? 'On by default.' : 'Off by default.'} Starts with the next new match.`}
              value={houseRules?.[rule.id] ?? rule.default}
              onChange={(on) => onChangeHouseRule(rule.id, on)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
