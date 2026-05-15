// Settings modal — Rules / Game / Bots / Visual tabs.
//
// Port of artifact/trystero.jsx:5194-5800 with parity on:
//   Rules tab — per-game rules text (engine's def.rulesText)
//   Game tab — game mode, target score
//   Bots tab — per-seat strategy dropdown (human + 6 bots), botSpeed, debug toggles
//   Visual tab — theme (night/light), reducedMotion
//
// Sprint 3 ships a clean, functional version; later sprints can refine the
// typography / spacing to match the v3.0 artifact more precisely.

import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  GAME_CATALOG,
  GAME_ORDER,
  type GameId,
} from '../data/gameCatalog.js';
import type {
  MatchMode,
  SeatStrategyId,
  SettingsSnapshot,
  Theme,
} from '../data/persistence.js';
import { STRATEGY_META } from '../data/strategyMeta.js';
import type { BotSpeed } from '../data/names.js';
import { PostHorn } from './PostHorn.js';

type Tab = 'rules' | 'game' | 'bots' | 'visual' | 'network';
const TABS: readonly Tab[] = ['rules', 'game', 'bots', 'visual', 'network'];

const STRATEGY_IDS: readonly SeatStrategyId[] = [
  'human',
  'random',
  'saboteur',
  'tactician',
  'specialist',
  'forecaster',
  'strategist',
];

interface SettingsModalProps {
  readonly settings: SettingsSnapshot;
  readonly onChange: (next: SettingsSnapshot) => void;
  readonly onClose: () => void;
}

export function SettingsModal({ settings, onChange, onClose }: SettingsModalProps) {
  const [tab, setTab] = useState<Tab>('game');

  const setGameId = (gameId: GameId) => onChange({ ...settings, gameId });
  const setSeat = (idx: 0 | 1 | 2 | 3, strategy: SeatStrategyId) => {
    const seats: [SeatStrategyId, SeatStrategyId, SeatStrategyId, SeatStrategyId] = [
      settings.seats[0],
      settings.seats[1],
      settings.seats[2],
      settings.seats[3],
    ];
    seats[idx] = strategy;
    onChange({ ...settings, seats });
  };
  const setBotSpeed = (botSpeed: BotSpeed) => onChange({ ...settings, botSpeed });
  const setTheme = (theme: Theme) => onChange({ ...settings, theme });
  const setReducedMotion = (reducedMotion: boolean) => onChange({ ...settings, reducedMotion });
  const setShowAllHands = (showAllHands: boolean) => onChange({ ...settings, showAllHands });
  const setShowBotReasoning = (showBotReasoning: boolean) =>
    onChange({ ...settings, showBotReasoning });
  const setShowBotSpeech = (showBotSpeech: boolean) => onChange({ ...settings, showBotSpeech });
  const setMode = (mode: MatchMode) => onChange({ ...settings, mode });
  const setRemoteUrl = (remoteUrl: string) => onChange({ ...settings, remoteUrl });
  const setTargetScore = (targetScore: number | undefined) => {
    if (targetScore === undefined) {
      const { targetScore: _ts, ...rest } = settings;
      onChange(rest);
    } else {
      onChange({ ...settings, targetScore });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4"
      style={{ background: 'var(--t-modal-backdrop)' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="relative my-auto w-full rounded-lg p-7"
        style={{
          maxWidth: 720,
          background: 'var(--t-modal-bg)',
          border: '1px solid var(--t-gold)',
          boxShadow: '0 0 60px rgba(201,169,97,0.2)',
        }}
      >
        <div className="mb-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <PostHorn size={28} style={{ color: 'var(--t-gold)' }} />
            <span
              className="text-2xl italic"
              style={{
                color: 'var(--t-text)',
                fontFamily: 'Cormorant Garamond, serif',
              }}
            >
              Settings
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded p-1 transition-colors"
            style={{ color: 'var(--t-text-fade)' }}
            onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--t-gold)')}
            onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--t-text-fade)')}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="6" y1="6" x2="18" y2="18" />
              <line x1="6" y1="18" x2="18" y2="6" />
            </svg>
          </button>
        </div>

        <div
          className="mb-4 flex gap-1 border-b"
          style={{ borderColor: 'var(--t-border-soft)' }}
        >
          {TABS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className="rounded-t-md px-3 py-2 text-xs font-semibold uppercase tracking-widest transition-colors"
              style={{
                color: tab === t ? 'var(--t-gold-bright)' : 'var(--t-text-muted)',
                background: tab === t ? 'var(--t-border-soft)' : 'transparent',
                borderBottom: tab === t ? '2px solid var(--t-gold)' : '2px solid transparent',
                fontFamily: 'Outfit, sans-serif',
                letterSpacing: '0.2em',
              }}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="min-h-[280px]">
          {tab === 'rules' && <RulesTab gameId={settings.gameId} />}
          {tab === 'game' && (
            <GameTab
              gameId={settings.gameId}
              targetScore={settings.targetScore}
              onChangeGameId={setGameId}
              onChangeTargetScore={setTargetScore}
            />
          )}
          {tab === 'bots' && (
            <BotsTab
              seats={settings.seats}
              botSpeed={settings.botSpeed}
              showAllHands={settings.showAllHands}
              showBotReasoning={settings.showBotReasoning}
              showBotSpeech={settings.showBotSpeech}
              onChangeSeat={setSeat}
              onChangeBotSpeed={setBotSpeed}
              onChangeShowAllHands={setShowAllHands}
              onChangeShowBotReasoning={setShowBotReasoning}
              onChangeShowBotSpeech={setShowBotSpeech}
            />
          )}
          {tab === 'visual' && (
            <VisualTab
              theme={settings.theme}
              reducedMotion={settings.reducedMotion}
              onChangeTheme={setTheme}
              onChangeReducedMotion={setReducedMotion}
            />
          )}
          {tab === 'network' && (
            <NetworkTab
              mode={settings.mode}
              remoteUrl={settings.remoteUrl}
              onChangeMode={setMode}
              onChangeRemoteUrl={setRemoteUrl}
            />
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Rules tab ──────────────────────────────────────────────────────────────

function RulesTab({ gameId }: { readonly gameId: GameId }) {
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

// ─── Game tab ───────────────────────────────────────────────────────────────

function GameTab({
  gameId,
  targetScore,
  onChangeGameId,
  onChangeTargetScore,
}: {
  readonly gameId: GameId;
  readonly targetScore: number | undefined;
  readonly onChangeGameId: (g: GameId) => void;
  readonly onChangeTargetScore: (t: number | undefined) => void;
}) {
  const def = GAME_CATALOG[gameId].def;
  return (
    <div className="space-y-5">
      <Row label="Game">
        <select
          value={gameId}
          onChange={(e) => onChangeGameId(e.target.value as GameId)}
          className="rounded border px-3 py-1.5 text-sm"
          style={selectStyle}
        >
          {GAME_ORDER.map((id) => (
            <option key={id} value={id}>
              {GAME_CATALOG[id].def.name}
            </option>
          ))}
        </select>
      </Row>
      <Row label="Target score">
        <div className="flex flex-wrap items-center gap-2">
          {def.targetScorePresets.map((preset) => {
            const active = (targetScore ?? def.defaultTargetScore) === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => onChangeTargetScore(preset === def.defaultTargetScore ? undefined : preset)}
                className="rounded border px-3 py-1.5 text-sm font-semibold transition-colors"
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
    </div>
  );
}

// ─── Bots tab ───────────────────────────────────────────────────────────────

function BotsTab({
  seats,
  botSpeed,
  showAllHands,
  showBotReasoning,
  showBotSpeech,
  onChangeSeat,
  onChangeBotSpeed,
  onChangeShowAllHands,
  onChangeShowBotReasoning,
  onChangeShowBotSpeech,
}: {
  readonly seats: readonly [SeatStrategyId, SeatStrategyId, SeatStrategyId, SeatStrategyId];
  readonly botSpeed: BotSpeed;
  readonly showAllHands: boolean;
  readonly showBotReasoning: boolean;
  readonly showBotSpeech: boolean;
  readonly onChangeSeat: (idx: 0 | 1 | 2 | 3, strategy: SeatStrategyId) => void;
  readonly onChangeBotSpeed: (s: BotSpeed) => void;
  readonly onChangeShowAllHands: (v: boolean) => void;
  readonly onChangeShowBotReasoning: (v: boolean) => void;
  readonly onChangeShowBotSpeech: (v: boolean) => void;
}) {
  const seatNames: readonly [string, string, string, string] = [
    'South (you, seat 0)',
    'West (seat 1)',
    'North (seat 2)',
    'East (seat 3)',
  ];
  return (
    <div className="space-y-4">
      {([0, 1, 2, 3] as const).map((idx) => {
        const hint = STRATEGY_META[seats[idx]]?.description;
        return (
        <Row key={idx} label={seatNames[idx]} {...(hint ? { hint } : {})}>
          <select
            value={seats[idx]}
            onChange={(e) => onChangeSeat(idx, e.target.value as SeatStrategyId)}
            className="rounded border px-3 py-1.5 text-sm"
            style={selectStyle}
          >
            {STRATEGY_IDS.map((s) => (
              <option key={s} value={s}>
                {STRATEGY_META[s]?.name ?? s}
              </option>
            ))}
          </select>
        </Row>
        );
      })}
      <Row label="Bot speed">
        <div className="flex items-center gap-2">
          {(['fast', 'normal', 'slow'] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onChangeBotSpeed(s)}
              className="rounded border px-3 py-1.5 text-sm font-semibold uppercase tracking-widest"
              style={{
                background: botSpeed === s ? 'var(--t-border-soft)' : 'transparent',
                color: botSpeed === s ? 'var(--t-gold-bright)' : 'var(--t-text-2)',
                borderColor: botSpeed === s ? 'var(--t-gold)' : 'var(--t-border-mid)',
                fontFamily: 'Outfit, sans-serif',
                letterSpacing: '0.18em',
              }}
            >
              {s}
            </button>
          ))}
        </div>
      </Row>
      <Toggle
        label="Show speech bubbles"
        value={showBotSpeech}
        onChange={onChangeShowBotSpeech}
      />
      <Toggle
        label="Show bot reasoning (Strategist top-5)"
        value={showBotReasoning}
        onChange={onChangeShowBotReasoning}
      />
      <Toggle
        label="Show all hands (debug)"
        value={showAllHands}
        onChange={onChangeShowAllHands}
      />
    </div>
  );
}

// ─── Visual tab ─────────────────────────────────────────────────────────────

function VisualTab({
  theme,
  reducedMotion,
  onChangeTheme,
  onChangeReducedMotion,
}: {
  readonly theme: Theme;
  readonly reducedMotion: boolean;
  readonly onChangeTheme: (t: Theme) => void;
  readonly onChangeReducedMotion: (v: boolean) => void;
}) {
  return (
    <div className="space-y-4">
      <Row label="Theme">
        <div className="flex items-center gap-2">
          {(['night', 'light'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => onChangeTheme(t)}
              className="rounded border px-3 py-1.5 text-sm font-semibold uppercase tracking-widest"
              style={{
                background: theme === t ? 'var(--t-border-soft)' : 'transparent',
                color: theme === t ? 'var(--t-gold-bright)' : 'var(--t-text-2)',
                borderColor: theme === t ? 'var(--t-gold)' : 'var(--t-border-mid)',
                fontFamily: 'Outfit, sans-serif',
                letterSpacing: '0.18em',
              }}
            >
              {t}
            </button>
          ))}
        </div>
      </Row>
      <Toggle
        label="Reduce motion"
        value={reducedMotion}
        onChange={onChangeReducedMotion}
      />
    </div>
  );
}

// ─── Network tab ────────────────────────────────────────────────────────────

function NetworkTab({
  mode,
  remoteUrl,
  onChangeMode,
  onChangeRemoteUrl,
}: {
  readonly mode: MatchMode;
  readonly remoteUrl: string;
  readonly onChangeMode: (m: MatchMode) => void;
  readonly onChangeRemoteUrl: (u: string) => void;
}) {
  return (
    <div className="space-y-4">
      <Row label="Match mode">
        <div className="flex items-center gap-2">
          {(['local', 'remote'] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onChangeMode(m)}
              className="rounded border px-3 py-1.5 text-sm font-semibold uppercase tracking-widest"
              style={{
                background: mode === m ? 'var(--t-border-soft)' : 'transparent',
                color: mode === m ? 'var(--t-gold-bright)' : 'var(--t-text-2)',
                borderColor: mode === m ? 'var(--t-gold)' : 'var(--t-border-mid)',
                fontFamily: 'Outfit, sans-serif',
                letterSpacing: '0.18em',
              }}
            >
              {m}
            </button>
          ))}
        </div>
      </Row>
      <Row label="Server URL">
        <input
          type="text"
          value={remoteUrl}
          onChange={(e) => onChangeRemoteUrl(e.target.value)}
          placeholder="ws://localhost:8787/match/whist"
          className="rounded border px-3 py-1.5 text-sm"
          style={{
            background: 'var(--t-panel)',
            color: 'var(--t-text)',
            borderColor: 'var(--t-border-mid)',
            fontFamily: 'JetBrains Mono, monospace',
            minWidth: 320,
          }}
        />
      </Row>
      <p
        className="max-w-prose text-xs italic"
        style={{ color: 'var(--t-text-fade)', fontFamily: 'Cormorant Garamond, serif' }}
      >
        Remote mode connects to a server-authoritative endpoint over WebSocket.
        Bots, scoring, and trick resolution all happen server-side. Switching
        from local discards in-progress local match state until you switch back.
      </p>
    </div>
  );
}

// ─── Shared row primitives ──────────────────────────────────────────────────

function Row({
  label,
  hint,
  children,
}: {
  readonly label: string;
  readonly hint?: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="grid items-start gap-3 sm:grid-cols-[180px_1fr]">
      <div>
        <div
          className="text-xs font-semibold uppercase tracking-widest"
          style={{
            color: 'var(--t-text-muted)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.18em',
          }}
        >
          {label}
        </div>
        {hint && (
          <div
            className="mt-0.5 text-[11px] italic leading-snug"
            style={{ color: 'var(--t-text-fade)', fontFamily: 'Cormorant Garamond, serif' }}
          >
            {hint}
          </div>
        )}
      </div>
      <div>{children}</div>
    </div>
  );
}

function Toggle({
  label,
  value,
  onChange,
}: {
  readonly label: string;
  readonly value: boolean;
  readonly onChange: (v: boolean) => void;
}) {
  return (
    <Row label={label}>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        onClick={() => onChange(!value)}
        className="flex items-center gap-2 rounded border px-3 py-1.5 text-sm font-semibold uppercase tracking-widest"
        style={{
          background: value ? 'var(--t-border-soft)' : 'transparent',
          color: value ? 'var(--t-gold-bright)' : 'var(--t-text-3)',
          borderColor: value ? 'var(--t-gold)' : 'var(--t-border-mid)',
          fontFamily: 'Outfit, sans-serif',
          letterSpacing: '0.18em',
        }}
      >
        <span
          aria-hidden
          className="inline-block h-3 w-3 rounded-full"
          style={{ background: value ? 'var(--t-gold-bright)' : 'var(--t-text-fade)' }}
        />
        {value ? 'on' : 'off'}
      </button>
    </Row>
  );
}

const selectStyle: React.CSSProperties = {
  background: 'var(--t-panel)',
  color: 'var(--t-text)',
  borderColor: 'var(--t-border-mid)',
  fontFamily: 'Outfit, sans-serif',
};

