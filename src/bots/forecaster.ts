// Forecaster — Monte-Carlo lookahead bot.
//
// For each legal card, samples K determinizations and simulates the rest of
// the hand using Tactician at every seat. It plays the Tactician's own card
// unless another did better on those same deals by more than the sampling
// explains (the anchor, in forecasterChooseCard); reward is normalized so
// that higher is better (Hearts' points are inverted in the reward function).
//
// Bidding (Oh Hell, Wizard): K determinizations, simulate from current state,
// record how many tricks our seat takes in each sample — under trick-hunting
// play for nonzero candidate bids and under duck play for a 0 bid (Tactician's
// play branches on its own bid). For every candidate bid, compute expected
// payoff via `def.bidding.payoff(tricks, bid)` against the matching
// distribution. Pick the bid with highest mean expected payoff.
//
// Hearts passing: K candidate pass-sets (heuristic-narrowed from C(13,3)),
// adversarial-pass-model opponents (they pass via Tactician on their
// determinized hands), simulate, score. Picks the lowest-mean-points set.

import type {
  Call,
  Card,
  GameDef,
  HandState,
  SeatIndex,
} from '../core/types.js';
import { applyMove } from '../core/engine.js';
import { teamOf } from '../core/types.js';
import { protocolLegalCalls } from '../modules/auction.js';
import { determinize } from '../modules/determinize.js';
import { mulberry32 } from '../modules/prng.js';
import { tricksWon } from '../modules/scoring.js';
import { simulateToScoring } from '../modules/simulator.js';
import type { BotContext, BotStrategy } from './types.js';
import { terminalReward } from './reward.js';
import { misereCard, sealedBid, sealedChallenge, sealedPlay, ordersPlay, ordersPostcard, ordersTake, prepareBotKits, searchDiscard } from './botKits.js';
import { tempoLead, type LeadReading } from './tempo.js';
import { moonThreshold, shooterCard, shooterPass } from './moon.js';
import { avoidancePenalty, tacticianBid, tacticianCall, tacticianPass, tacticianPlayoutCard, tacticianStandingCard, tacticianTrumpCall } from './tactician.js';

// ─── Sample helpers ─────────────────────────────────────────────────────────

/** Standard errors of the paired gain a card needs to displace the Tactician's card. */
const ANCHOR_Z = 0.5;

const samplesPerCard = (cardsLeft: number): number =>
  cardsLeft >= 10 ? 16 : cardsLeft >= 5 ? 24 : 32;

/** Trim 10% outliers and return the mean of the rest. */
function trimmedMean(samples: readonly number[]): { mean: number; variance: number } {
  if (samples.length === 0) return { mean: -Infinity, variance: 0 };
  const sorted = [...samples].sort((a, b) => a - b);
  const trim = Math.max(0, Math.floor(sorted.length * 0.1));
  const middle = sorted.slice(trim, sorted.length - trim);
  const mean = middle.reduce((a, b) => a + b, 0) / middle.length;
  const variance = middle.reduce((a, b) => a + (b - mean) ** 2, 0) / middle.length;
  return { mean, variance };
}

function tacticianPolicies(def: GameDef): Parameters<typeof simulateToScoring>[2] {
  return {
    play: (state, seat) => {
      const rng = mulberry32(seat * 7 + 13);
      return tacticianPlayoutCard({ state, def, seat, rng });
    },
    bid: (state, seat) => {
      const rng = mulberry32(seat * 11 + 17);
      return tacticianBid({ state, def, seat, rng });
    },
    pass: (state, seat) => {
      const rng = mulberry32(seat * 13 + 19);
      return tacticianPass({ state, def, seat, rng });
    },
  };
}

/** The Tactician's card play as a play-out policy (a fixed stream per seat, as above). */
export function tacticianPlay(def: GameDef): (state: HandState, seat: SeatIndex) => Card {
  return (state, seat) => tacticianPlayoutCard({ state, def, seat, rng: mulberry32(seat * 7 + 13) });
}

// ─── The planned moon ───────────────────────────────────────────────────────
//
// Where taking every point pays (`botHints.takeAllPays`), the hand is also
// played out with this seat shooting: `shooterCard` at its every turn until
// the attempt dies, the ordinary play after that, and the other seats
// defending as the Tactician does. The same sampled deals are played the
// ordinary way, and the seat shoots when the paired gain clears its nerve's
// bar (`moonThreshold`). Asked again at every card, so an attempt that stops
// paying is dropped at once, and one that another seat ends plays on as an
// ordinary hand.

/** `policies` with `seat` going for every point while it can. */
function shootingPolicies(def: GameDef, root: HandState, seat: SeatIndex, policies: ReturnType<typeof tacticianPolicies>): ReturnType<typeof tacticianPolicies> {
  const penalty = avoidancePenalty(def, root);
  return {
    ...policies,
    play: (state, s) => (s === seat ? shooterCard(state, s, def.legalMoves(state, s), penalty) : null) ?? policies.play(state, s),
  };
}

/** Does a mean paired gain over `diffs` clear `z` standard errors? */
function clears(diffs: readonly number[], z: number): boolean {
  const n = diffs.length;
  if (n < 4) return false;
  const mean = diffs.reduce((a, b) => a + b, 0) / n;
  const se = Math.sqrt(diffs.reduce((a, b) => a + (b - mean) ** 2, 0) / n / (n - 1));
  return mean > 0 && mean > z * se;
}

/** Deals each choice is played out on in a co-operative game. */
const COOP_SAMPLES = 24;

// ─── Card choice ────────────────────────────────────────────────────────────

function forecasterChooseCard(ctx: BotContext): Card {
  const { state, def, seat, rng } = ctx;
  const legal = def.legalMoves(state, seat);
  if (legal.length === 0) throw new Error('forecaster: no legal moves');
  if (legal.length === 1) return legal[0]!;
  // A co-operative game: its own search, with its orders' rules in every chair (bots/mutedHornBot.ts).
  if (def.coop) return ordersPlay(ctx, legal, COOP_SAMPLES);
  // Sealed bids read from open play (Under the Rose): the kit's expert, which hides its number.
  if (def.challenge) return sealedPlay(ctx, legal, 2);
  // A rule the play-outs cannot judge (stopping a moon) is not searched.
  const standing = tacticianStandingCard(ctx);
  if (standing && legal.some((c) => c.id === standing.id)) return standing;

  // A misère is solved outright, by defender and declarer (bots/misereDefence.ts); the play-outs decide only what it leaves open.
  if (state.contract?.misere) {
    const solved = misereCard(ctx, tacticianPlayoutCard({ state, def, seat, rng: mulberry32(seat * 7 + 13) }));
    if (solved) return solved;
  }

  const cardsLeft = (state.hands[seat] ?? []).length;
  const N = samplesPerCard(cardsLeft);
  const policies = tacticianPolicies(def);

  // Common random numbers: sample the world set ONCE and evaluate every
  // candidate card on the SAME determinized worlds. Re-sampling per candidate
  // (as before) meant two near-equal cards were compared on different worlds, so
  // sampling luck alone could flip the argmax and break seeded reproducibility.
  // applyMove/simulateToScoring never mutate their input (immutable engine), so
  // reusing each world across candidates is safe.
  const worlds: HandState[] = [];
  for (let i = 0; i < N; i++) {
    try {
      worlds.push(determinize(def, state, seat, rng));
    } catch {
      // Skip infeasible determinizations.
    }
  }

  // The anchor: the card the Tactician would play here. Every card is
  // measured against it world by world (the same sampled deals), and the
  // search leaves it only for a card that is better by more than the sampling
  // could explain: a mean gain over `ANCHOR_Z` standard errors of the paired
  // differences. Without it the choice among near-equal cards was sampling
  // noise (Euchre: 16–32 worlds cannot tell a quarter-point apart), and the
  // Forecaster gave back in such spots what it won in the clear ones.
  const anchorCard = tacticianPlayoutCard({ state, def, seat, rng: mulberry32(seat * 7 + 13) });
  const anchor = legal.find((c) => c.id === anchorCard.id) ?? legal[0]!;
  const rewardOf = (card: Card, world: HandState): number | null => {
    try {
      const afterMove = applyMove(def, world, { kind: 'play', seat, card });
      return terminalReward(def, simulateToScoring(def, afterMove, policies), seat, ctx.temperament);
    } catch {
      return null; // an impossible follow-on for this (card, world)
    }
  };
  const base = worlds.map((w) => rewardOf(anchor, w));

  // The planned moon: the shooter's card, the hand played on as a shooter.
  if (def.botHints.takeAllPays?.(state)) {
    const shot = shooterCard(state, seat, legal, avoidancePenalty(def, state));
    if (shot) {
      const shooting = shootingPolicies(def, state, seat, policies);
      const gains: number[] = [];
      worlds.forEach((world, i) => {
        const b = base[i];
        if (b === null || b === undefined) return;
        try {
          gains.push(terminalReward(def, simulateToScoring(def, applyMove(def, world, { kind: 'play', seat, card: shot }), shooting), seat, ctx.temperament) - b);
        } catch {
          // an impossible follow-on in this world
        }
      });
      if (clears(gains, moonThreshold(ctx.temperament?.nerve))) return shot;
    }
  }

  let best: LeadReading = { card: anchor, mean: 0, se: 0 };
  const readings: LeadReading[] = [best];
  for (const card of legal) {
    if (card.id === anchor.id) continue;
    let n = 0;
    let sum = 0;
    let sumSq = 0;
    worlds.forEach((world, i) => {
      const b = base[i];
      if (b === null || b === undefined) return;
      const r = rewardOf(card, world);
      if (r === null) return;
      const d = r - b;
      n++;
      sum += d;
      sumSq += d * d;
    });
    if (n < 4) continue;
    const mean = sum / n;
    const se = Math.sqrt(Math.max(0, sumSq / n - mean * mean) / (n - 1));
    readings.push({ card, mean, se });
    if (mean > best.mean && mean > ANCHOR_Z * se) best = { card, mean, se };
  }
  // Tempo: on lead, a seat that forces the play (or sits back) takes the lead
  // of its kind when the play-outs cannot tell it from the best one.
  return tempoLead(def, state, seat, ctx.temperament?.tempo ?? 0, best, readings);
}

// ─── Auction call by play-out (Pitch) ───────────────────────────────────────
//
// For a def that asks (`botHints.searchCalls`): the heuristic bidder's call,
// a pass and the lowest legal bid are each tried on the same sampled deals,
// the other seats finishing the auction with the heuristic bidder and
// everyone playing the hand out. The call with the best mean reward is made.

const CALL_SAMPLES = 40;

function forecasterChooseCall(ctx: BotContext): Call {
  const { state, def, seat, rng } = ctx;
  const base = tacticianCall(ctx);
  if (!def.botHints.searchCalls || state.phase.kind !== 'auction' || !def.auction || !def.partnerships) return base;
  const side = teamOf(def.partnerships, seat);
  const legal = protocolLegalCalls(def.auction, state.phase, side, def.partnerships, state.houseRules);
  const same = (a: Call, b: Call) =>
    a.kind === b.kind &&
    (a.kind !== 'bid' || (b.kind === 'bid' && a.level === b.level && a.strain === b.strain && a.direction === b.direction));
  const candidates: Call[] = [];
  const add = (c: Call | undefined) => {
    if (c && legal.some((l) => same(l, c)) && !candidates.some((x) => same(x, c))) candidates.push(c);
  };
  add(base);
  add(legal.find((c) => c.kind === 'pass'));
  add(legal.find((c) => c.kind === 'bid'));
  if (candidates.length < 2) return candidates[0] ?? base;

  const policies = tacticianPolicies(def);
  const worlds: HandState[] = [];
  for (let i = 0; i < CALL_SAMPLES; i++) {
    try {
      worlds.push(determinize(def, state, seat, rng));
    } catch {
      // Skip infeasible determinizations.
    }
  }
  let best = base;
  let bestMean = -Infinity;
  for (const call of candidates) {
    const samples: number[] = [];
    for (const world of worlds) {
      try {
        let s = applyMove(def, world, { kind: 'call', seat, call });
        while (s.phase.kind === 'auction') {
          const who = s.phase.toCall;
          s = applyMove(def, s, { kind: 'call', seat: who, call: tacticianCall({ state: s, def, seat: who, rng: mulberry32(who * 17 + 23) }) });
        }
        samples.push(terminalReward(def, simulateToScoring(def, s, policies), seat, ctx.temperament));
      } catch {
        // Skip a world the play-out cannot finish.
      }
    }
    if (samples.length === 0) continue;
    const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
    if (mean > bestMean) {
      bestMean = mean;
      best = call;
    }
  }
  return best;
}

// ─── Bid optimization (Oh Hell, Wizard) ─────────────────────────────────────

function forecasterChooseBid(ctx: BotContext): number {
  const { state, def, seat, rng } = ctx;
  if (!def.bidding) return tacticianBid(ctx);
  if (def.challenge) return sealedBid(ctx, 2);
  const handSize = (state.hands[seat] ?? []).length;
  const maxBid = def.bidding.maxBid(handSize);
  const policies = tacticianPolicies(def);
  const NUM_SAMPLES = 32;

  const hookForbidden =
    state.phase.kind === 'bidding' ? state.phase.hookForbidden : null;

  // Tactician's card play branches on the seat's OWN bid — a 0 bid ducks
  // every trick, anything else hunts tricks (tactician.ts). So one
  // tricks-taken distribution cannot grade every candidate bid: evaluating
  // payoff(t, 0) on trick-hunting samples systematically undervalues 0/nil
  // bids. Play distinguishes only bid==0 from bid>0, so two distributions
  // cover the candidate space exactly: one with our seat bidding via
  // Tactician (trick-hunting play), one with our seat forced to bid 0
  // (duck play). Common random numbers: both are simulated on the SAME
  // determinized worlds so the 0-vs-nonzero comparison isn't polluted by
  // sampling luck.
  const tacticianSimBid = policies.bid;
  const duckPolicies: typeof policies = {
    ...policies,
    bid: (s, b) =>
      b === seat ? 0 : tacticianSimBid ? tacticianSimBid(s, b) : 0,
  };
  const wantDuck = hookForbidden !== 0; // sample ducks only if bid 0 is legal
  const huntSamples: number[] = [];
  const duckSamples: number[] = [];
  for (let i = 0; i < NUM_SAMPLES; i++) {
    let det: HandState;
    try {
      det = determinize(def, state, seat, rng);
    } catch {
      continue; // infeasible world
    }
    try {
      const final = simulateToScoring(def, det, policies);
      huntSamples.push(tricksWon(final.wonCards[seat] ?? []));
    } catch {
      /* skip */
    }
    if (wantDuck) {
      try {
        const final = simulateToScoring(def, det, duckPolicies);
        duckSamples.push(tricksWon(final.wonCards[seat] ?? []));
      } catch {
        /* skip */
      }
    }
  }
  if (huntSamples.length === 0) return tacticianBid(ctx);

  let bestBid = 0;
  let bestEv = -Infinity;
  for (let b = 0; b <= maxBid; b++) {
    if (hookForbidden !== null && b === hookForbidden) continue;
    const samples = b === 0 && duckSamples.length > 0 ? duckSamples : huntSamples;
    let ev = 0;
    for (const t of samples) ev += def.bidding.payoff(t, b, state.houseRules);
    ev /= samples.length;
    if (ev > bestEv) {
      bestEv = ev;
      bestBid = b;
    }
  }
  return bestBid;
}

// ─── Hearts pass MC evaluation ──────────────────────────────────────────────
//
// Adversarial pass-modeling: opponents pass via Tactician on their
// determinized hands. The trick is that *all four* players pass
// simultaneously, so we apply our candidate pass + bots' inferred passes,
// then play out.
//
// Candidate set: instead of trying all C(13, 3) = 286 sets, narrow to the
// top ~12 heuristic candidates (Tactician's pass + variations: swap one card
// at a time with the next-most-attractive). Empirically the Stage 1 artifact found this
// captures the strong-pass space without explosion.

function generateCandidatePassSets(hand: readonly Card[], baseSet: readonly Card[]): Card[][] {
  const candidates: Card[][] = [[...baseSet]];
  const baseIds = new Set(baseSet.map((c) => c.id));
  const reserve = hand.filter((c) => !baseIds.has(c.id));
  // For each card in base, swap it with each card in reserve (limited).
  for (let i = 0; i < baseSet.length; i++) {
    for (const swap of reserve.slice(0, 4)) {
      const replaced = [...baseSet];
      replaced[i] = swap;
      candidates.push(replaced);
    }
  }
  return candidates;
}

/** Sampled deals on which a shooter's pass is tried against the best ordinary one. */
const MOON_PASS_SAMPLES = 24;

function forecasterChoosePass(ctx: BotContext): readonly Card[] {
  const { state, def, seat, rng } = ctx;
  if (!def.passing) return tacticianPass(ctx);
  // Pinochle's exchange is made in turn between two partners, not searched.
  if (def.botHints.auctionStyle === 'pinochle') return tacticianPass(ctx);
  const hand = state.hands[seat] ?? [];
  if (hand.length < def.passing.passSize) return tacticianPass(ctx);

  const baseSet = tacticianPass(ctx);
  const candidates = generateCandidatePassSets(hand, baseSet);
  const NUM_SAMPLES = 8;
  const policies = tacticianPolicies(def);

  /** The hand played out from `det` after this seat passes `cards` and the others pass as the Tactician does. */
  const playOut = (start: HandState, cards: readonly Card[], pol: typeof policies): number | null => {
    try {
      let det = start;
      if (det.phase.kind !== 'passing') return null;
      det = applyMove(def, det, { kind: 'passSelect', seat, cards });
      while (det.phase.kind === 'passing') {
        const next = det.phase.pass.selections.findIndex((s) => s === null);
        if (next < 0) break;
        const oppSeat = next as SeatIndex;
        const oppPass = tacticianPass({ state: det, def, seat: oppSeat, rng });
        det = applyMove(def, det, { kind: 'passSelect', seat: oppSeat, cards: oppPass });
      }
      const final = simulateToScoring(def, det, pol);
      // The shared terminal reward (higher = better for the seat, Hearts'
      // lower-is-better inverted there), the same contract as card play.
      return final.phase.kind === 'scoring' ? terminalReward(def, final, seat, ctx.temperament) : null;
    } catch {
      return null;
    }
  };

  let bestSet = baseSet;
  let bestMean = -Infinity; // terminalReward: higher = better for this seat

  for (const candidate of candidates) {
    const samples: number[] = [];
    for (let i = 0; i < NUM_SAMPLES; i++) {
      let det: HandState;
      try {
        det = determinize(def, state, seat, rng);
      } catch {
        continue;
      }
      const r = playOut(det, candidate, policies);
      if (r !== null) samples.push(r);
    }
    if (samples.length === 0) continue;
    const { mean } = trimmedMean(samples);
    if (mean > bestMean) {
      bestMean = mean;
      bestSet = [...candidate];
    }
  }

  // The planned moon starts here: keep the high cards, pass the low ones, and
  // play the hand as a shooter, against the best ordinary pass on the same deals.
  if (def.botHints.takeAllPays?.(state)) {
    const shootSet = shooterPass(hand, def.passing.passSize, avoidancePenalty(def, state));
    if (shootSet.length === def.passing.passSize) {
      const shooting = shootingPolicies(def, state, seat, policies);
      const gains: number[] = [];
      for (let i = 0; i < MOON_PASS_SAMPLES; i++) {
        let det: HandState;
        try {
          det = determinize(def, state, seat, rng);
        } catch {
          continue;
        }
        const usual = playOut(det, bestSet, policies);
        const shot = playOut(det, shootSet, shooting);
        if (usual !== null && shot !== null) gains.push(shot - usual);
      }
      if (clears(gains, moonThreshold(ctx.temperament?.nerve))) return shootSet;
    }
  }
  return bestSet;
}

export const forecasterBot: BotStrategy = {
  id: 'forecaster',
  name: 'Forecaster',
  chooseCard: forecasterChooseCard,
  chooseBid: forecasterChooseBid,
  choosePass: forecasterChoosePass,
  // Ninety-Nine: the heuristic's best 8 discards, each played out on 16 sampled deals.
  chooseDiscard: (ctx) => searchDiscard(ctx, { candidates: 8, samples: 16 }, tacticianPlay(ctx.def)),
  chooseCall: forecasterChooseCall,
  chooseTrumpCall: tacticianTrumpCall,
  chooseClaim: (ctx) => ordersTake(ctx, COOP_SAMPLES),
  chooseSignal: ordersPostcard,
  chooseChallenge: (ctx) => sealedChallenge(ctx, 2),
  prepare: prepareBotKits,
};
