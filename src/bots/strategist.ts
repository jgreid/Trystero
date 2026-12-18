// Strategist — Information-Set Monte Carlo Tree Search.
//
// Per turn:
//   1. Try to descend a cached tree (tree reuse across plays in the same hand).
//      If the cache is for a different hand or the move sequence diverged, rebuild.
//   2. Run K iterations. Each iteration:
//      a. Determinize the world (sample plausible opponent hands).
//      b. SELECT: descend the tree via UCB1 until a node has untried moves
//         or we hit a terminal state.
//      c. EXPAND: add a child for one untried legal move.
//      d. SIMULATE: random rollout to terminal. (Random — not Tactician —
//         because rollout-policy bias misleads UCB1; the Stage 1 artifact confirmed this.)
//      e. BACKPROPAGATE: walk path, increment visits, accumulate reward.
//   3. Return the most-visited child of the root. Most-visited (rather than
//      highest-mean) is the standard recommendation for IS-MCTS — visits
//      reflect the algorithm's revealed preference.
//
// Reward normalization is read from the def: lowScoreWins → invert; positive
// negativeScoreShift → add. UCB1 normalizes by `def.botHints.mctsRewardScale`.
//
// Tree reuse cache is per-seat AND keyed by (defId, handNumber, playIds).
// New hands invalidate the cache implicitly (handNumber differs). Switching
// games invalidates by defId. Multiple Strategists in the same match each
// own their own cache slot keyed by seat.

import type {
  Call,
  Card,
  GameDef,
  HandState,
  SeatIndex,
} from '../core/types.js';
import { applyMove } from '../core/engine.js';
import { determinize } from '../modules/determinize.js';
import { simulateToScoring } from '../modules/simulator.js';
import type { BotContext, BotStrategy } from './types.js';
import { randomBid, randomChooseCard, randomPass } from './random.js';
import { terminalReward } from './reward.js';
import { lazyBridgeBidder, misereCard, sealedBid, sealedChallenge, sealedPlay, ordersPlay, ordersPostcard, ordersTake, prepareBotKits, searchDiscard, strategistBridgeCall } from './botKits.js';
import { tacticianPlay } from './forecaster.js';
import { tacticianBid, tacticianBot, tacticianCall, tacticianPass, tacticianPlayoutCard, tacticianTrumpCall } from './tactician.js';
import { bridgePlayIfLoaded, bridgePlayLoadFailed, loadBridgePlay } from './bridgePlayLoader.js';
import type { BridgePersona } from './bridgePersona.js';

// ─── Tree node ──────────────────────────────────────────────────────────────

class MctsNode {
  moveIn: Card | null;
  visits = 0;
  valueSum = 0;
  readonly children = new Map<string, MctsNode>();

  constructor(moveIn: Card | null) {
    this.moveIn = moveIn;
  }
}

// ─── Tree-reuse cache ───────────────────────────────────────────────────────

interface CacheEntry {
  readonly defId: string;
  readonly handNumber: number;
  readonly playIds: readonly string[];
  readonly root: MctsNode;
}

interface ReasoningCandidate {
  readonly cardId: string;
  readonly suit: string;
  readonly rank: number;
  readonly visits: number;
  readonly meanValue: number;
}

export interface Reasoning {
  readonly defId: string;
  readonly seat: SeatIndex;
  readonly handNumber: number;
  readonly chosen: string;
  readonly candidates: readonly ReasoningCandidate[];
  /**
   * Bridge only: what decided this card. 'dds' = the search over the DDS
   * solver, 'in-house' = the search over the in-house solver (DDS failed to
   * load, or the last cards), 'rules' = the rule-based card (the play chunk
   * was not in, or the hand was too big for the in-house solver). A table
   * that reports 'rules' early in every hand is playing well below strength.
   */
  readonly engine?: 'dds' | 'in-house' | 'rules';
  /** Bridge only: layouts the search solved for this card. */
  readonly worlds?: number;
}

/** Ordered list of all card.ids played in this hand — completed tricks then current. */
function orderedPlayIds(state: HandState): string[] {
  const ids: string[] = [];
  for (const trick of state.completedTricks) {
    for (const play of trick.plays) ids.push(play.card.id);
  }
  if (state.phase.kind === 'playing') {
    for (const play of state.phase.trick.plays) ids.push(play.card.id);
  }
  return ids;
}

function tryReuse(cache: CacheEntry | undefined, def: GameDef, state: HandState): MctsNode | null {
  if (!cache) return null;
  if (cache.defId !== def.id) return null;
  if (cache.handNumber !== state.handNumber) return null;
  const ids = orderedPlayIds(state);
  if (ids.length < cache.playIds.length) return null;
  for (let i = 0; i < cache.playIds.length; i++) {
    if (cache.playIds[i] !== ids[i]) return null;
  }
  let node: MctsNode = cache.root;
  for (let i = cache.playIds.length; i < ids.length; i++) {
    const child: MctsNode | undefined = node.children.get(ids[i]!);
    if (!child) return null;
    node = child;
  }
  return node;
}

// ─── Reward ─────────────────────────────────────────────────────────────────

// Random rollout policies — delegate to randomBot rather than re-implementing
// the phase walk. The simulator drives applyMove with these; trick resolution
// and phase transitions live entirely in the engine.
function randomPolicies(
  def: GameDef,
  ctxRng: BotContext['rng'],
): Parameters<typeof simulateToScoring>[2] {
  const ctx = (state: HandState, seat: SeatIndex): BotContext => ({
    state, def, seat, rng: ctxRng,
  });
  return {
    play: (state, seat) => randomChooseCard(ctx(state, seat)),
    bid: (state, seat) => randomBid(ctx(state, seat)),
    pass: (state, seat) => randomPass(ctx(state, seat)),
  };
}

// ─── UCB1 ───────────────────────────────────────────────────────────────────

const DEFAULT_C = Math.SQRT2;

function ucb1Best(children: readonly MctsNode[], parentVisits: number, c: number, scale: number): MctsNode | null {
  let best: MctsNode | null = null;
  let bestScore = -Infinity;
  for (const child of children) {
    if (child.visits === 0) return child;
    const exploit = (child.valueSum / child.visits) / scale;
    const explore = c * Math.sqrt(Math.log(parentVisits) / child.visits);
    const s = exploit + explore;
    if (s > bestScore) {
      bestScore = s;
      best = child;
    }
  }
  return best;
}

// ─── Iteration budget ──────────────────────────────────────────────────────

export interface StrategistConfig {
  /** Override the default adaptive iteration count. */
  readonly iterations?: number;
  /** UCB1 exploration constant. Default sqrt(2). */
  readonly exploration?: number;
  /**
   * Wall-clock budget for `chooseCard` in milliseconds. When set, the
   * MCTS iteration loop early-exits as soon as Date.now() − start >=
   * budget. Both bounds apply (whichever fires first); leaving
   * `iterations` at the default with `timeBudgetMs` set is the typical
   * "do as much as you can in this time" usage.
   *
   * Time is sampled every `TIME_BUDGET_CHECK_INTERVAL` iterations so
   * the syscall overhead doesn't dominate small budgets. Single-iteration
   * cost varies with hand size (~0.1ms on warm caches; ~1ms in early-hand
   * states with 13-card determinizations), so a 10ms budget yields
   * 10–100 iterations in practice.
   *
   * Intended for environments with hard CPU caps — e.g. Cloudflare
   * Workers (~10ms per WS event for hibernated DOs) or thin-client
   * devices. Local play should leave this unset.
   */
  readonly timeBudgetMs?: number;
  /**
   * Bridge playing-style persona. When set, the bot bids with the persona's
   * bidder and leads with its opening-lead disposition. Omit for the tuned
   * Standard style (identical to before personas existed).
   */
  readonly persona?: BridgePersona;
}

/** Sample Date.now() every N iterations rather than every iteration. */
const TIME_BUDGET_CHECK_INTERVAL = 8;

function defaultIterations(cardsLeft: number): number {
  if (cardsLeft >= 10) return 200;
  if (cardsLeft >= 5) return 350;
  return 500;
}

// ─── Strategist factory ─────────────────────────────────────────────────────
//
// Cache lives inside the bot instance, so tournaments / parallel games can
// instantiate independent Strategists. The default exported `strategistBot`
// shares one cache across whatever scope it's used in.

// Cap on cached trees per Strategist instance. Current usage keys by
// SeatIndex (0..3) so the natural ceiling is 4; we set the cap higher to
// allow future partnership / seat-count generalizations and so a misuse
// (e.g. wrapping multiple seat dispatches in one Strategist) can't grow
// the cache unboundedly. Eviction is LRU-by-insertion: the oldest entry is
// removed when the cap is exceeded. Maps preserve insertion order in ES2015+.
const STRATEGIST_CACHE_CAP = 8;

export function makeStrategistBot(config: StrategistConfig = {}): BotStrategy & {
  readonly lastReasoning: ReadonlyMap<SeatIndex, Reasoning>;
  clearCache(): void;
} {
  const cache = new Map<SeatIndex, CacheEntry>();
  const reasoningStore = new Map<SeatIndex, Reasoning>();

  // Persona wiring (Bridge). Default (no persona) = the tuned Standard bidder and
  // standard leads. In Bridge the Strategist's bidder also reviews its final
  // placements by simulation once DDS is loaded (bridgeSimulate.ts).
  const persona = config.persona;
  const bidder = (ctx: BotContext): Call =>
    ctx.def.botHints.useDoubleDummy && ctx.def.botHints.auctionStyle !== 'fiveHundred'
      ? strategistBridgeCall(ctx, persona)
      : persona ? lazyBridgeBidder(persona)(ctx) : tacticianCall(ctx);
  const leadStyle = config.persona?.leadStyle;

  // Bridge card play lives in a lazily loaded chunk (bridgePlayLoader.ts), and
  // a game's bidder in its bot kit (botKits.ts).
  function prepare(def: GameDef): Promise<void> | null {
    const kits = prepareBotKits(def);
    const play = !def.botHints.useDoubleDummy || bridgePlayIfLoaded() || bridgePlayLoadFailed() ? null : loadBridgePlay();
    if (!kits && !play) return null;
    return Promise.all([kits, play]).then(() => undefined);
  }

  function chooseCard(ctx: BotContext): Card {
    const { state, def, seat, rng } = ctx;
    if (state.phase.kind !== 'playing') {
      throw new Error('strategist: chooseCard called outside playing phase');
    }
    const legal = def.legalMoves(state, seat);
    if (legal.length === 0) throw new Error('strategist: no legal moves');
    // A co-operative game: the kit's search, on more deals than the Forecaster's.
    if (def.coop) return ordersPlay(ctx, legal, 48);
    if (def.challenge) return sealedPlay(ctx, legal, 2);

    // A misère is solved outright, by defender and declarer (bots/misereDefence.ts); the search decides only what it leaves open.
    if (state.contract?.misere && legal.length > 1) {
      const solved = misereCard(ctx, tacticianPlayoutCard(ctx));
      if (solved) {
        cache.delete(seat);
        reasoningStore.set(seat, { defId: def.id, seat, handNumber: state.handNumber, chosen: solved.id, candidates: [], engine: 'in-house', worlds: 0 });
        return solved;
      }
    }

    // Bridge: play with the double-dummy PIMC engine rather than IS-MCTS. The
    // exposed dummy makes determinizations far tighter, and exact endgame solving
    // is what lifts play to a competent-human standard. Reasoning peek reuses the
    // same per-seat store, with PIMC's vote/expected-trick data as the candidates.
    if (def.botHints.useDoubleDummy) {
      const bridgePlay = bridgePlayIfLoaded();
      if (!bridgePlay) {
        // Not loaded yet (the driver did not await `prepare`) or the chunk
        // failed: play the Tactician's card — legal, partnership-aware, and
        // what PIMC itself plays before the endgame — and start the load.
        void prepare(def)?.catch(() => undefined);
        cache.delete(seat);
        const fallback = tacticianBot.chooseCard(ctx);
        reasoningStore.set(seat, { defId: def.id, seat, handNumber: state.handNumber, chosen: fallback.id, candidates: [], engine: 'rules', worlds: 0 });
        return fallback;
      }
      // A deterministic driver (BotContext.deterministic) samples every
      // layout: the wall-clock budget is dropped, not shortened, and the
      // count stays at the fixed DETERMINISTIC_PIMC_WORLDS.
      const { timeBudgetMs: _interactiveBudget, ...unbudgeted } = bridgePlay.DEFAULT_PIMC_CONFIG;
      const basePimc = ctx.deterministic ? { ...unbudgeted, maxWorlds: bridgePlay.DETERMINISTIC_PIMC_WORLDS } : bridgePlay.DEFAULT_PIMC_CONFIG;
      const pimcConfig = leadStyle !== undefined ? { ...basePimc, leadStyle } : basePimc;
      const { card, candidates, usedSearch, worlds, usedDds } = bridgePlay.pimcAnalyze(ctx, pimcConfig);
      cache.delete(seat); // IS-MCTS tree cache is meaningless for the PIMC path
      reasoningStore.set(seat, {
        defId: def.id,
        seat,
        handNumber: state.handNumber,
        chosen: card.id,
        candidates: candidates.slice(0, 5).map((c) => ({
          cardId: c.cardId,
          suit: c.suit,
          rank: c.rank,
          visits: c.votes,
          meanValue: c.meanValue,
        })),
        // A forced card says nothing about the engine: leave it out.
        ...(legal.length > 1 ? { engine: usedSearch ? (usedDds ? 'dds' as const : 'in-house' as const) : 'rules' as const, worlds } : {}),
      });
      return card;
    }

    if (legal.length === 1) {
      cache.delete(seat);
      reasoningStore.set(seat, {
        defId: def.id,
        seat,
        handNumber: state.handNumber,
        chosen: legal[0]!.id,
        candidates: [],
      });
      return legal[0]!;
    }

    const cardsLeft = (state.hands[seat] ?? []).length;
    const iterations = config.iterations ?? defaultIterations(cardsLeft);
    const c = config.exploration ?? DEFAULT_C;
    const scale = def.botHints.mctsRewardScale;

    let root = tryReuse(cache.get(seat), def, state);
    if (root) {
      // Reused node becomes the new root; clear its inbound move so it acts
      // as a root (the move that led to it is no longer relevant).
      root.moveIn = null;
    } else {
      root = new MctsNode(null);
    }

    const budgetMs = ctx.deterministic ? undefined : config.timeBudgetMs;
    const startMs = budgetMs !== undefined ? Date.now() : 0;
    // For a small hard budget, check the clock every iteration so we can't
    // overrun by up to a full check-interval of ~1ms iterations (which would
    // defeat a ~10ms Cloudflare-Worker cap). The syscall is cheap next to an
    // iteration, so per-iteration sampling for small budgets is negligible.
    const checkEvery = budgetMs !== undefined && budgetMs <= 50 ? 1 : TIME_BUDGET_CHECK_INTERVAL;
    for (let it = 0; it < iterations; it++) {
      // Wall-clock budget: sample per `checkEvery`. The first iteration always
      // runs (no chance to exceed before any work happens), so `it > 0` guards it.
      if (
        budgetMs !== undefined &&
        it > 0 &&
        it % checkEvery === 0 &&
        Date.now() - startMs >= budgetMs
      ) {
        break;
      }
      let world: HandState;
      try {
        world = determinize(def, state, seat, rng);
      } catch {
        continue;
      }

      // Isolate one iteration: a throw from applyMove / the simulator (an
      // engine invariant on a pathological determinized line) drops just this
      // sample instead of aborting the whole move and falling back to a weak
      // default. Mirrors the determinize guard above and Forecaster's loop.
      try {
        let node = root;
        let s: HandState = world;
        const path: MctsNode[] = [root];

        // SELECT + EXPAND
        while (s.phase.kind !== 'scoring') {
          if (s.phase.kind !== 'playing') break;
          const moves = def.legalMoves(s, s.phase.currentPlayer);
          if (moves.length === 0) break;
          const untried = moves.filter((m) => !node.children.has(m.id));
          if (untried.length > 0) {
            const move = untried[rng.nextInt(untried.length)]!;
            s = applyMove(def, s, { kind: 'play', seat: s.phase.currentPlayer, card: move });
            const child = new MctsNode(move);
            node.children.set(move.id, child);
            path.push(child);
            node = child;
            break;
          }
          const ucbChoices = moves
            .map((m) => node.children.get(m.id))
            .filter((n): n is MctsNode => n !== undefined);
          const selected = ucb1Best(ucbChoices, node.visits, c, scale);
          if (!selected || selected.moveIn === null) break;
          s = applyMove(def, s, {
            kind: 'play',
            seat: s.phase.currentPlayer,
            card: selected.moveIn,
          });
          path.push(selected);
          node = selected;
        }

        // SIMULATE — random rollout via the shared simulator. Random (not
        // Tactician) because rollout-policy bias misleads UCB1; the Stage 1 artifact FE-1/FE-2.
        const terminal = s.phase.kind === 'scoring'
          ? s
          : simulateToScoring(def, s, randomPolicies(def, rng));
        const reward = terminalReward(def, terminal, seat);

        // BACKPROPAGATE
        for (const n of path) {
          n.visits++;
          n.valueSum += reward;
        }
      } catch {
        continue;
      }
    }

    // Cache for next turn: snapshot the play sequence at *this* root.
    const snapshotIds = orderedPlayIds(state);
    cache.delete(seat); // refresh insertion order for LRU eviction below
    cache.set(seat, { defId: def.id, handNumber: state.handNumber, playIds: snapshotIds, root });
    while (cache.size > STRATEGIST_CACHE_CAP) {
      const oldest = cache.keys().next().value;
      if (oldest === undefined) break;
      cache.delete(oldest);
    }

    // Reasoning peek.
    const sorted = [...root.children.values()].sort((a, b) => b.visits - a.visits);
    const top = sorted.slice(0, 5).map((child) => {
      const m = child.moveIn!;
      return {
        cardId: m.id,
        suit: m.suit,
        rank: m.rank,
        visits: child.visits,
        meanValue: child.visits > 0 ? child.valueSum / child.visits : 0,
      };
    });
    const chosen = sorted[0]?.moveIn ?? legal[0]!;
    reasoningStore.set(seat, {
      defId: def.id,
      seat,
      handNumber: state.handNumber,
      chosen: chosen.id,
      candidates: top,
    });

    return chosen;
  }

  return {
    id: 'strategist',
    name: 'Strategist',
    chooseCard,
    chooseClaim: (ctx) => ordersTake(ctx, 48),
    chooseSignal: ordersPostcard,
    chooseChallenge: (ctx) => sealedChallenge(ctx, 2),
    chooseBid: (ctx) => (ctx.def.challenge ? sealedBid(ctx, 2) : tacticianBid(ctx)),
    choosePass: tacticianPass,
    // Ninety-Nine: a deeper discard search than the Forecaster's.
    chooseDiscard: (ctx) => searchDiscard(ctx, { candidates: 12, samples: 32 }, tacticianPlay(ctx.def)),
    chooseCall: bidder,
    chooseTrumpCall: tacticianTrumpCall,
    prepare,
    get lastReasoning(): ReadonlyMap<SeatIndex, Reasoning> {
      return reasoningStore;
    },
    clearCache(): void {
      cache.clear();
      reasoningStore.clear();
    },
  };
}

/** Default singleton with the Stage 1 artifact's iteration counts. */
export const strategistBot = makeStrategistBot();
