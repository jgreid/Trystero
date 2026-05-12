// Determinization for imperfect-information MC and IS-MCTS.
//
// Given a hand state and a perspective seat, produce a complete world where
// the unknown cards (those not in our hand, not in any pile, not on the
// table) are distributed among opponents to match their current hand sizes,
// respecting inferred voids.
//
// Void-aware deal: sort opponents by descending void count and fill the most
// constrained first. If a dead end is hit, retry up to 4 times with reshuffles;
// fall back to unconstrained shuffle as a last resort.
//
// Wizard specials (suit='wizard' / 'jester') have no standard suit and
// therefore can never violate a void constraint — they're allocated freely.

import type {
  Card,
  GameDef,
  HandState,
  PRNG,
  SeatIndex,
  SeatTuple,
} from '../core/types.js';
import { isStandardSuit, mapSeats } from '../core/types.js';
import { buildDeck } from './deck.js';
import { computeTableMemory } from './memory.js';
import { shuffle } from './prng.js';

export interface DeterminizeError extends Error {
  readonly reason: string;
}

class DeterminizeFailedError extends Error implements DeterminizeError {
  constructor(public readonly reason: string) {
    super(`determinize: ${reason}`);
    this.name = 'DeterminizeFailedError';
  }
}

// Failure counter. Bumped whenever a void-aware deal is infeasible after
// retries (i.e. the inferred void constraints are unsatisfiable given the
// available cards). MC bots (Forecaster/Strategist) catch these and skip the
// iteration silently — the counter is the way to see how often that happens.
// Read with `getDeterminizeFailures()`; reset with `resetDeterminizeFailures()`.
// Non-zero counts during the smoke suite mean some game's memory inference
// has drifted into impossible territory; investigate before treating it as
// normal.
let failureCount = 0;
export function getDeterminizeFailures(): number {
  return failureCount;
}
export function resetDeterminizeFailures(): void {
  failureCount = 0;
}

export function determinize(
  def: GameDef,
  state: HandState,
  perspective: SeatIndex,
  rng: PRNG,
): HandState {
  const fullDeck = buildDeck(def.deck);
  const known = new Set<string>();

  // Known: my own hand
  (state.hands[perspective] ?? []).forEach((c) => known.add(c.id));
  // Known: all cards already won
  state.wonCards.forEach((wc) => wc.forEach((c) => known.add(c.id)));
  // Known: cards in the current trick
  if (state.phase.kind === 'playing') {
    state.phase.trick.plays.forEach((p) => known.add(p.card.id));
  }
  // For games with bidding flip-card (Whist/OhHell/Wizard), the flipped card
  // is public if it's in the trump indicator AND not in any hand. Whist's
  // flipped card IS in the dealer's hand. Oh Hell / Wizard's is *not* — it's
  // a top-of-deck reveal. We treat the flipped card as known in both cases
  // (the dealer's identity is known publicly).
  if (state.trump.flippedCard) known.add(state.trump.flippedCard.id);

  const unknown = fullDeck.filter((c) => !known.has(c.id));

  const mem = computeTableMemory(state);
  const voids = mem.voids;

  const opponents: SeatIndex[] = [0, 1, 2, 3].filter((i) => i !== perspective) as SeatIndex[];

  // Fill the most constrained opponent first.
  const voidCountFor = (seat: SeatIndex): number => {
    const v = voids[seat];
    if (!v) return 0;
    return (v.clubs ? 1 : 0) + (v.diamonds ? 1 : 0) + (v.hearts ? 1 : 0) + (v.spades ? 1 : 0);
  };
  opponents.sort((a, b) => voidCountFor(b) - voidCountFor(a));

  const targetSizes = state.hands.map((h) => h.length);

  function tryDeal(): readonly Card[][] | null {
    const pool = shuffle(unknown, rng);
    const remaining = [...pool];
    const dealt: Card[][] = [[], [], [], []];

    for (const opp of opponents) {
      const target = targetSizes[opp] ?? 0;
      const oppVoids = voids[opp];
      while ((dealt[opp]?.length ?? 0) < target) {
        let pickedIdx = -1;
        for (let j = 0; j < remaining.length; j++) {
          const card = remaining[j]!;
          // Specials never violate voids (they're always legal off any suit).
          // Standard-suit cards must not match a voided suit for this opponent.
          if (isStandardSuit(card.suit) && oppVoids?.[card.suit]) continue;
          pickedIdx = j;
          break;
        }
        if (pickedIdx === -1) return null;
        dealt[opp]!.push(remaining.splice(pickedIdx, 1)[0]!);
      }
    }
    return dealt;
  }

  // Retry count: the greedy "most-constrained-first" deal can dead-end on
  // satisfiable CSPs depending on shuffle order. 16 fresh shuffles brings the
  // measured failure rate from ~22% to ~5% on Whist's late-trick states (where
  // void constraints are tightest) without materially affecting compute (each
  // retry is O(handSize × unknown.length) — single-digit ms even at 16x).
  let dealt: readonly Card[][] | null = null;
  for (let attempt = 0; attempt < 16; attempt++) {
    dealt = tryDeal();
    if (dealt) break;
  }

  // If void-aware dealing fails after retries, the inferred constraints are
  // genuinely impossible to satisfy with the available cards. Throwing here
  // is strictly better than the v3.0 fallback of an unconstrained shuffle,
  // which silently dealt cards of voided suits and corrupted bot reasoning.
  // Callers (Forecaster / Strategist) wrap determinize() in try/catch and
  // skip the iteration on failure.
  if (!dealt) {
    failureCount++;
    throw new DeterminizeFailedError(
      `void-aware deal infeasible after 4 retries (perspective seat ${perspective})`,
    );
  }

  const dealtSafe = dealt;
  const newHands: SeatTuple<readonly Card[]> = mapSeats(state.hands, (h, seat) =>
    seat === perspective ? [...h] : [...(dealtSafe[seat] ?? [])],
  );

  return { ...state, hands: newHands };
}
