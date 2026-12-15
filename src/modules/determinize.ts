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
// Publicly known placements are seated before the random fill rather than
// drawn from the pool: a still-held Whist flipped trump card goes to its
// public holder, and (Hearts) the perspective's own passed cards go to the
// seat they were passed to. Hands the perspective already knows are kept
// verbatim and never resampled: its own, and — once a Bridge dummy is exposed
// after the opening lead — the dummy's hand plus every hand the perspective's
// controller plays (so the declarer knows both declaring hands).
//
// Wizard specials (suit='wizard' / 'jester') have no standard suit and
// therefore can never violate a void constraint — they're allocated freely.

import { rankingOf } from '../core/types.js';
import type {
  Card,
  GameDef,
  HandState,
  PRNG,
  SeatIndex,
  SeatTuple,
  Suit,
} from '../core/types.js';
import { isStandardSuit, mapSeats, setSeat } from '../core/types.js';
import { buildDeck } from './deck.js';
import { computeTableMemory } from './memory.js';
import { shuffle } from './prng.js';

interface DeterminizeError extends Error {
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
  // Bid-by-discard (Ninety-Nine): my own bid-cards, and any seat's that are
  // public (a declarer's or revealer's), are out of play and known. A secret
  // bid's cards stay in the unknown pool: they are resampled below.
  const secret = state.hiddenBids;
  state.discards?.forEach((d, s) => {
    if (d && (s === perspective || !secret?.[s])) d.forEach((c) => known.add(c.id));
  });
  // A kitty (Five Hundred, Bid Whist, Rook, Skat): the seat that picked it up
  // knows what it laid away, and nobody else does. For every other
  // perspective, and for everyone while it lies untouched (the auction; a
  // Skat Hand game to the end), those are unseen cards like any other: the
  // sampled world's kitty is whatever the hands leave over (below).
  const kittyKnown = state.kitty !== undefined && state.kittySeenBy === perspective;
  if (kittyKnown) state.kitty!.forEach((c) => known.add(c.id));
  // Flipped trump indicator. The card is public, so it never goes into the
  // unknown pool (it is added to `known` below). Where it lives depends on the
  // game:
  //   - Whist family: it was dealt into the dealer's hand, and the public
  //     `trump.flippedCardHolder` stamp names that seat. While the holder still
  //     has it, `flippedAssignment` below seats it with the holder explicitly
  //     (unless the holder's hand is one we already know — our own, or a hand
  //     exposed to us), and the rest of that hand fills from the pool.
  //   - Oh Hell / Wizard: a top-of-deck reveal that no hand holds; there is no
  //     holder, so dropping it from the pool is all that is needed.
  // Excluding a held flipped card from the pool without seating it would leave
  // the pool one card short of the holder's hand size and fail every deal.
  // `flippedSeen`: already in our own hand, a won trick or the current trick —
  // i.e. not sitting unseen in anyone's hand, so there is nothing to seat.
  const flipped = state.trump.flippedCard;
  const flippedSeen = flipped != null && known.has(flipped.id);
  if (flipped) known.add(flipped.id);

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
    for (const s of state.hands.keys() as IterableIterator<SeatIndex>) {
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

  // Meld (Pinochle): every seat laid cards face up before the first lead and
  // took them back. Until one is played it is known to sit in its owner's
  // hand, so it is seated there and leaves the unknown pool, like a passed card.
  state.melds?.forEach((meld, s) => {
    if (knownHandSeats.has(s as SeatIndex)) return;
    for (const c of meld.cards) {
      if (known.has(c.id)) continue;
      known.add(c.id);
      passedAssignments.push({ seat: s as SeatIndex, card: c });
    }
  });

  // Co-operative signals: a shown card sits in its sender's hand until it is
  // played, like a meld. Cards dealt to nobody and turned face up are out of
  // play and known.
  state.coop?.aside?.forEach((c) => known.add(c.id));
  state.coop?.signals.forEach((sent, s) => {
    if (knownHandSeats.has(s as SeatIndex)) return;
    for (const sig of sent) {
      if (known.has(sig.card.id)) continue;
      known.add(sig.card.id);
      passedAssignments.push({ seat: s as SeatIndex, card: sig.card });
    }
  });

  // An order dealt in the open to the courier who holds its card.
  state.coop?.tasks.forEach((task) => {
    if (task.held !== true || task.owner === null || task.card === undefined) return;
    if (knownHandSeats.has(task.owner) || known.has(task.card.id)) return;
    known.add(task.card.id);
    passedAssignments.push({ seat: task.owner, card: task.card });
  });

  const unknown = fullDeck.filter((c) => !known.has(c.id));

  // Seat the still-held flipped card with its holder when that hand is one we
  // resample. The holder comes from the public `flippedCardHolder` stamp, never
  // from scanning opponents' hands: a state reconstructed from the wire fills
  // those with placeholders. A state without the stamp (a local save from
  // before it existed) falls back to the scan, which is sound there because a
  // local state holds real hands.
  const flippedHolder: SeatIndex | null = (() => {
    if (!flipped || flippedSeen) return null;
    if (state.trump.flippedCardHolder != null) return state.trump.flippedCardHolder;
    for (const s of state.hands.keys() as IterableIterator<SeatIndex>) {
      if (state.hands[s].some((c) => c.id === flipped.id)) return s;
    }
    return null;
  })();
  const flippedAssignment: { seat: SeatIndex; card: Card } | null =
    flipped && flippedHolder != null && !knownHandSeats.has(flippedHolder)
      ? { seat: flippedHolder, card: flipped }
      : null;

  const ranking = rankingOf(def, state);
  const mem = computeTableMemory(state, ranking);
  const voids = mem.voids;

  // A suit outside the standard four that is led like any other (The Muted
  // Horn's Horns): a seat that did not follow it holds none. The table memory
  // tracks the four standard suits only, so these voids are read here.
  const extraVoids: Set<Suit>[] = state.hands.map(() => new Set<Suit>());
  const noteExtra = (lead: Suit | null, plays: readonly { readonly seat: SeatIndex; readonly card: Card }[]): void => {
    if (lead === null || isStandardSuit(lead) || lead === 'wizard' || lead === 'jester' || lead === ranking.nullSuit) return;
    for (const p of plays) if (ranking.effectiveSuit(p.card, state.trump.suit) !== lead) extraVoids[p.seat]!.add(lead);
  };
  for (const t of state.completedTricks) noteExtra(t.leadSuit, t.plays);
  if (state.phase.kind === 'playing') noteExtra(state.phase.trick.leadSuit, state.phase.trick.plays);

  // What a signal said (co-operative play). A count: the seat held exactly
  // that many of the suit when it sent the signal, so it holds that many less
  // what it has played of the suit since.
  const exact: Map<Suit, number>[] = state.hands.map(() => new Map<Suit, number>());
  const bounds: { suit: Suit; above?: number; below?: number }[][] = state.hands.map(() => []);
  state.coop?.signals.forEach((sent, s) => {
    if (knownHandSeats.has(s as SeatIndex)) return;
    const seatPlays: Card[] = [];
    for (const t of state.completedTricks) for (const p of t.plays) if (p.seat === s) seatPlays.push(p.card);
    if (state.phase.kind === 'playing') for (const p of state.phase.trick.plays) if (p.seat === s) seatPlays.push(p.card);
    for (const sig of sent) {
      const suit = ranking.effectiveSuit(sig.card, state.trump.suit);
      const value = ranking.rankValue(sig.card, state.trump.suit);
      const since = seatPlays.slice(sig.played).filter((c) => ranking.effectiveSuit(c, state.trump.suit) === suit).length;
      // 'only' is a count of one. 'highest' and 'lowest' bound the suit for
      // the rest of the hand: a hand never gains cards.
      const count = sig.count ?? (sig.tag === 'only' ? 1 : undefined);
      if (count !== undefined) exact[s]!.set(suit, Math.max(0, count - since));
      if (sig.tag === 'highest') bounds[s]!.push({ suit, above: value });
      if (sig.tag === 'lowest') bounds[s]!.push({ suit, below: value });
    }
  });
  const barred = (seat: SeatIndex, card: Card): boolean => {
    const b = bounds[seat]!;
    if (b.length === 0) return false;
    const suit = ranking.effectiveSuit(card, state.trump.suit);
    const value = ranking.rankValue(card, state.trump.suit);
    return b.some((x) => x.suit === suit && ((x.above !== undefined && value > x.above) || (x.below !== undefined && value < x.below)));
  };

  // Seats we must fill from the unknown pool = everyone whose hand we don't
  // already know (own hand, exposed dummy, declaring partner's hand).
  const opponents: SeatIndex[] = state.hands.map((_, i) => i as SeatIndex).filter((i) => !knownHandSeats.has(i));

  // With no trump suit named, a ranking may still have a suit of its own that
  // wins like one (Skat's jacks in a grand). The table memory tracks the four
  // printed suits only, so who has shown out of that one is read here.
  const wild = state.trump.suit === null ? ranking.trumpWhenNoTrump : undefined;
  const wildVoid = new Set<SeatIndex>();
  if (wild !== undefined) {
    const read = (plays: readonly { readonly seat: SeatIndex; readonly card: Card }[], lead: string | null): void => {
      if (lead !== wild) return;
      for (const p of plays) if (ranking.effectiveSuit(p.card, null) !== wild) wildVoid.add(p.seat);
    };
    for (const t of state.completedTricks) read(t.plays, t.leadSuit);
    if (state.phase.kind === 'playing') read(state.phase.trick.plays, state.phase.trick.leadSuit);
  }

  // Fill the most constrained opponent first.
  const voidCountFor = (seat: SeatIndex): number => {
    const v = voids[seat];
    if (!v) return 0;
    return (v.clubs ? 1 : 0) + (v.diamonds ? 1 : 0) + (v.hearts ? 1 : 0) + (v.spades ? 1 : 0);
  };
  opponents.sort((a, b) => voidCountFor(b) - voidCountFor(a));

  const targetSizes = state.hands.map((h) => h.length);

  function tryDeal(): { readonly dealt: readonly Card[][]; readonly left: readonly Card[] } | null {
    const pool = shuffle(unknown, rng);
    const remaining = [...pool];
    const dealt: Card[][] = state.hands.map(() => []);

    // Whist family: seat the publicly-known flipped trump card with its
    // holder (the dealer) first. The rest of that seat's hand fills from
    // `remaining` as usual.
    if (flippedAssignment) {
      dealt[flippedAssignment.seat]!.push(flippedAssignment.card);
    }

    // Seat the perspective's known passed cards with their recipient before the
    // void-aware fill. Like the flipped card, these are known facts (not drawn
    // from the pool), and their slots count toward the recipient's target below.
    for (const pa of passedAssignments) {
      dealt[pa.seat]!.push(pa.card);
    }

    // Signalled counts first: each such seat takes exactly its number of the
    // suit (the cards already seated with it included), and no more later.
    for (const opp of opponents) {
      for (const [suit, want] of exact[opp]!) {
        const have = dealt[opp]!.filter((c) => ranking.effectiveSuit(c, state.trump.suit) === suit).length;
        for (let need = want - have; need > 0; need--) {
          const j = remaining.findIndex((c) => ranking.effectiveSuit(c, state.trump.suit) === suit && !barred(opp, c));
          if (j === -1) return null;
          dealt[opp]!.push(remaining.splice(j, 1)[0]!);
        }
        if (dealt[opp]!.length > (targetSizes[opp] ?? 0)) return null;
      }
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
          // By effective suit: a void in trump keeps the bowers and the joker out too.
          const suit = ranking.effectiveSuit(card, state.trump.suit);
          if (isStandardSuit(suit) && oppVoids?.[suit]) continue;
          if (extraVoids[opp]!.has(suit) || exact[opp]!.has(suit) || barred(opp, card)) continue;
          if (suit === wild && wildVoid.has(opp)) continue;
          pickedIdx = j;
          break;
        }
        if (pickedIdx === -1) return null;
        dealt[opp]!.push(remaining.splice(pickedIdx, 1)[0]!);
      }
    }
    return { dealt, left: remaining };
  }

  // Retry count: the greedy "most-constrained-first" deal can dead-end on
  // satisfiable CSPs depending on shuffle order. MAX_RETRIES fresh shuffles
  // bring the measured failure rate from ~22% to ~5% on Whist's late-trick
  // states (where void constraints are tightest) without materially affecting
  // compute (each retry is O(handSize × unknown.length) — single-digit ms
  // total even at 16x).
  const MAX_RETRIES = 16;
  let deal: { readonly dealt: readonly Card[][]; readonly left: readonly Card[] } | null = null;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    deal = tryDeal();
    if (deal) break;
  }
  const dealt = deal?.dealt ?? null;

  // If void-aware dealing fails after retries, the inferred constraints are
  // genuinely impossible to satisfy with the available cards. Throwing here
  // is strictly better than the Stage 1 artifact's fallback of an unconstrained shuffle,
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

  // Secret bids: each opponent whose bid I cannot see laid aside some of the
  // cards left over; draw them, and its bid is whatever they encode. (Every
  // leftover card is someone's discard: the deck is exactly dealt.)
  const bidOf = def.passing?.bidOf;
  if (secret && bidOf && state.discards && deal) {
    const left = [...deal.left];
    let discards = state.discards;
    let bids = state.bids;
    for (const s of state.hands.keys() as IterableIterator<SeatIndex>) {
      if (s === perspective || !secret[s]) continue;
      const size = def.passing?.passSize ?? 0;
      const drawn = left.splice(0, size);
      discards = setSeat(discards, s, drawn);
      bids = setSeat(bids, s, bidOf(drawn));
    }
    return { ...state, hands: newHands, discards, bids };
  }

  // The kitty a perspective cannot see is whatever the sample left undealt.
  if (state.kitty !== undefined && !kittyKnown && deal) {
    return { ...state, hands: newHands, kitty: deal.left.slice(0, state.kitty.length) };
  }
  return { ...state, hands: newHands };
}
