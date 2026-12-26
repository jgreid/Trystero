// useMatch — React bridge over the engine.
//
// Holds (matchState, handState) and drives bot turns on a botSpeed cadence.
// Seats are configured by strategy id (BotStrategyId | 'human') so the hook
// can be hydrated from a JSON snapshot.
//
// Deal seeds (V3_HARDENING_PLAN E5): every hand is dealt from its own 32-bit
// seed — `dealHand(def, match, mulberry32(dealSeed))` — drawn from Web Crypto,
// or from a stream seeded by the `seed` option (tests, e2e, `?seed=`). The
// current hand's seed is exposed, kept in the snapshot, and shown in
// Diagnostics, so "that hand was weird" names a reproducible deal.

import { stepDown } from '../../bots/form.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyMove,
  dealHand,
  finalizeHand,
  makeMatch,
} from '../../core/engine.js';
import type {
  GameDef,
  HandState,
  MatchAux,
  MatchState,
  Move,
  ReferenceResult,
  SeatIndex,
} from '../../core/types.js';
import { applyBotMoveWithFallback, fallbackMove } from '../../core/botMove.js';
import { mulberry32 } from '../../modules/prng.js';
import { toldMover } from '../../wire/view.js';
import { unseededPrng } from '../data/unseededPrng.js';
import { BOTS } from '../../bots/index.js';
import type { BotStrategy } from '../../bots/types.js';
import { BotRunner } from '../data/botRunner.js';
import type { BiddingAgreements } from '../../bots/bridgeSystems.js';
import { ReferenceRunner, otherTableStrategies } from '../data/referenceRunner.js';
import { isDealOf } from '../../core/reference.js';
import type { BotReply } from '../workers/botProtocol.js';
import { BOT_SPEED_MS } from '../data/names.js';
import { humansAllOut } from '../data/handoff.js';
import type { BotSpeed } from '../data/names.js';
import type { SeatStrategyId } from '../data/persistence.js';

export type SeatConfigId = SeatStrategyId;

export interface UseMatchOptions {
  readonly def: GameDef;
  readonly seats: readonly [SeatConfigId, SeatConfigId, SeatConfigId, SeatConfigId];
  readonly seed?: number;
  readonly botSpeed?: BotSpeed;
  readonly targetScore?: number;
  /** House-rule choices for the next match (unknown ids dropped by `makeMatch`); like `targetScore`, applied at the next deal of a new match. */
  readonly houseRules?: Readonly<Record<string, boolean>>;
  /** A staged co-operative game (`GameDef.coop.stages`): the stage a new match starts at. Absent: the first. */
  readonly startStage?: number;
  readonly pauseOnHandEnd?: boolean;
  /**
   * Observation-mode pause. When true, the bot turn driver is gated until the
   * caller invokes `stepOnce()`. The caller is expected to ignore the flag
   * when a human owns the active seat.
   */
  readonly paused?: boolean;
  /**
   * Play the rest of the match out at once, but only while every human seat
   * is out of play (`humansAllOut`): bots move with no delay and no
   * trick hold, and a finished hand advances without waiting for Continue
   * (`pauseOnHandEnd` is ignored). For a player knocked out of an
   * elimination game, who has nothing left to decide. Bot turns still
   * yield to the event loop between moves, so the page stays responsive.
   */
  readonly fastForward?: boolean;
  /**
   * Take-backs (the 3.1 redesign). `true` (the default) is the misclick window:
   * after a human's move the next bot waits at least `TAKE_BACK_WINDOW_MS`,
   * and until the next move lands `takeBack()` restores the hand as it was.
   * `'solo'` adds, for one human against bots, `SOLO_TAKE_BACKS` take-backs a
   * hand: on their turn, `takeBack()` rewinds to before their last move (and
   * the bots' moves since), one move per take-back. Misclick-window undos are
   * free. Never across a hand boundary: a move that ends the hand is final.
   * `false` turns both off.
   */
  readonly takeBack?: boolean | 'solo';
  /** How long the misclick window holds the next bot (default `TAKE_BACK_WINDOW_MS`; Expert density uses 500 ms). */
  readonly takeBackWindowMs?: number;
  /** Bridge: each partnership's bidding system, read by the bots' bidder. Absent: Standard American. */
  readonly agreements?: BiddingAgreements;
  /**
   * The seats' names, where the bots at this table are its regulars: each
   * plays with the temperament its name draws (bots/temperament.ts). Absent
   * (a seeded table, a guided hand): every bot plays the even temperament.
   */
  readonly seatNames?: readonly string[] | undefined;
  /**
   * The seats whose regular is in one of its worst games (bots/form.ts): each
   * plays the bot one level below its own. Absent: every seat plays its own.
   */
  readonly offSeats?: readonly boolean[] | undefined;
  /**
   * A second opinion on a bot's move (the Claude seat): called with the move
   * the seat's own bot chose, it may answer with another to play instead, or
   * null to keep the bot's. Whatever comes back is re-validated like any bot
   * move, and the bot's own move is played if the answer is late or fails, so
   * the seat always has a legal move. Return null (not a promise) to stay out
   * of a turn altogether.
   */
  readonly secondOpinion?: ((seat: SeatIndex, hand: HandState, move: Move) => Promise<Move | null> | null) | undefined;
  /** Optional snapshot to revive from. If present, dealHand is NOT called. */
  readonly snapshot?: { match: MatchState; hand: HandState; dealSeed?: number } | undefined;
  /** Called whenever (match, hand) changes — caller uses this to persist. */
  readonly onChange?: (snap: { match: MatchState; hand: HandState; dealSeed?: number }) => void;
  /**
   * Called after a bot's move is submitted (after applyMove). The caller can
   * use this to wire speech / animation events. Not fired for human moves.
   */
  readonly onBotMove?: (info: {
    seat: SeatIndex;
    strategyId: string;
    move: Move;
    prevHand: HandState;
    nextHand: HandState;
  }) => void;
  /**
   * A bot failed its turn (E7): its strategy threw, or its turn never fired
   * (the watchdog). A legal fallback move was played in its place, so the
   * table never wedges; the caller tells the player.
   */
  readonly onBotError?: (info: {
    seat: SeatIndex;
    strategyId: string;
    kind: 'threw' | 'stalled';
    error?: unknown;
  }) => void;
}

/**
 * How long a bot's turn may go without a move before the watchdog steps in:
 * first it re-schedules the turn, and if that also produces nothing it plays
 * the guaranteed-legal fallback (E7).
 */
export const BOT_WATCHDOG_MS = 10_000;
/**
 * The watchdog's budget while the bot's lazily loaded engine (the Strategist's
 * Bridge chunk) is still on its way: a slow phone on a slow network can take
 * longer than `BOT_WATCHDOG_MS` to fetch it, and that is a wait, not a stall
 * (R20). A load that never completes is still caught, just later.
 */
export const BOT_PREPARE_WATCHDOG_MS = 30_000;

export interface HandLogEntry {
  readonly handNumber: number;
  readonly handScores: readonly number[];
  readonly cumulativeScores: readonly number[];
  /** The scored hand's per-seat breakdown (the IMP scorecard reads each board's contract, score and IMPs from it). */
  readonly breakdown?: readonly unknown[];
}

export interface UseMatchResult {
  readonly match: MatchState;
  readonly hand: HandState;
  readonly log: readonly HandLogEntry[];
  readonly seats: readonly [SeatConfigId, SeatConfigId, SeatConfigId, SeatConfigId];
  /** Submit a move from a human seat. Returns false if the move is illegal. */
  submit(move: Move): boolean;
  /** Force-advance from `scoring` into the next deal (or game over). */
  advance(): void;
  /**
   * Reset and start fresh — keeps seats, optionally new seed. `dealSeed`
   * deals the first hand from exactly that deal (a lesson's deal) and seeds
   * the bots from it; later hands are dealt as usual.
   */
  reset(opts?: { seed?: number; dealSeed?: number }): void;
  /**
   * What `strategyId` would do for `seat` in the hand on the table, thought
   * out where the bots think (the coach asks this for the player's own seat).
   * Null when the bot fails or has no move.
   */
  consult(strategyId: string, seat: SeatIndex, rngState: number): Promise<Move | null>;
  /**
   * One-shot bypass for `paused`: lets the current pending bot turn fire
   * exactly once, then re-engages the pause gate. No-op when not paused or
   * when no bot turn is pending.
   */
  stepOnce(): void;
  /** Clear the hand-history log (stats panel reset) without re-dealing. */
  resetStats(): void;
  /**
   * True for ~TRICK_HOLD_MS after a trick is resolved by the engine. While
   * true, the bot driver pauses and the UI should keep the just-completed
   * trick visible. Restores V3's 1400ms "see the trick" beat that V4's
   * atomic applyPlay otherwise erased.
   */
  readonly trickHoldActive: boolean;
  /** The seed the current hand was dealt from; null for a hand revived from a save that predates seeds. */
  readonly dealSeed: number | null;
  /**
   * The other table (Duplicate Bridge (IMPs)) is still being played for this scored
   * hand: its IMPs are not in yet, so hold the summary. False for every def
   * without one, and once the other table failed (the board then shows its
   * swing-against-zero fallback).
   */
  readonly otherTablePending: boolean;
  /** `takeBack()` would undo something now: the misclick window is open, or (solo) a rewind is available. */
  readonly canTakeBack: boolean;
  /** Which take-back is on offer: the free misclick window, a counted solo rewind, or none. */
  readonly takeBackKind: 'window' | 'rewind' | null;
  /** Solo: take-backs left this hand (null when the table isn't solo). */
  readonly takeBacksLeft: number | null;
  /** Undo the human's last move (see `takeBack` in the options); a no-op when `canTakeBack` is false. */
  takeBack(): void;
}

/** A fresh 32-bit deal seed from Web Crypto (Math.random only where there is none). */
function cryptoSeed(): number {
  const c = (globalThis as { crypto?: typeof globalThis.crypto }).crypto;
  if (c && typeof c.getRandomValues === 'function') return c.getRandomValues(new Uint32Array(1))[0]!;
  return Math.floor(unseededPrng().next() * 2 ** 32) >>> 0;
}

const resolveBot = (id: SeatConfigId): BotStrategy | null => {
  if (id === 'human') return null;
  const bot = BOTS[id];
  if (!bot) throw new Error(`useMatch: no bot registered for strategy "${id}"`);
  return bot;
};

/** `makeMatch` options from the optional target and house-rule choices (exactOptionalPropertyTypes: no undefined keys). */
const matchOptions = (
  targetScore: number | undefined,
  houseRules: Readonly<Record<string, boolean>> | undefined,
  aux?: MatchAux,
): { targetScore?: number; houseRules?: Readonly<Record<string, boolean>>; aux?: MatchAux } => ({
  ...(targetScore !== undefined ? { targetScore } : {}),
  ...(houseRules !== undefined ? { houseRules } : {}),
  ...(aux !== undefined ? { aux } : {}),
});

/** The accumulator that starts a staged co-operative game at `stage`; undefined for any other game or no stage. */
const stageAux = (def: GameDef, stage: number | undefined): MatchAux | undefined =>
  stage !== undefined ? def.coop?.stages?.startAt(stage) : undefined;

export function useMatch(opts: UseMatchOptions): UseMatchResult {
  const {
    def,
    seats,
    seed,
    botSpeed = 'normal',
    targetScore,
    houseRules,
    startStage,
    pauseOnHandEnd = false,
    paused = false,
    fastForward: fastForwardRequested = false,
    snapshot,
    onChange,
    onBotMove,
    onBotError,
    takeBack: takeBackPolicy = true,
    takeBackWindowMs = TAKE_BACK_WINDOW_MS,
  } = opts;
  const takeBackEnabled = takeBackPolicy !== false;
  const solo = takeBackPolicy === 'solo';
  // Read at decision time (a ref, so a change takes effect on the next call
  // without re-running the turn driver).
  const agreementsRef = useRef(opts.agreements);
  agreementsRef.current = opts.agreements;
  const seatNamesRef = useRef(opts.seatNames);
  seatNamesRef.current = opts.seatNames;
  const offSeatsRef = useRef(opts.offSeats);
  offSeatsRef.current = opts.offSeats;
  const secondOpinionRef = useRef(opts.secondOpinion);
  secondOpinionRef.current = opts.secondOpinion;
  const onBotErrorRef = useRef(onBotError);
  onBotErrorRef.current = onBotError;

  // Where deal seeds come from: a stream seeded by `seed`, else Web Crypto.
  const seedStream = useRef(seed !== undefined ? mulberry32(seed) : null);
  const nextDealSeed = (): number =>
    seedStream.current !== null ? Math.floor(seedStream.current.next() * 2 ** 32) >>> 0 : cryptoSeed();
  // The first deal happens inside the `hand` initializer; its seed seeds the
  // `dealSeed` state below.
  const firstSeedRef = useRef<number | null>(null);
  const botRngs = useRef(
    [0, 1, 2, 3, 4, 5].map((i) =>
      seed !== undefined ? mulberry32(seed + 1000 + i) : unseededPrng(),
    ),
  );

  const [match, setMatch] = useState<MatchState>(() => {
    if (snapshot) return snapshot.match;
    return makeMatch(def, matchOptions(targetScore, houseRules, stageAux(def, startStage)));
  });
  const [hand, setHand] = useState<HandState>(() => {
    if (snapshot) return snapshot.hand;
    firstSeedRef.current = nextDealSeed();
    return dealHand(def, match, mulberry32(firstSeedRef.current));
  });
  // Fast-forward only ever runs for a table nobody human is still playing at.
  const fastForward = fastForwardRequested && match.winners === null && humansAllOut(hand, seats);
  const [dealSeed, setDealSeed] = useState<number | null>(() =>
    snapshot ? (snapshot.dealSeed ?? null) : firstSeedRef.current,
  );
  /** Deal `m`'s next hand from a fresh seed, recording the seed. */
  const deal = (d: GameDef, m: MatchState): HandState => {
    const s = nextDealSeed();
    setDealSeed(s);
    return dealHand(d, m, mulberry32(s));
  };
  const [log, setLog] = useState<readonly HandLogEntry[]>([]);
  // The hand on screen, for a bot answer that arrives after it moved on.
  const latestHand = useRef(hand);
  latestHand.current = hand;
  // Where the bots think: a Web Worker when there is one (E9). One per table.
  const [runner] = useState(() => new BotRunner());
  useEffect(() => () => runner.dispose(), [runner]);

  // ─── The other table (GameDef.referenceTable, Duplicate Bridge (IMPs)) ───────────
  // Each deal is also played by bots at a second table, on its own worker,
  // while the player plays this one. The deal is re-made from its seed (the
  // match it was dealt from is still `match` until the hand is finalized),
  // checked against the hand on the table, and the result re-scores the hand
  // once it reaches `scoring` (scoring is pure, so re-running it with the
  // reference is exact).
  const [refRunner] = useState(() => new ReferenceRunner());
  useEffect(() => () => refRunner.dispose(), [refRunner]);
  const [otherTable, setOtherTable] = useState<{ key: string; result: ReferenceResult | null } | null>(null);
  const otherTableKey = def.referenceTable && dealSeed !== null ? `${def.id}:${match.handNumber}:${dealSeed}` : null;
  const otherTableLineup = otherTableStrategies(seats).join(',');
  useEffect(() => {
    if (otherTableKey === null || dealSeed === null || latestHand.current.reference !== undefined) return;
    let live = true;
    const dealt = dealHand(def, match, mulberry32(dealSeed));
    if (!isDealOf(dealt, latestHand.current)) {
      console.error('[useMatch] the other table could not re-make this deal; scoring it against zero');
      setOtherTable({ key: otherTableKey, result: null });
      return;
    }
    void refRunner.play(def.id, dealt, otherTableStrategies(seats)).then((result) => {
      if (live) setOtherTable({ key: otherTableKey, result });
    });
    return () => {
      live = false;
    };
    // One run per deal (and per other-table lineup); `match`, `seats` and the
    // hand are read for that deal only.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the deal
  }, [otherTableKey, otherTableLineup, refRunner]);
  const otherTableReady = otherTable !== null && otherTable.key === otherTableKey;
  useEffect(() => {
    if (!def.referenceTable || hand.phase.kind !== 'scoring' || hand.reference !== undefined) return;
    if (!otherTableReady || otherTable.result === null) return;
    const withRef: HandState = { ...hand, reference: otherTable.result };
    setHand({ ...withRef, phase: { kind: 'scoring', result: def.scoring(withRef) } });
  }, [def, hand, otherTable, otherTableReady]);
  const otherTablePending =
    def.referenceTable !== undefined &&
    otherTableKey !== null &&
    hand.phase.kind === 'scoring' &&
    hand.reference === undefined &&
    !(otherTableReady && otherTable.result === null);

  // ─── Bubble (match, hand) up to caller for persistence ──────────────────
  useEffect(() => {
    onChange?.({ match, hand, ...(dealSeed !== null ? { dealSeed } : {}) });
  }, [match, hand, dealSeed, onChange]);

  // ─── Re-deal on def-id change ────────────────────────────────────────────
  // `seed` and `targetScore` are intentionally NOT in the dep array: changes
  // to them take effect on the next reset() call, not mid-match. The current
  // values are read at re-deal time. Adding them here would create
  // surprising no-op renders (the early-return on def.id sameness would
  // swallow them silently).
  // The table's size is part of which game this is: the same id at another size is another deal.
  const defKey = `${def.id}/${def.seatCount ?? 4}`;
  const defIdRef = useRef(defKey);
  const latestSeed = useRef(seed);
  const latestTarget = useRef(targetScore);
  const latestRules = useRef(houseRules);
  latestSeed.current = seed;
  latestTarget.current = targetScore;
  latestRules.current = houseRules;
  const latestStage = useRef(startStage);
  latestStage.current = startStage;
  useEffect(() => {
    if (defIdRef.current === defKey) return;
    defIdRef.current = defKey;
    seedStream.current = latestSeed.current !== undefined ? mulberry32(latestSeed.current) : null;
    // Reseed the bot RNGs too, matching reset(): otherwise a game switch would
    // leave bots running from their previously-advanced state rather than a
    // deterministic reseed derived from the current seed.
    botRngs.current = [0, 1, 2, 3, 4, 5].map((i) =>
      latestSeed.current !== undefined ? mulberry32(latestSeed.current + 1000 + i) : unseededPrng(),
    );
    const fresh = makeMatch(def, matchOptions(latestTarget.current, latestRules.current, stageAux(def, latestStage.current)));
    setMatch(fresh);
    setHand(deal(def, fresh));
    setRewind(EMPTY_REWIND);
    setLog([]);
    // `deal` reads refs only; it is a fresh closure each render by design.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- def-change only; seed/target apply on the next deal
  }, [def]);

  // ─── Take-back (the misclick window) ─────────────────────────────────────
  // The hand before and after the human's last move. Open while the hand on
  // screen is still `after`: any later move (a bot's, another human's, a new
  // deal) closes it, because `hand` no longer matches.
  // At a hot-seat table the window also closes when the turn passes to a
  // different human, who must not undo someone else's move.
  const [lastHumanMove, setLastHumanMove] = useState<{ before: HandState; after: HandState; mover: SeatIndex } | null>(
    null,
  );
  const nextActor = actingSeat(def, hand);
  const windowOpen =
    takeBackEnabled &&
    lastHumanMove !== null &&
    lastHumanMove.after === hand &&
    !fastForward &&
    (nextActor === null || seats[nextActor] !== 'human' || nextActor === lastHumanMove.mover);

  // Solo rewinds: the hand before each of the human's moves this hand (the
  // last SOLO_TAKE_BACKS of them), and how many take-backs the hand has used.
  // Cleared on every deal; a move that ends the hand empties it.
  const [rewind, setRewind] = useState<RewindState>(EMPTY_REWIND);
  const rewindTop = rewind.stack.at(-1) ?? null;
  const canRewind =
    solo &&
    !windowOpen &&
    rewindTop !== null &&
    rewindTop.handNumber === hand.handNumber &&
    rewind.used < SOLO_TAKE_BACKS &&
    hand.phase.kind !== 'scoring' &&
    !fastForward &&
    // Only on the human's own turn: never under a bot that is mid-decision.
    nextActor !== null &&
    seats[nextActor] === 'human';
  const canTakeBack = windowOpen || canRewind;
  const takeBackKind: 'window' | 'rewind' | null = windowOpen ? 'window' : canRewind ? 'rewind' : null;
  const takeBacksLeft = solo ? Math.max(0, SOLO_TAKE_BACKS - rewind.used) : null;

  // ─── Move submission ─────────────────────────────────────────────────────
  const submit = useCallback(
    (move: Move): boolean => {
      try {
        const next = applyMove(def, hand, move);
        setHand(next);
        // A move that ends the hand is final (no take-back across a hand boundary),
        // and so is one that showed its mover something: a dummy, a kitty, the answer to a call.
        const mover = def.controllerForSeat ? def.controllerForSeat(hand, move.seat) : move.seat;
        const final = next.phase.kind === 'scoring' || toldMover(hand, next, mover);
        setLastHumanMove(final ? null : { before: hand, after: next, mover });
        setRewind((r) =>
          final
            ? { stack: [], used: r.used }
            : { stack: [...r.stack, { before: hand, handNumber: hand.handNumber }].slice(-SOLO_TAKE_BACKS), used: r.used },
        );
        return true;
      } catch (err) {
         
        console.warn('[useMatch] illegal move', move, err);
        return false;
      }
    },
    [def, hand],
  );

  // ─── scoring → next deal ────────────────────────────────────────────────
  const advance = useCallback(() => {
    if (hand.phase.kind !== 'scoring') return;
    if (otherTablePending) return;
    const nextMatch = finalizeHand(def, hand, match);
    setMatch(nextMatch);
    setLog((prev) => [
      ...prev,
      {
        handNumber: hand.handNumber,
        handScores: hand.phase.kind === 'scoring' ? [...hand.phase.result.handScores] : [],
        cumulativeScores: [...nextMatch.cumulativeScores],
        breakdown: hand.phase.kind === 'scoring' ? hand.phase.result.breakdown : [],
      },
    ]);
    if (nextMatch.winners !== null) return;
    setHand(deal(def, nextMatch));
    setRewind(EMPTY_REWIND);
    // `deal` reads refs only (see the def-change effect).
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `deal` reads refs only
  }, [def, hand, match, otherTablePending]);

  useEffect(() => {
    if (hand.phase.kind !== 'scoring') return;
    if (match.winners !== null) return;
    if (otherTablePending) return;
    if (pauseOnHandEnd) {
      if (!fastForward) return;
      // Fast-forward still stops on the hand that ends the match, so the
      // caller's game-over summary shows it like any other final hand.
      if (finalizeHand(def, hand, match).winners !== null) return;
    }
    advance();
  }, [def, hand, match, advance, pauseOnHandEnd, fastForward, otherTablePending]);

  // ─── Bot turn driver ─────────────────────────────────────────────────────
  const currentBotSeat = useMemo<{ seat: SeatIndex; strategy: BotStrategy } | null>(() => {
    if (match.winners !== null) return null;
    if (hand.phase.kind === 'scoring') return null;

    if (hand.phase.kind === 'bidding') {
      const seat = hand.phase.bidder;
      const bot = resolveBot(seats[seat]);
      return bot !== null ? { seat, strategy: bot } : null;
    }
    if (hand.phase.kind === 'auction') {
      const seat = hand.phase.toCall;
      const bot = resolveBot(seats[seat]);
      return bot !== null ? { seat, strategy: bot } : null;
    }
    if (hand.phase.kind === 'trumpSelection' || hand.phase.kind === 'briefing') {
      const seat = hand.phase.toAct;
      const bot = resolveBot(seats[seat]);
      return bot !== null ? { seat, strategy: bot } : null;
    }
    if (hand.phase.kind === 'playing') {
      const seat = hand.phase.currentPlayer;
      // Bridge: when it is the dummy's turn, the CONTROLLER (declarer) acts. If
      // the controller is a human, no bot fires (the human plays the dummy).
      const controller = def.controllerForSeat ? def.controllerForSeat(hand, seat) : seat;
      const bot = resolveBot(seats[controller]);
      // The bot still produces a move for the actor seat (`seat`) — chooseCard
      // reads hand.hands[seat] (the dummy's cards) and emits move.seat = seat.
      return bot !== null ? { seat, strategy: bot } : null;
    }
    if (hand.phase.kind === 'passing') {
      const sels = hand.phase.pass.selections;
      for (const i of sels.keys() as IterableIterator<SeatIndex>) {
        if (sels[i] !== null) continue;
        const bot = resolveBot(seats[i]);
        if (bot !== null) return { seat: i, strategy: bot };
      }
      return null;
    }
    return null;
  }, [hand, match, seats, def]);

  // Pause/step: when `paused` is true, the bot driver below is gated. A click
  // on Step increments `stepCounter`; the effect compares it to the
  // last-consumed value (held in a ref so changes inside the setTimeout don't
  // re-fire the effect) and lets exactly one bot turn through before
  // re-engaging the gate. Verbatim port of V3's stepOnceRef pattern.
  const [stepCounter, setStepCounter] = useState(0);
  const consumedStepRef = useRef(0);
  const stepOnce = useCallback(() => {
    setStepCounter((c) => c + 1);
  }, []);

  // Trick-resolve hold: when applyPlay resolves a trick, V4's engine clears
  // trick.plays atomically — V3 instead held the 4 cards visible for 1.4s so
  // the player could see what just happened. We re-introduce that beat in
  // the UI layer (the engine stays atomic) by tracking when completedTricks
  // grew and gating the bot driver + signaling the UI to keep the trick
  // visible during the hold.
  //
  // First-run sentinel (`null`): if the hook hydrates from a persisted
  // snapshot with completedTricks already > 0, we DO NOT want to fire a
  // spurious hold on mount — the trick was resolved long ago. The ref is
  // null until the first effect runs, then syncs to the current count
  // without engaging the hold.
  //
  // The hold timer is stored in a ref (NOT returned as the effect's cleanup)
  // because the effect's own `setTrickHoldActive(true)` triggers a re-render
  // → the cleanup function would fire before the timer expired and cancel
  // it, leaving `trickHoldActive` permanently true. Storing the timer ref
  // means it survives effect re-runs and only clears when we explicitly
  // want it to (on a new hand).
  const [trickHoldActive, setTrickHoldActive] = useState(false);
  const lastCompletedCountRef = useRef<number | null>(null);
  const trickHoldTimerRef = useRef<number | null>(null);
  useEffect(() => {
    const len = hand.completedTricks.length;
    if (lastCompletedCountRef.current === null) {
      lastCompletedCountRef.current = len;
      return;
    }
    if (len === 0) {
      // New hand was dealt — reset the tracker and clear any pending hold.
      lastCompletedCountRef.current = 0;
      if (trickHoldTimerRef.current !== null) {
        window.clearTimeout(trickHoldTimerRef.current);
        trickHoldTimerRef.current = null;
      }
      setTrickHoldActive(false);
      return;
    }
    if (len < lastCompletedCountRef.current) {
      // A take-back un-did the trick's last card: track from the restored count.
      lastCompletedCountRef.current = len;
      if (trickHoldTimerRef.current !== null) {
        window.clearTimeout(trickHoldTimerRef.current);
        trickHoldTimerRef.current = null;
      }
      setTrickHoldActive(false);
      return;
    }
    if (len > lastCompletedCountRef.current) {
      lastCompletedCountRef.current = len;
      if (trickHoldTimerRef.current !== null) {
        window.clearTimeout(trickHoldTimerRef.current);
      }
      setTrickHoldActive(true);
      trickHoldTimerRef.current = window.setTimeout(() => {
        trickHoldTimerRef.current = null;
        setTrickHoldActive(false);
      }, TRICK_HOLD_MS);
    }
  }, [hand.completedTricks.length]);
  // Clear any pending hold timer on unmount.
  useEffect(
    () => () => {
      if (trickHoldTimerRef.current !== null) {
        window.clearTimeout(trickHoldTimerRef.current);
        trickHoldTimerRef.current = null;
      }
    },
    [],
  );

  // Bumped when a bot's lazily loaded engine arrives, re-running the turn effect.
  const [botPrepTick, setBotPrepTick] = useState(0);
  /** A `prepare()` load is in flight for the seat on turn (the watchdog waits longer). */
  const preparingRef = useRef(false);

  useEffect(() => {
    if (!currentBotSeat) return;
    if (paused && stepCounter === consumedStepRef.current) return;
    const { seat, strategy } = currentBotSeat;
    // The Strategist's Bridge play is a lazy chunk: wait for it (a no-op for
    // every other bot and game) rather than play this turn at fallback strength.
    // A worker loads it on its own side, so only the in-thread path waits here.
    const loading = runner.offThread ? null : strategy.prepare?.(def);
    if (loading) {
      let live = true;
      preparingRef.current = true;
      const bump = (): void => {
        preparingRef.current = false;
        if (live) setBotPrepTick((t) => t + 1);
      };
      loading.then(bump, bump);
      return () => {
        live = false;
      };
    }
    const stepAtSchedule = stepCounter;
    const baseDelay = BOT_SPEED_MS[botSpeed] + (trickHoldActive ? TRICK_HOLD_MS : 0);
    // Right after a human's move, give them the misclick window before a bot answers.
    const delay = fastForward ? 0 : windowOpen ? Math.max(baseDelay, takeBackWindowMs) : baseDelay;
    let live = true;
    // Apply a decision, if it is still for the table on screen: an answer
    // from the worker can arrive after a reset, a game switch, or the
    // watchdog's own move.
    const finish = (reply: BotReply): void => {
      if (!live || latestHand.current !== hand) return;
      if (reply.ok) {
        botRngs.current[seat] = mulberry32(reply.rngState);
        // The Claude seat: the bot has its move; another may be offered in its place.
        const own = reply.move;
        const asked = own !== null ? (secondOpinionRef.current?.(seat, hand, own) ?? null) : null;
        if (asked !== null) {
          void asked.then(
            (other) => play(other ?? own),
            () => play(own),
          );
          return;
        }
      }
      play(reply.ok ? reply.move : null, reply.ok ? undefined : reply.error);
    };
    const play = (chosen: Move | null, error?: string): void => {
      if (!live || latestHand.current !== hand) return;
      let move: Move | null = chosen;
      if (error !== undefined) {
        // A strategy that throws must not wedge the table: the turn runs in a
        // timer (or a worker), where an exception is lost and the seat would
        // wait forever (K10).
        console.error('[useMatch] bot threw; playing a fallback move', strategy.id, error);
        move = fallbackMove(def, hand, seat);
        onBotErrorRef.current?.({ seat, strategyId: strategy.id, kind: 'threw', error: new Error(error) });
      }
      if (!move) return;
      // Re-validate the bot's move and substitute a guaranteed-legal fallback
      // if it's illegal, so a buggy bot degrades to legal play instead of
      // wedging the seat (applyMove would otherwise throw and leave the state
      // frozen, with no re-fire to recover). No shipped bot triggers this.
      const applied = applyBotMoveWithFallback(def, hand, seat, move, (candidate, fallback, err) => {
        console.warn('[useMatch] bot move illegal; substituting legal fallback', candidate, fallback, err);
      });
      if (applied) {
        if (paused) consumedStepRef.current = stepAtSchedule;
        setHand(applied.next);
        onBotMove?.({
          seat,
          strategyId: strategy.id,
          move: applied.move,
          prevHand: hand,
          nextHand: applied.next,
        });
      }
    };
    const handle = window.setTimeout(() => {
      // Off the main thread where there is a Web Worker (E9); in-thread and
      // synchronous otherwise. The seat's PRNG travels as its state word.
      const reply = runner.choose({
        // A regular in one of its worst games plays a level down; the seat is still called by its own level.
        strategyId: (offSeatsRef.current?.[seat] === true ? stepDown(strategy.id) : null) ?? strategy.id,
        defId: def.id,
        ...(def.seatCount !== undefined ? { seats: def.seatCount } : {}),
        state: hand,
        seat,
        rngState: botRngs.current[seat]!.state(),
        ...(agreementsRef.current ? { agreements: agreementsRef.current } : {}),
        ...(seatNamesRef.current?.[seat] !== undefined ? { name: seatNamesRef.current[seat] } : {}),
      });
      if (reply instanceof Promise) void reply.then(finish);
      else finish(reply);
    }, delay);
    return () => {
      live = false;
      window.clearTimeout(handle);
    };
  }, [currentBotSeat, hand, def, botSpeed, paused, fastForward, stepCounter, trickHoldActive, onBotMove, botPrepTick, runner, windowOpen, takeBackWindowMs]);

  // ─── Bot watchdog (E7) ───────────────────────────────────────────────────
  // A bot turn that never lands (a timer lost to a backgrounded tab, a lazy
  // engine that never loads) would leave the seat waiting forever. Past
  // BOT_WATCHDOG_MS on the same hand, re-schedule the turn once; past it
  // again, play the fallback move.
  const watchdogRetries = useRef<{ hand: HandState | null; retries: number }>({ hand: null, retries: 0 });
  useEffect(() => {
    if (!currentBotSeat || paused) return;
    const { seat, strategy } = currentBotSeat;
    const budget = preparingRef.current ? BOT_PREPARE_WATCHDOG_MS : BOT_WATCHDOG_MS;
    const t = window.setTimeout(() => {
      const w = watchdogRetries.current;
      if (w.hand !== hand) {
        watchdogRetries.current = { hand, retries: 1 };
        setBotPrepTick((n) => n + 1); // re-run the bot turn effect
        return;
      }
      const move = fallbackMove(def, hand, seat);
      if (move === null) return;
      try {
        const next = applyMove(def, hand, move);
        console.error('[useMatch] bot turn stalled; played a fallback move', strategy.id);
        setHand(next);
        onBotErrorRef.current?.({ seat, strategyId: strategy.id, kind: 'stalled' });
        onBotMove?.({ seat, strategyId: strategy.id, move, prevHand: hand, nextHand: next });
      } catch {
        /* the fallback is legal by construction; nothing else to try */
      }
    }, budget);
    return () => window.clearTimeout(t);
  }, [currentBotSeat, hand, def, paused, onBotMove, botPrepTick]);

  // ─── Reset ───────────────────────────────────────────────────────────────
  const reset = useCallback(
    (resetOpts?: { seed?: number; dealSeed?: number }) => {
      const nextSeed = resetOpts?.seed ?? seed;
      const first = resetOpts?.dealSeed;
      seedStream.current = nextSeed !== undefined ? mulberry32(nextSeed) : null;
      const botSeed = first ?? nextSeed;
      botRngs.current = [0, 1, 2, 3, 4, 5].map((i) =>
        botSeed !== undefined ? mulberry32(botSeed + 1000 + i) : unseededPrng(),
      );
      const fresh = makeMatch(def, matchOptions(targetScore, houseRules, stageAux(def, latestStage.current)));
      setMatch(fresh);
      if (first !== undefined) {
        setDealSeed(first);
        setHand(dealHand(def, fresh, mulberry32(first)));
      } else setHand(deal(def, fresh));
      setRewind(EMPTY_REWIND);
      setLog([]);
    },
    // `deal` reads refs only (see the def-change effect).
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `deal` reads refs only
    [def, seed, targetScore, houseRules],
  );

  const takeBack = useCallback(() => {
    if (windowOpen && lastHumanMove !== null) {
      // The misclick window: free. Its move is the top of the rewind stack.
      setHand(lastHumanMove.before);
      setLastHumanMove(null);
      setRewind((r) => ({ stack: r.stack.slice(0, -1), used: r.used }));
      return;
    }
    if (canRewind && rewindTop !== null) {
      setHand(rewindTop.before);
      setLastHumanMove(null);
      setRewind((r) => ({ stack: r.stack.slice(0, -1), used: r.used + 1 }));
    }
  }, [windowOpen, lastHumanMove, canRewind, rewindTop]);

  const resetStats = useCallback(() => {
    setLog([]);
  }, []);

  const consult = useCallback(
    async (strategyId: string, seat: SeatIndex, rngState: number): Promise<Move | null> => {
      const reply = await runner.choose({
        strategyId,
        defId: def.id,
        ...(def.seatCount !== undefined ? { seats: def.seatCount } : {}),
        state: latestHand.current,
        seat,
        rngState,
        ...(agreementsRef.current ? { agreements: agreementsRef.current } : {}),
      });
      return reply.ok ? reply.move : null;
    },
    [runner, def],
  );

  return {
    match,
    hand,
    log,
    seats,
    submit,
    advance,
    reset,
    stepOnce,
    resetStats,
    consult,
    trickHoldActive,
    dealSeed,
    otherTablePending,
    canTakeBack,
    takeBackKind,
    takeBacksLeft,
    takeBack,
  };
}

/** The seat that acts next (the controller, for a Bridge dummy); null while passing (simultaneous) or scoring. */
function actingSeat(def: GameDef, h: HandState): SeatIndex | null {
  switch (h.phase.kind) {
    case 'bidding':
      return h.phase.bidder;
    case 'auction':
      return h.phase.toCall;
    case 'trumpSelection':
    case 'briefing':
      return h.phase.toAct;
    case 'playing':
      return def.controllerForSeat ? def.controllerForSeat(h, h.phase.currentPlayer) : h.phase.currentPlayer;
    default:
      return null;
  }
}

/**
 * The misclick window: the least time a bot waits before answering a human's
 * move, so a slip can be taken back before anyone has replied (the spirit of
 * Bridge Law 25A: a mechanical slip may be corrected until the next call).
 */
export const TAKE_BACK_WINDOW_MS = 1500;

/** Solo against bots: take-backs per hand beyond the free misclick window (Jeff: "the last 4 plays"). */
export const SOLO_TAKE_BACKS = 4;

interface RewindState {
  readonly stack: readonly { readonly before: HandState; readonly handNumber: number }[];
  readonly used: number;
}
const EMPTY_REWIND: RewindState = { stack: [], used: 0 };

/** The Stage 1 artifact's trickResolveDelay. 1.4s so the player can see who took it. */
const TRICK_HOLD_MS = 1400;

