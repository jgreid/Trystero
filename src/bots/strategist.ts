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
//         because rollout-policy bias misleads UCB1; v3.0 confirmed this.)
//      e. BACKPROPAGATE: walk path, increment visits, accumulate reward.
//   3. Return the most-visited child of the root. Most-visited (rather than
//      highest-mean) is the standard recommendation for IS-MCTS — visits
//      reflect the algorithm's revealed preference.
//
// Reward normalization is read from the def: lowScoreWins → invert; positive
// negativeScoreShift → add. UCB1 normalizes by `def.mctsRewardScale`.
//
// Tree reuse cache is per-seat AND keyed by (defId, handNumber, playIds).
// New hands invalidate the cache implicitly (handNumber differs). Switching
// games invalidates by defId. Multiple Strategists in the same match each
// own their own cache slot keyed by seat.

import type {
  Card,
  GameDef,
  HandState,
  PRNG,
  SeatIndex,
} from '../core/types.js';
import { applyMove } from '../core/engine.js';
import { determinize } from '../modules/determinize.js';
import type { BotContext, BotStrategy } from './types.js';
import { tacticianBot } from './tactician.js';

// ─── Tree node ──────────────────────────────────────────────────────────────

class MctsNode {
  parent: MctsNode | null;
  moveIn: Card | null;
  visits = 0;
  valueSum = 0;
  readonly children = new Map<string, MctsNode>();

  constructor(parent: MctsNode | null, moveIn: Card | null) {
    this.parent = parent;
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

// ─── Reward & rollout ───────────────────────────────────────────────────────

function rewardFor(def: GameDef, terminal: HandState, seat: SeatIndex): number {
  if (terminal.phase.kind !== 'scoring') return 0;
  const raw = terminal.phase.result.handScores[seat] ?? 0;
  if (def.lowScoreWins) return def.mctsRewardScale - raw;
  if (def.negativeScoreShift > 0) return raw + def.negativeScoreShift;
  return raw;
}

const SAFETY_CAP = 250;

function randomRollout(def: GameDef, start: HandState, rng: PRNG): HandState {
  let s = start;
  let safety = SAFETY_CAP;
  while (s.phase.kind !== 'scoring' && safety-- > 0) {
    switch (s.phase.kind) {
      case 'bidding': {
        const seat = s.phase.bidder;
        const max = def.bidding?.maxBid(def.handSize) ?? def.handSize;
        let bid = rng.nextInt(max + 1);
        if (s.phase.hookForbidden !== null && bid === s.phase.hookForbidden) {
          bid = bid > 0 ? bid - 1 : bid + 1;
        }
        s = applyMove(def, s, { kind: 'bid', seat, bid });
        break;
      }
      case 'passing': {
        const next = s.phase.pass.selections.findIndex((sel) => sel === null);
        const seat = next as SeatIndex;
        const passSize = def.passing?.passSize ?? 0;
        const hand = [...(s.hands[seat] ?? [])];
        const picks: Card[] = [];
        for (let i = 0; i < passSize && hand.length > 0; i++) {
          const idx = rng.nextInt(hand.length);
          picks.push(hand.splice(idx, 1)[0]!);
        }
        s = applyMove(def, s, { kind: 'passSelect', seat, cards: picks });
        break;
      }
      case 'playing': {
        const seat = s.phase.currentPlayer;
        const legal = def.legalMoves(s, seat);
        if (legal.length === 0) return s;
        const card = legal[rng.nextInt(legal.length)]!;
        s = applyMove(def, s, { kind: 'play', seat, card });
        break;
      }
    }
  }
  return s;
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
}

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

export function makeStrategistBot(config: StrategistConfig = {}): BotStrategy & {
  readonly lastReasoning: ReadonlyMap<SeatIndex, Reasoning>;
} {
  const cache = new Map<SeatIndex, CacheEntry>();
  const reasoningStore = new Map<SeatIndex, Reasoning>();

  function chooseCard(ctx: BotContext): Card {
    const { state, def, seat, rng } = ctx;
    if (state.phase.kind !== 'playing') {
      throw new Error('strategist: chooseCard called outside playing phase');
    }
    const legal = def.legalMoves(state, seat);
    if (legal.length === 0) throw new Error('strategist: no legal moves');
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
    const scale = def.mctsRewardScale;

    let root = tryReuse(cache.get(seat), def, state);
    if (root) {
      root.parent = null;
      root.moveIn = null;
    } else {
      root = new MctsNode(null, null);
    }

    for (let it = 0; it < iterations; it++) {
      let world: HandState;
      try {
        world = determinize(def, state, seat, rng);
      } catch {
        continue;
      }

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
          const child = new MctsNode(node, move);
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

      // SIMULATE
      const terminal = s.phase.kind === 'scoring' ? s : randomRollout(def, s, rng);
      const reward = rewardFor(def, terminal, seat);

      // BACKPROPAGATE
      for (const n of path) {
        n.visits++;
        n.valueSum += reward;
      }
    }

    // Cache for next turn: snapshot the play sequence at *this* root.
    const snapshotIds = orderedPlayIds(state);
    cache.set(seat, { defId: def.id, handNumber: state.handNumber, playIds: snapshotIds, root });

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
    chooseBid: tacticianBot.chooseBid!,
    choosePass: tacticianBot.choosePass!,
    get lastReasoning(): ReadonlyMap<SeatIndex, Reasoning> {
      return reasoningStore;
    },
  };
}

/** Default singleton with v3.0 iteration counts. */
export const strategistBot = makeStrategistBot();
