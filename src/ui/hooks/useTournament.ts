// Tournament hook. Owns the tournament-run state machine + the cumulative
// per-(game, seats) history. Extracted from App.tsx so the local-vs-remote
// match swap stays clean: only the local mode runs tournaments today, and
// the remote shell doesn't have to drag tournament wiring along.
//
// Lifecycle:
//   - `runTournament(N)` kicks off N hands via runTournamentChunked.
//   - `tournament.active === true` while in progress; UI reads `completed/
//     target/startedAt` for the progress widget.
//   - On completion, `tournament` becomes `{ active: false, thisRun }` so a
//     summary modal can render. `closeTournamentSummary()` clears it.
//   - `cumulativeHistory` accumulates results across runs keyed by
//     `cumulativeKey(gameId, seats)` so swapping seat lineups starts fresh.
//
// Aborting via `stopTournament()` cancels the in-flight handle. The promise
// still resolves with whatever results were emitted before abort.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameDef } from '../../core/types.js';
import {
  cumulativeKey,
  runTournamentChunked,
  type AsyncRunHandle,
  type HandResult,
} from '../data/tournament.js';
import type { SeatStrategyId } from '../data/persistence.js';

export type TournamentSlot =
  | null
  | { readonly active: true; readonly target: number; readonly completed: number; readonly startedAt: number }
  | {
      readonly active: false;
      readonly thisRun: readonly HandResult[];
      /**
       * The cumulativeKey the run's results were filed under — captured at
       * run START. The summary must read cumulative history through this key:
       * Settings stays usable mid-run, so the current (gameId, seats) may
       * have changed while the run kept simulating the old lineup.
       */
      readonly key: string;
    };

export interface UseTournamentOptions {
  readonly def: GameDef;
  readonly gameId: string;
  readonly seats: readonly [SeatStrategyId, SeatStrategyId, SeatStrategyId, SeatStrategyId];
}

export interface UseTournamentResult {
  readonly tournament: TournamentSlot;
  readonly cumulativeHistory: Readonly<Record<string, readonly HandResult[]>>;
  readonly runTournament: (target: number) => void;
  readonly stopTournament: () => void;
  readonly closeTournamentSummary: () => void;
}

export function useTournament({
  def,
  gameId,
  seats,
}: UseTournamentOptions): UseTournamentResult {
  const [cumulativeHistory, setCumulativeHistory] = useState<
    Readonly<Record<string, readonly HandResult[]>>
  >({});
  const [tournament, setTournament] = useState<TournamentSlot>(null);
  const handleRef = useRef<AsyncRunHandle | null>(null);
  const mountedRef = useRef(true);

  // On unmount, abort the in-flight run so its setTimeout-driven chunk chain
  // stops burning CPU, and flip the mounted flag so the `done` continuation
  // below doesn't setState on an unmounted component.
  useEffect(() => () => {
    mountedRef.current = false;
    handleRef.current?.abort();
  }, []);

  const runTournament = useCallback(
    (target: number) => {
      if (tournament?.active) return;
      const seatsKey = cumulativeKey(gameId, seats);
      setTournament({ active: true, target, completed: 0, startedAt: Date.now() });
      const handle = runTournamentChunked({ def, seats, target }, (completed) => {
        setTournament((cur) => (cur && cur.active ? { ...cur, completed } : cur));
      });
      handleRef.current = handle;
      // `done` never rejects (it resolves with partial results on abort).
      void handle.done.then((results) => {
        handleRef.current = null;
        if (!mountedRef.current) return;
        setCumulativeHistory((prev) => {
          const existing = prev[seatsKey] ?? [];
          return { ...prev, [seatsKey]: [...existing, ...results] };
        });
        setTournament({ active: false, thisRun: results, key: seatsKey });
      });
    },
    [def, gameId, seats, tournament],
  );

  const stopTournament = useCallback(() => {
    handleRef.current?.abort();
  }, []);

  const closeTournamentSummary = useCallback(() => {
    setTournament(null);
  }, []);

  return { tournament, cumulativeHistory, runTournament, stopTournament, closeTournamentSummary };
}
