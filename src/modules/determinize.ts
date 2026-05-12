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
} from '../core/types.js';
import { isStandardSuit } from '../core/types.js';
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

  let dealt: readonly Card[][] | null = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    dealt = tryDeal();
    if (dealt) break;
  }

  let newHands: readonly Card[][];
  if (dealt) {
    newHands = state.hands.map((h, i) => (i === perspective ? [...h] : [...(dealt![i] ?? [])]));
  } else {
    // Unconstrained fallback. Shouldn't happen with valid void inferences,
    // but protects against numerical edge cases.
    const shuffled = shuffle(unknown, rng);
    let idx = 0;
    const fallback: Card[][] = state.hands.map((h, i) => (i === perspective ? [...h] : []));
    for (const opp of opponents) {
      const target = targetSizes[opp] ?? 0;
      for (let k = 0; k < target; k++) {
        const c = shuffled[idx++];
        if (!c) throw new DeterminizeFailedError('exhausted unknown pool');
        fallback[opp]!.push(c);
      }
    }
    newHands = fallback;
  }

  return { ...state, hands: newHands };
}
