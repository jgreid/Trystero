// useMatch — React bridge over the engine.
//
// Holds (matchState, handState) and drives bot turns on a botSpeed cadence.
// For Sprint 0 this is the minimum viable harness: all-bot or human-mixed,
// auto-advance through scoring into the next hand.
//
// Stage-3 multiplayer will eventually replace this with a wire-format
// subscription; for local play (pass-and-play, hot-seat, observation) the
// engine reducer is the source of truth.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyMove,
  dealHand,
  finalizeHand,
  makeMatch,
} from '../../core/engine.js';
import type {
  Card,
  GameDef,
  HandState,
  MatchState,
  Move,
  SeatIndex,
} from '../../core/types.js';
import { mulberry32, unseededPrng } from '../../modules/prng.js';
import type { BotStrategy, BotContext } from '../../bots/types.js';
import { BOT_SPEED_MS } from '../data/names.js';
import type { BotSpeed } from '../data/names.js';

export type SeatConfig = BotStrategy | 'human';

export interface UseMatchOptions {
  readonly def: GameDef;
  readonly seats: readonly [SeatConfig, SeatConfig, SeatConfig, SeatConfig];
  readonly seed?: number;
  readonly botSpeed?: BotSpeed;
  readonly targetScore?: number;
  /** Pause auto-advance after each hand. Useful for hand-summary modals. */
  readonly pauseOnHandEnd?: boolean;
}

export interface HandLogEntry {
  readonly handNumber: number;
  readonly handScores: readonly number[];
  readonly cumulativeScores: readonly number[];
}

export interface UseMatchResult {
  readonly match: MatchState;
  readonly hand: HandState;
  readonly log: readonly HandLogEntry[];
  readonly seats: readonly [SeatConfig, SeatConfig, SeatConfig, SeatConfig];
  /** Submit a move from a human seat. Returns false if the move is illegal. */
  submit(move: Move): boolean;
  /** Force-advance from `scoring` into the next deal (or game over). */
  advance(): void;
  /** Reset and start fresh — keeps seats, optionally new seed. */
  reset(opts?: { seed?: number }): void;
}

/**
 * Drive a Trystero match in React. The hook owns engine state; the caller
 * owns the UI.
 */
export function useMatch(opts: UseMatchOptions): UseMatchResult {
  const { def, seats, seed, botSpeed = 'normal', targetScore, pauseOnHandEnd = false } = opts;

  // RNG: seed for replay, or unseeded for "real" play. Stored in a ref so the
  // identity is stable across renders.
  const rngRef = useRef(seed !== undefined ? mulberry32(seed) : unseededPrng());
  // A per-bot RNG so bot choices don't desync the deal stream. One PRNG per
  // seat, seeded off the same seed-or-random stream.
  const botRngs = useRef(
    [0, 1, 2, 3].map((i) =>
      seed !== undefined ? mulberry32(seed + 1000 + i) : unseededPrng(),
    ),
  );

  const [match, setMatch] = useState<MatchState>(() =>
    makeMatch(def, targetScore !== undefined ? { targetScore } : undefined),
  );
  const [hand, setHand] = useState<HandState>(() => dealHand(def, match, rngRef.current));
  const [log, setLog] = useState<readonly HandLogEntry[]>([]);

  // Re-deal whenever the def changes (caller wants a new game).
  // Reset path is `reset()`; this guard is just for swapping defs entirely.
  const defIdRef = useRef(def.id);
  useEffect(() => {
    if (defIdRef.current === def.id) return;
    defIdRef.current = def.id;
    rngRef.current = seed !== undefined ? mulberry32(seed) : unseededPrng();
    const fresh = makeMatch(def, targetScore !== undefined ? { targetScore } : undefined);
    setMatch(fresh);
    setHand(dealHand(def, fresh, rngRef.current));
    setLog([]);
  }, [def, seed, targetScore]);

  // ─── Move submission ─────────────────────────────────────────────────────

  const submit = useCallback(
    (move: Move): boolean => {
      try {
        const next = applyMove(def, hand, move);
        setHand(next);
        return true;
      } catch (err) {
        // Engine throws InvalidMoveError; surface but don't crash.
        // Bots are deterministic, so failures here are caller bugs.
        // eslint-disable-next-line no-console
        console.warn('[useMatch] illegal move', move, err);
        return false;
      }
    },
    [def, hand],
  );

  // ─── Phase transition: hand done → finalize → deal next ─────────────────

  const advance = useCallback(() => {
    if (hand.phase.kind !== 'scoring') return;
    const nextMatch = finalizeHand(def, hand, match);
    setMatch(nextMatch);
    setLog((prev) => [
      ...prev,
      {
        handNumber: hand.handNumber,
        handScores: hand.phase.kind === 'scoring' ? [...hand.phase.result.handScores] : [],
        cumulativeScores: [...nextMatch.cumulativeScores],
      },
    ]);
    if (nextMatch.winners !== null) return; // match over
    setHand(dealHand(def, nextMatch, rngRef.current));
  }, [def, hand, match]);

  // Auto-advance scoring → next deal unless caller wants to hold for a modal.
  useEffect(() => {
    if (hand.phase.kind !== 'scoring') return;
    if (match.winners !== null) return;
    if (pauseOnHandEnd) return;
    advance();
  }, [hand, match, advance, pauseOnHandEnd]);

  // ─── Bot turn driver ─────────────────────────────────────────────────────

  // Identify whose turn it is. Returns null if it's a human seat, the match is
  // over, or we're in scoring (handled separately).
  const currentBotSeat = useMemo<{ seat: SeatIndex; strategy: BotStrategy } | null>(() => {
    if (match.winners !== null) return null;
    if (hand.phase.kind === 'scoring') return null;

    if (hand.phase.kind === 'bidding') {
      const seat = hand.phase.bidder;
      const cfg = seats[seat];
      return cfg !== 'human' ? { seat, strategy: cfg } : null;
    }
    if (hand.phase.kind === 'playing') {
      const seat = hand.phase.currentPlayer;
      const cfg = seats[seat];
      return cfg !== 'human' ? { seat, strategy: cfg } : null;
    }
    if (hand.phase.kind === 'passing') {
      // Pick the first bot seat that hasn't selected yet.
      const sels = hand.phase.pass.selections;
      for (const i of [0, 1, 2, 3] as const) {
        if (sels[i] !== null) continue;
        const cfg = seats[i];
        if (cfg !== 'human') return { seat: i, strategy: cfg };
      }
      return null;
    }
    return null;
  }, [hand, match, seats]);

  useEffect(() => {
    if (!currentBotSeat) return;
    const { seat, strategy } = currentBotSeat;
    const delay = BOT_SPEED_MS[botSpeed];
    const handle = window.setTimeout(() => {
      const ctx: BotContext = {
        state: hand,
        def,
        seat,
        rng: botRngs.current[seat]!,
      };
      const move = chooseMoveForPhase(strategy, ctx, hand);
      if (move) submit(move);
    }, delay);
    return () => window.clearTimeout(handle);
  }, [currentBotSeat, hand, def, botSpeed, submit]);

  // ─── Reset ───────────────────────────────────────────────────────────────

  const reset = useCallback(
    (resetOpts?: { seed?: number }) => {
      const nextSeed = resetOpts?.seed ?? seed;
      rngRef.current = nextSeed !== undefined ? mulberry32(nextSeed) : unseededPrng();
      botRngs.current = [0, 1, 2, 3].map((i) =>
        nextSeed !== undefined ? mulberry32(nextSeed + 1000 + i) : unseededPrng(),
      );
      const fresh = makeMatch(def, targetScore !== undefined ? { targetScore } : undefined);
      setMatch(fresh);
      setHand(dealHand(def, fresh, rngRef.current));
      setLog([]);
    },
    [def, seed, targetScore],
  );

  return { match, hand, log, seats, submit, advance, reset };
}

// ─── Phase-aware bot move synthesis ────────────────────────────────────────

function chooseMoveForPhase(
  strategy: BotStrategy,
  ctx: BotContext,
  state: HandState,
): Move | null {
  if (state.phase.kind === 'bidding') {
    if (!strategy.chooseBid) {
      throw new Error(`bot ${strategy.id} can't bid but the phase is bidding`);
    }
    const bid = strategy.chooseBid(ctx);
    return { kind: 'bid', seat: ctx.seat, bid };
  }
  if (state.phase.kind === 'passing') {
    if (!strategy.choosePass) {
      throw new Error(`bot ${strategy.id} can't pass but the phase is passing`);
    }
    const cards = strategy.choosePass(ctx);
    return { kind: 'passSelect', seat: ctx.seat, cards };
  }
  if (state.phase.kind === 'playing') {
    const card: Card = strategy.chooseCard(ctx);
    return { kind: 'play', seat: ctx.seat, card };
  }
  return null;
}
