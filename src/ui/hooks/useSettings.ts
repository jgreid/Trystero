// Persistent settings hook. Wraps the localStorage layer so the App only
// sees a `[settings, setSettings]` pair and the storage layer is invisible.

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_SETTINGS,
  type MatchSnapshot,
  type PersistedState,
  type SettingsSnapshot,
  loadState,
  saveState,
} from '../data/persistence.js';

export interface UseSettingsResult {
  readonly settings: SettingsSnapshot;
  setSettings(next: SettingsSnapshot): void;
  /** Current game snapshot, if persisted (e.g., refreshed mid-hand). */
  readonly initialGame: MatchSnapshot | null;
  /** Save the current match/hand for resume. */
  persistGame(snap: MatchSnapshot): void;
  /** Clear the persisted game (e.g., on match over). */
  clearGame(): void;
}

export function useSettings(): UseSettingsResult {
  // Read once on mount; mutations write back to localStorage.
  const initialRef = useRef<PersistedState | null>(null);
  if (initialRef.current === null) initialRef.current = loadState();
  const initial = initialRef.current;

  // Merge with defaults so old persisted blobs missing newer fields (e.g.
  // `paused`, added in v4.x) load cleanly without runtime type drift.
  const [settings, setSettingsState] = useState<SettingsSnapshot>(
    initial?.settings ? { ...DEFAULT_SETTINGS, ...initial.settings } : DEFAULT_SETTINGS,
  );
  const gameRef = useRef<MatchSnapshot | null>(initial?.game ?? null);

  useEffect(() => {
    const persisted: PersistedState = gameRef.current
      ? { version: 1, settings, game: gameRef.current }
      : { version: 1, settings };
    saveState(persisted);
  }, [settings]);

  const setSettings = useCallback((next: SettingsSnapshot) => {
    setSettingsState(next);
  }, []);

  const persistGame = useCallback(
    (snap: MatchSnapshot) => {
      gameRef.current = snap;
      saveState({ version: 1, settings, game: snap });
    },
    [settings],
  );

  const clearGame = useCallback(() => {
    gameRef.current = null;
    saveState({ version: 1, settings });
  }, [settings]);

  return {
    settings,
    setSettings,
    initialGame: initial?.game ?? null,
    persistGame,
    clearGame,
  };
}
