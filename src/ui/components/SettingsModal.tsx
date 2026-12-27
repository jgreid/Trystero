// Settings modal — Rules / Game / Bots / Visual / Network / Save tabs.
//
// This file is the orchestrator: header chrome, tab state, action dispatch.
// Each tab lives under `./SettingsModal/` as its own file so a tab can be
// extended without touching the others.

import '../styles/settings.css';
import { effectiveLobbyUrl } from '../data/buildConfig.js';
import { lazy, Suspense, useState } from 'react';
import type { GameId } from '../data/gameCatalog.js';
import {
  sizedDef,
  withGameSwitch,
  type MatchMode,
  type RemoteRole,
  type SeatStrategyId,
  type SettingsSnapshot,
} from '../data/persistence.js';
import type { BotSpeed } from '../data/names.js';
import { PostHorn } from './PostHorn.js';
import { DEFAULT_BRIDGE_SYSTEM } from '../data/bidCardSeats.js';
import { BotsTab } from './SettingsModal/BotsTab.js';
import { GameTab } from './SettingsModal/GameTab.js';
import { RulesTab } from './SettingsModal/RulesTab.js';
import { VisualTab } from './SettingsModal/VisualTab.js';
import { backdropClose, useDialog } from '../hooks/useDialog.js';
import { useFit } from '../hooks/useFit.js';

// The Network tab (hosting, joining, the lobby) is the largest tab and the
// last one a player opens: its own chunk, so this one stays inside its budget
// (the deploy build of 2026-12-09 put the modal at 6.00 KB of 6).
const NetworkTab = lazy(() =>
  import('./SettingsModal/NetworkTab.js').then((m) => ({ default: m.NetworkTab })),
);

// Saving and restoring progress (data/backup.ts): lazy for the same reason.
const ProgressTab = lazy(() =>
  import('./SettingsModal/ProgressTab.js').then((m) => ({ default: m.ProgressTab })),
);

type Tab = 'rules' | 'game' | 'bots' | 'visual' | 'network' | 'save';
const TABS: readonly Tab[] = ['rules', 'game', 'bots', 'visual', 'network', 'save'];

interface SettingsModalProps {
  readonly settings: SettingsSnapshot;
  readonly onChange: (next: SettingsSnapshot) => void;
  readonly onClose: () => void;
  /**
   * Why the game can't be changed from here (remote mode: the room decides),
   * or absent. The Game tab shows it instead of the picker.
   */
  readonly gameLocked?: string;
  /** "Copy diagnostics" text for the Rules tab footer (E5), built at click time. */
  readonly diagnostics?: () => string;
  /**
   * Opened by "Full rules" on a game's intro: the modal starts on the Rules
   * tab and that tab shows this game, which need not be the one at the table.
   */
  readonly rulesFor?: GameId;
}

export function SettingsModal({ settings, onChange, onClose, gameLocked, diagnostics, rulesFor }: SettingsModalProps) {
  const [tab, setTab] = useState<Tab>(rulesFor !== undefined ? 'rules' : 'game');
  const dialogRef = useDialog<HTMLDivElement>(onClose);

  const setGameId = (gameId: GameId) => onChange(withGameSwitch(settings, gameId));
  const setSeat = (idx: 0 | 1 | 2 | 3, strategy: SeatStrategyId) => {
    const seats: [SeatStrategyId, SeatStrategyId, SeatStrategyId, SeatStrategyId] = [...settings.seats];
    seats[idx] = strategy;
    onChange({ ...settings, seats });
  };
  const setBotSpeed = (botSpeed: BotSpeed) => onChange({ ...settings, botSpeed });
  /** A setting that is absent at its default: set it, or take it out of the save. */
  const setOptional = <K extends 'sound' | 'textSize' | 'contrast' | 'fourColour' | 'look' | 'targetScore' | 'errorReports' | 'regulars' | 'claudeSeat'>(key: K, value: SettingsSnapshot[K] | undefined, more?: Partial<SettingsSnapshot>): void => {
    const rest: Record<string, unknown> = { ...settings, ...more };
    delete rest[key];
    onChange((value === undefined ? rest : { ...rest, [key]: value }) as unknown as SettingsSnapshot);
  };
  const setReducedMotion = (reducedMotion: boolean) => onChange({ ...settings, reducedMotion });
  const setShowAllHands = (showAllHands: boolean) => onChange({ ...settings, showAllHands });
  const setShowBotReasoning = (showBotReasoning: boolean) =>
    onChange({ ...settings, showBotReasoning });
  const setShowBotSpeech = (showBotSpeech: boolean) => onChange({ ...settings, showBotSpeech });
  const setMode = (mode: MatchMode) => onChange({ ...settings, mode });
  const setRemoteUrl = (remoteUrl: string) => onChange({ ...settings, remoteUrl });
  const setLobbyUrl = (lobbyUrl: string) => onChange({ ...settings, lobbyUrl });
  const setRemoteRole = (remoteRole: RemoteRole) => onChange({ ...settings, remoteRole });
  const setRemoteName = (remoteName: string) => onChange({ ...settings, remoteName });
  // One write for both fields: `onChange` replaces the whole snapshot and each
  // setter above spreads the SAME `settings` closure, so two back-to-back calls
  // would have the second silently undo the first (the freshly minted room URL
  // lost to a stale spread). Creating a match sets the room and the role together.
  const setRemoteRoom = (remoteUrl: string, remoteRole: RemoteRole) =>
    onChange({ ...settings, remoteUrl, remoteRole });
  const setTargetScore = (targetScore: number | undefined) => setOptional('targetScore', targetScore);

  const fitRef = useFit<HTMLDivElement>();
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-2 sm:p-4"
      style={{ background: 'var(--t-modal-backdrop)' }}
      // Mouse-only convenience: keyboard users close with Escape (useDialog).
      role="presentation"
      onClick={backdropClose(onClose)}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="relative my-auto w-full min-w-0 rounded-lg p-4 sm:p-5"
        style={{
          maxWidth: 720,
          background: 'var(--t-modal-bg)',
          border: '1px solid var(--t-gold)',
          boxShadow: '0 0 60px rgba(201,169,97,0.2)',
        }}
      >
       {/* Set a step smaller while a tab is a little taller than the window (hooks/useFit.ts); a page of rules to read scrolls. */}
       <div ref={fitRef}>
        {/* One row on a wide screen: the title, the tabs, the way out. On a phone the tabs wrap under the title. */}
        <div className="mb-3 flex flex-wrap items-center gap-x-5 border-b" style={{ borderColor: 'var(--t-border-soft)' }}>
          <div className="flex items-center gap-3">
            <PostHorn size={24} style={{ color: 'var(--t-gold)' }} />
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
          <div className="order-last flex w-full flex-wrap gap-1 sm:order-none sm:w-auto sm:flex-1">
            {TABS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTab(t)}
                className="min-h-11 rounded-t-md px-3 py-2 text-xs font-semibold uppercase tracking-widest transition-colors"
                style={{
                  color: tab === t ? 'var(--t-gold-bright)' : 'var(--t-text-muted)',
                  background: tab === t ? 'var(--t-border-soft)' : 'transparent',
                  borderBottom: tab === t ? '2px solid var(--t-gold)' : '2px solid transparent',
                  fontFamily: 'Outfit, sans-serif',
                  letterSpacing: '0.08em',
                }}
              >
                {t}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="t-hover-text ml-auto flex sm:ml-0 min-h-11 min-w-11 items-center justify-center rounded-sm p-1 transition-colors"
            style={{ color: 'var(--t-text-muted)' }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="6" y1="6" x2="18" y2="18" />
              <line x1="6" y1="18" x2="18" y2="6" />
            </svg>
          </button>
        </div>

        <div className="min-h-[280px]">
          {tab === 'rules' && (
            <RulesTab gameId={rulesFor ?? settings.gameId} {...(diagnostics ? { diagnostics } : {})} />
          )}
          {tab === 'game' && (
            <GameTab
              gameId={settings.gameId}
              targetScore={settings.targetScore}
              onChangeGameId={setGameId}
              onChangeTargetScore={setTargetScore}
              bridgeSystem={settings.bridgeSystem ?? DEFAULT_BRIDGE_SYSTEM}
              onChangeBridgeSystem={(bridgeSystem) => onChange({ ...settings, bridgeSystem })}
              {...(settings.houseRules?.[settings.gameId] !== undefined ? { houseRules: settings.houseRules[settings.gameId] } : {})}
              onChangeHouseRule={(ruleId, on) =>
                onChange({
                  ...settings,
                  houseRules: {
                    ...settings.houseRules,
                    [settings.gameId]: { ...settings.houseRules?.[settings.gameId], [ruleId]: on },
                  },
                })
              }
              {...(gameLocked !== undefined ? { locked: gameLocked } : {})}
            />
          )}
          {tab === 'bots' && (
            <BotsTab
              gameId={settings.gameId}
              seats={settings.seats}
              players={sizedDef(settings, settings.gameId).seatCount ?? 4}
              botSpeed={settings.botSpeed}
              showAllHands={settings.showAllHands}
              showBotReasoning={settings.showBotReasoning}
              showBotSpeech={settings.showBotSpeech}
              onChangeSeat={setSeat}
              onChangeBotSpeed={setBotSpeed}
              onChangeShowAllHands={setShowAllHands}
              onChangeShowBotReasoning={setShowBotReasoning}
              onChangeShowBotSpeech={setShowBotSpeech}
              {...(effectiveLobbyUrl(settings.lobbyUrl) !== ''
                ? {
                    claude: {
                      regulars: settings.regulars === true,
                      seat: settings.claudeSeat === true,
                      onRegulars: (v: boolean) => setOptional('regulars', v ? true : undefined),
                      onSeat: (v: boolean) => setOptional('claudeSeat', v ? true : undefined),
                    },
                  }
                : {})}
            />
          )}
          {tab === 'visual' && (
            <VisualTab
              theme={settings.theme}
              reducedMotion={settings.reducedMotion}
              onChangeReducedMotion={setReducedMotion}
              density={settings.density?.[settings.gameId] ?? 'play'}
              onChangeDensity={(d) => onChange({ ...settings, density: { ...settings.density, [settings.gameId]: d } })}
              cardPlay={settings.cardPlay ?? 'auto'}
              onChangeCardPlay={(cardPlay) => onChange({ ...settings, cardPlay })}
              sound={settings.sound === true}
              onChangeSound={(on) => setOptional('sound', on ? true : undefined)}
              textSize={settings.textSize ?? 'standard'}
              onChangeTextSize={(size) => setOptional('textSize', size === 'standard' ? undefined : size)}
              contrast={settings.contrast === true}
              onChangeContrast={(on) => setOptional('contrast', on ? true : undefined)}
              fourColour={settings.fourColour === true}
              onChangeFourColour={(on) => setOptional('fourColour', on ? true : undefined)}
              look={settings.look ?? 'parlor'}
              onChangeTable={(look, theme) => setOptional('look', look === 'parlor' ? undefined : look, { theme })}
            />
          )}
          {tab === 'network' && (
            <Suspense fallback={null}>
              <NetworkTab
                mode={settings.mode}
                gameId={settings.gameId}
                {...(settings.houseRules?.[settings.gameId] !== undefined ? { houseRules: settings.houseRules[settings.gameId] } : {})}
                remoteUrl={settings.remoteUrl}
                lobbyUrl={settings.lobbyUrl}
                remoteRole={settings.remoteRole}
                remoteName={settings.remoteName}
                errorReports={settings.errorReports !== false}
                onChangeErrorReports={(on) => setOptional('errorReports', on ? undefined : false)}
                onChangeMode={setMode}
                onChangeRemoteName={setRemoteName}
                onChangeRemoteUrl={setRemoteUrl}
                onChangeLobbyUrl={setLobbyUrl}
                onChangeRemoteRole={setRemoteRole}
                onChangeRemoteRoom={setRemoteRoom}
              />
            </Suspense>
          )}
          {tab === 'save' && (
            <Suspense fallback={null}>
              <ProgressTab />
            </Suspense>
          )}
        </div>
       </div>
      </div>
    </div>
  );
}
