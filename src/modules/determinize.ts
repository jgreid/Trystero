// Determinization for imperfect-information MC and IS-MCTS.
//
// Given a hand state and a perspective seat, produce a complete world where
// the unknown cards (those not in our hand, not in any pile, not on the
// table) are distributed among opponents to match their current hand sizes,
// respecting inferred voids.
//
// Void-aware deal: sort opponents by descending void count and fill the most
// constrained first. If a dead end is hit, retry with fresh reshuffles up to
// MAX_RETRIES (16) times; if the void constraints remain infeasible, throw
// DeterminizeFailedError (callers catch it and skip the sample). There is no
// unconstrained-shuffle fallback — that would deal into voided suits and
// corrupt the void inference the whole determinization depends on.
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
import { isStandardSuit, mapSeats, SEATS } from '../core/types.js';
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
// A low rate of failures is expected: the greedy void-aware dealer can fail on
// some *satisfiable* constraint sets, and MC bots just skip those iterations.
// A sustained spike (not the occasional failure) is the signal worth
// investigating — it can mean a game's memory inference is producing genuinely
// impossible worlds.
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
  // Flipped trump-indicator handling. The flipped card is publicly visible
  // and game-mode-dependent:
  //   - Whist: the flipped card IS in the dealer's hand (last-dealt card).
  //     It's known publicly but it physically lives in the dealer's hand,
  //     so it needs to be part of the dealer's allotment when we're
  //     determinizing FROM SOMEONE ELSE'S PERSPECTIVE.
  //   - Oh Hell / Wizard: the flipped card is a top-of-deck reveal NOT in
  //     any hand. It's globally known and excluded from the unknown pool.
  // Detect which case by checking if the flipped card is present in any
  // hand. If yes (Whist), don't exclude it from unknown — it'll be dealt
  // back to the dealer below. If no (OhHell/Wizard), exclude it.
  //
  // Previous bug: blindly adding the flipped card to `known` made
  // Whist's `unknown` short by one card whenever perspective ≠ dealer,
  // causing the constrained-deal to fail 100% of the time (3 opponents
  // need 3×N cards but unknown supplies only 3×N − 1). The Forecaster
  // then ran on zero successful MC samples for 3 out of 4 Whist hands
  // and degenerated to picking the first legal card.
  // Always exclude the flipped card from the unknown pool — it's publicly
  // known regardless of where it physically lives. If it's in someone's
  // hand (Whist's case), `flippedAssignment` below seats it explicitly.
  if (state.trump.flippedCard) known.add(state.trump.flippedCard.id);

  // Bridge dummy + declaring-side information. Once the dummy is exposed (after
  // the opening lead, signalled by `state.exposedSeat`), its whole hand is
  // public to everyone, AND the declaring CONTROLLER — the declarer — sees BOTH
  // of its hands. Generalize via the controller mapping + the exposedSeat
  // signal so determinize stays game-agnostic. Gating on exposure keeps the
  // pre-lead information set honest (nobody, not even the declarer, sees the
  // dummy before the opening lead). The seats we treat as known are excluded
  // from BOTH the unknown pool and the fill list below — keeping them in sync
  // is what avoids the short-unknown-pool failure the flipped-card bug taught.
  const knownHandSeats = new Set<SeatIndex>([perspective]);
  if (state.exposedSeat != null) {
    knownHandSeats.add(state.exposedSeat);
    const controllerOf = (s: SeatIndex): SeatIndex =>
      def.controllerForSeat ? def.controllerForSeat(state, s) : s;
    const myController = controllerOf(perspective);
    for (const s of SEATS) {
      if (controllerOf(s) === myController) knownHandSeats.add(s);
    }
    for (const s of knownHandSeats) {
      if (s !== perspective) state.hands[s].forEach((c) => known.add(c.id));
    }
  }

  // Perspective's own passed cards (Hearts): a player knows exactly which cards
  // they handed to which opponent, and those cards sit in that opponent's hand
  // until played. Seat the still-unplayed ones with that recipient explicitly and
  // drop them from the unknown pool — otherwise the deal below would scatter a
  // seat's own passed cards randomly across all three opponents (the information-
  // set error this fixes). Only the perspective's OWN pass entry is read; another
  // seat's pass is never consulted (and never reaches a client anyway). A played
  // passed card is already in `known` via wonCards/trick, so `!known.has` keeps
  // exactly the ones still outstanding.
  const passedAssignments: { seat: SeatIndex; card: Card }[] = [];
  const ownPass = state.passLog?.[perspective];
  if (ownPass && ownPass.to !== perspective) {
    for (const c of ownPass.cards) {
      if (!known.has(c.id)) {
        known.add(c.id);
        passedAssignments.push({ seat: ownPass.to, card: c });
      }
    }
  }

  const unknown = fullDeck.filter((c) => !known.has(c.id));

  // If the flipped card lives in an opponent's hand (Whist when perspective
  // ≠ dealer), reserve a slot for it in that opponent. We deal it into the
  // opponent first; their remaining slots fill from `unknown`. For
  // OhHell/Wizard (flipped is a top-of-deck reveal, not in any hand)
  // this stays null and the flipped card is simply excluded from the pool.
  const flippedAssignment: { seat: SeatIndex; card: Card } | null =
    state.trump.flippedCard
      ? (() => {
          for (const s of [0, 1, 2, 3] as const) {
            if (s === perspective) continue;
            if (
              state.hands[s].some((c) => c.id === state.trump.flippedCard!.id)
            ) {
              return { seat: s as SeatIndex, card: state.trump.flippedCard! };
            }
          }
          return null;
        })()
      : null;

  const mem = computeTableMemory(state);
  const voids = mem.voids;

  // Seats we must fill from the unknown pool = everyone whose hand we don't
  // already know (own hand, exposed dummy, declaring partner's hand).
  const opponents: SeatIndex[] = [0, 1, 2, 3].filter((i) => !knownHandSeats.has(i as SeatIndex)) as SeatIndex[];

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

    // Whist case: seat the publicly-known flipped trump card with the
    // dealer first. The rest of that opponent's hand fills from `remaining`
    // as usual.
    if (flippedAssignment) {
      dealt[flippedAssignment.seat]!.push(flippedAssignment.card);
    }

    // Seat the perspective's known passed cards with their recipient before the
    // void-aware fill. Like the flipped card, these are known facts (not drawn
    // from the pool), and their slots count toward the recipient's target below.
    for (const pa of passedAssignments) {
      dealt[pa.seat]!.push(pa.card);
    }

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
  // satisfiable CSPs depending on shuffle order. MAX_RETRIES fresh shuffles
  // bring the measured failure rate from ~22% to ~5% on Whist's late-trick
  // states (where void constraints are tightest) without materially affecting
  // compute (each retry is O(handSize × unknown.length) — single-digit ms
  // total even at 16x).
  const MAX_RETRIES = 16;
  let dealt: readonly Card[][] | null = null;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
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
      `void-aware deal infeasible after ${MAX_RETRIES} retries (perspective seat ${perspective})`,
    );
  }

  const dealtSafe = dealt;
  const newHands: SeatTuple<readonly Card[]> = mapSeats(state.hands, (h, seat) =>
    knownHandSeats.has(seat) ? [...h] : [...(dealtSafe[seat] ?? [])],
  );

  // Passing phase: other seats' committed selections are hidden information
  // referencing their REAL hands. Carrying them into the sampled world both
  // leaks that information and corrupts the simulation — performPassSwap
  // filters each hand by selection ids (mostly absent from the resampled
  // hand) and then pushes the original selected card objects into the
  // receiver, yielding wrong hand sizes and duplicate card ids. Reset every
  // resampled seat's selection to null; the perspective's own committed
  // selection references its real (kept) hand and stays.
  if (state.phase.kind === 'passing') {
    const selections = mapSeats(state.phase.pass.selections, (sel, seat) =>
      knownHandSeats.has(seat) ? sel : null,
    );
    return {
      ...state,
      hands: newHands,
      phase: { ...state.phase, pass: { ...state.phase.pass, selections } },
    };
  }

  return { ...state, hands: newHands };
}
