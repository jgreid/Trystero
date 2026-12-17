// Composable scoring pipeline.
//
// Each game's scoring is a sequence of `ScoringStage`s. Stages run in order
// and combine into the final HandScoreResult. The pipeline runs over the
// `HandState` at hand-end, when the phase is `scoring`.
//
// Stages:
//   - secondPlaceSuitPoints    (Sloppy Seconds)
//   - minimumFloor(floor, rule?) (Sloppy Seconds floor; a stage factory)
//   - trickCount               (Whist, Diminishing Whist)
//   - ohHellBidPayoff          (Oh Hell)
//   - wizardBidPayoff          (Wizard)
//   - spadesPartnershipPayoff  (Spades — team contract + nil; bags in breakdown)
//   - bridgeScoring            (Bridge — made contracts pay the declaring side,
//                                undertricks pay the defenders; passed out = 0)
//   - bridgeImpScoring         (Bridge (IMPs) — the board's swing converted to
//                                IMPs; passed-out boards vs. an estimated par)
//   - heartsPoints             (Hearts — handles shoot-the-moon)
//
// Cross-hand state is not a stage: Spades' sandbag penalty runs in the
// match-level `spadesSandbagFinalize` hook (GameDef.finalizeMatch).

import type {
  BidsState,
  Card,
  Contract,
  Doubling,
  FinalizeMatchContext,
  FinalizeMatchResult,
  HandScoreResult,
  HandState,
  HouseRules,
  MatchAux,
  Partnerships,
  SeatIndex,
  SeatTuple,
  Strain,
} from '../core/types.js';
import { teamOf, cardPoints, CROSS_TABLE, SEATS, STANDARD_SUITS } from '../core/types.js';

export interface ScoringAccumulator {
  /** Running per-seat scores (mutable within a single pipeline run). */
  scores: number[];
  /** Pre-floor raw scores, for UI breakdown. */
  raw: number[];
  /** Which seats had their score adjusted by a floor. */
  floored: boolean[];
  /** Per-seat breakdown blobs — stages may append keys. */
  breakdown: Record<string, unknown>[];
  /** Hearts: if a moon was shot, which seat. */
  shotTheMoon?: SeatIndex;
}

const bump = (arr: number[], i: number, val: number): void => {
  arr[i] = (arr[i] ?? 0) + val;
};

export type ScoringStage = (acc: ScoringAccumulator, state: HandState) => void;

export type ScoringPipeline = (state: HandState) => HandScoreResult;

/** Tricks a seat won, from its captured-card pile (4 cards per trick: the four-handed games). */
export const tricksWon = (wonCards: readonly Card[]): number => Math.floor(wonCards.length / 4);

/** Tricks each chair won, counted from the tricks themselves: right at a table of any size. */
export const tricksTaken = (state: HandState): number[] => {
  // A state that carries piles but no trick record (a hand-built one) is the standard table's.
  if (state.completedTricks.length === 0) return state.wonCards.map(tricksWon);
  const t = state.hands.map(() => 0);
  for (const trick of state.completedTricks) t[trick.winner] = (t[trick.winner] ?? 0) + 1;
  return t;
};

/** A chair nobody plays from this hand (the empty chair of a three-player table, a seat that is out). */
const sitsOut = (state: HandState, seat: number): boolean => state.seatsInPlay?.[seat] === false;

/**
 * Split the four seats into the declaring side and the defenders for a resolved
 * Bridge contract, and total the declaring side's tricks. Shared by the point
 * and IMP scoring stages so the "declarer + dummy vs. the rest" partition lives
 * in exactly one place.
 */
const declaringSideInfo = (
  contract: Contract,
  wonCards: SeatTuple<readonly Card[]>,
): { declarerSide: readonly SeatIndex[]; defenders: readonly SeatIndex[]; declarerTricks: number } => {
  const declarerSide: readonly SeatIndex[] = [contract.declarer, contract.dummy];
  const defenders = SEATS.filter((s) => !declarerSide.includes(s));
  const declarerTricks = tricksWon(wonCards[contract.declarer]) + tricksWon(wonCards[contract.dummy]);
  return { declarerSide, defenders, declarerTricks };
};

const pointsInSuit = (wonCards: readonly Card[], suit: string): number =>
  wonCards.filter((c) => c.suit === suit).reduce((s, c) => s + cardPoints(c.rank), 0);

// ─── Stages ─────────────────────────────────────────────────────────────────

/** Sloppy Seconds: each suit's per-seat points; only the second-highest count credits. */
export const secondPlaceSuitPoints: ScoringStage = (acc, state) => {
  for (const suit of STANDARD_SUITS) {
    const perSeat = state.wonCards.map((wc, i) => ({ seat: i as SeatIndex, score: pointsInSuit(wc, suit) }));
    const unique = [...new Set(perSeat.map((s) => s.score))].sort((a, b) => b - a);
    const second = unique[1];
    if (second === undefined) continue;
    for (const { seat, score } of perSeat) {
      if (score === second) {
        bump(acc.scores, seat, score);
        bump(acc.raw, seat, score);
        const bd = acc.breakdown[seat] ?? {};
        bd[suit] = score;
        acc.breakdown[seat] = bd;
      }
    }
  }
};

/** Whist: one point per trick. */
export const trickCount: ScoringStage = (acc, state) => {
  const taken = tricksTaken(state);
  state.wonCards.forEach((_, i) => {
    const t = taken[i] ?? 0;
    bump(acc.scores, i, t);
    bump(acc.raw, i, t);
  });
};

/** Whist's book: a side scores only the tricks it takes beyond these. */
export const WHIST_BOOK = 6;

/**
 * Classic Whist: the side with more than six tricks scores one point for each
 * trick over six, to both partners; the other side scores nothing.
 */
export const whistOddTricks: ScoringStage = (acc, state) => {
  const tricksBy = state.wonCards.map(tricksWon);
  for (const [a, b] of CROSS_TABLE) {
    const teamTricks = (tricksBy[a] ?? 0) + (tricksBy[b] ?? 0);
    const points = Math.max(0, teamTricks - WHIST_BOOK);
    for (const seat of [a, b]) {
      bump(acc.scores, seat, points);
      bump(acc.raw, seat, points);
      acc.breakdown[seat] = {
        ...acc.breakdown[seat],
        tricks: tricksBy[seat] ?? 0,
        teamTricks,
        points,
        partner: seat === a ? b : a,
      };
    }
  }
};

/** Whist's reward for the search bots: the side's tricks this hand (0..13). */
export function whistSeatReward(state: HandState, seat: SeatIndex): number {
  const [a, b] = CROSS_TABLE[teamOf(CROSS_TABLE, seat)];
  return tricksWon(state.wonCards[a]) + tricksWon(state.wonCards[b]);
}

const readBids = (bids: BidsState): readonly number[] =>
  bids.map((b) => (b === null ? 0 : b));

// ─── Bid payoff (single source of truth) ────────────────────────────────────
//
// Both the ScoringStage (for hand-end scoring) and the BiddingProtocol.payoff
// (for the MC bid optimizer) consume these. Single source of truth — change
// the formula here and both the scorer and the optimizer pick it up.

/** Oh Hell's bonus for taking exactly the tricks bid. */
export const OH_HELL_EXACT_BONUS = 10;

/**
 * Oh Hell, the most widespread scoring (pagat.com/exact/ohhell.html): a point
 * for every trick taken, made or not, plus 10 for taking exactly the bid.
 */
export const ohHellPayoff = (tricks: number, bid: number): number =>
  tricks + (tricks === bid ? OH_HELL_EXACT_BONUS : 0);

/** Oh Hell's exact-only scoring (Blackout, Blob): 10 + the bid for taking exactly it, nothing for a miss. */
export const exactOnlyPayoff = (tricks: number, bid: number): number => (tricks === bid ? OH_HELL_EXACT_BONUS + bid : 0);

/** Romanian Whist's bonus for taking exactly the tricks bid. */
export const ROMANIAN_EXACT_BONUS = 5;

/** Romanian Whist: 5 + the bid for taking exactly it; a miss loses 1 for each trick over or under. */
export const romanianWhistPayoff = (tricks: number, bid: number): number =>
  tricks === bid ? ROMANIAN_EXACT_BONUS + bid : -Math.abs(tricks - bid);

/** Wizard: hit = 20 + 10 × bid; miss = −10 × |took − bid| (no zero floor). */
export const wizardPayoff = (tricks: number, bid: number): number =>
  tricks === bid ? 20 + 10 * bid : -10 * Math.abs(tricks - bid);

/**
 * Walk the (tricks, bid) corners of a payoff function over a given hand size
 * and report the (min, max). Used by game defs to derive MCTS reward
 * normalization parameters (`mctsRewardScale = max − min`, `negativeScoreShift
 * = −min`) without hand-coding a constant that can drift from the formula.
 */
export function bidPayoffRange(
  payoff: (tricks: number, bid: number) => number,
  handSize: number,
): { readonly min: number; readonly max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (let bid = 0; bid <= handSize; bid++) {
    for (let tricks = 0; tricks <= handSize; tricks++) {
      const v = payoff(tricks, bid);
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  return { min, max };
}

export const bidPayoffStage = (
  payoff: (tricks: number, bid: number, houseRules?: HouseRules) => number,
): ScoringStage =>
  (acc, state) => {
    const bids = readBids(state.bids);
    const taken = tricksTaken(state);
    state.wonCards.forEach((_, i) => {
      if (sitsOut(state, i)) return;
      const took = taken[i] ?? 0;
      const bid = bids[i] ?? 0;
      const score = payoff(took, bid, state.houseRules);
      bump(acc.scores, i, score);
      bump(acc.raw, i, score);
      acc.breakdown[i] = { ...acc.breakdown[i], bid, tricks: took };
    });
  };

export const ohHellBidPayoff: ScoringStage = bidPayoffStage(ohHellPayoff);
export const wizardBidPayoff: ScoringStage = bidPayoffStage(wizardPayoff);
export const romanianWhistBidPayoff: ScoringStage = bidPayoffStage(romanianWhistPayoff);

// ─── Partnership scoring (Spades) ───────────────────────────────────────────
//
// Spades pairs seats (0,2) vs (1,3). Per-team payoff is:
//   - made (contract tricks ≥ contract bid): 10 × contractBid + (bags × 1)
//   - missed:                                −10 × contractBid
// Both partners receive the same per-team value so the engine's per-seat
// SeatTuple<number> contract holds without modification.
//
// Nil (standard rule): a seat that bids exactly 0 scores ±SPADES_NIL_BONUS for
// the team (see spadesNilAdjust), and — importantly — a nil bidder's tricks do
// NOT count toward making the partner's contract. The contract is the sum of the
// team's POSITIVE bids, made from the non-nil partners' own tricks; the nil
// bidder's tricks only ever join the overtricks as bags. (See spadesTeamOutcome.)
// Blind nil (a nil bid before looking at the cards, `HandState.blind.declared`)
// is the same contract at ±SPADES_BLIND_NIL_BONUS.
// Sandbags (the −100 per 10 accumulated overtricks penalty) need cross-hand
// match state; that rides the engine's finalizeMatch accumulator seam.

export const SPADES_PARTNERS: Partnerships = CROSS_TABLE;

/** Base team payoff for a team with NO nil bidder: made = 10×bid + extras; missed = −10×bid. */
export const spadesPartnerPayoff = (
  teamTricks: number,
  teamBid: number,
): number => {
  if (teamTricks >= teamBid) {
    const extras = teamTricks - teamBid;
    return 10 * teamBid + extras;
  }
  return -10 * teamBid;
};

export interface SpadesTeamOutcome {
  /** Sum of the team's positive (non-nil) bids — the contract to make. */
  readonly contractBid: number;
  /** Tricks won by the team's non-nil seats (the only tricks that make the contract). */
  readonly contractTricks: number;
  /** All tricks won by the team (non-nil + nil bidders). */
  readonly totalTricks: number;
  readonly made: boolean;
  /** Team base score, before the per-seat nil ±SPADES_NIL_BONUS adjustments. */
  readonly base: number;
  /** Overtricks (bags) accrued this hand — includes a failed nil bidder's tricks. */
  readonly bags: number;
}

/**
 * Resolve a Spades team's per-hand outcome under the standard nil rule. The
 * contract is the sum of the team's positive bids, made from the non-nil
 * partners' own tricks; a nil bidder's tricks never help make it and instead
 * join the team's bags. Reduces to the plain `spadesPartnerPayoff` math when
 * neither partner bid nil.
 */
export function spadesTeamOutcome(
  bidA: number,
  bidB: number,
  tricksA: number,
  tricksB: number,
): SpadesTeamOutcome {
  const contractBid = (bidA === 0 ? 0 : bidA) + (bidB === 0 ? 0 : bidB);
  const contractTricks = (bidA === 0 ? 0 : tricksA) + (bidB === 0 ? 0 : tricksB);
  const totalTricks = tricksA + tricksB;
  const made = contractTricks >= contractBid;
  const base = made ? 10 * contractBid + (totalTricks - contractBid) : -10 * contractBid;
  const bags = made ? totalTricks - contractBid : totalTricks - contractTricks;
  return { contractBid, contractTricks, totalTricks, made, base, bags };
}

/** Standard nil award: a nil contract is worth ±this to the team. */
export const SPADES_NIL_BONUS = 100;
/** A nil bid before looking at the cards is worth twice that, either way. */
export const SPADES_BLIND_NIL_BONUS = 200;

/** Sandbags: every SPADES_BAG_THRESHOLD accumulated overtricks costs the team SPADES_BAG_PENALTY. */
export const SPADES_BAG_PENALTY = 100;
export const SPADES_BAG_THRESHOLD = 10;

/** Per-team bags (overtricks) earned this hand — includes a failed nil bidder's tricks. */
export function spadesHandBags(state: HandState): readonly [number, number] {
  const bids = readBids(state.bids);
  const tricksBy = state.wonCards.map(tricksWon);
  const teamBags = SPADES_PARTNERS.map(([a, b]) =>
    spadesTeamOutcome(bids[a] ?? 0, bids[b] ?? 0, tricksBy[a] ?? 0, tricksBy[b] ?? 0).bags,
  );
  return [teamBags[0] ?? 0, teamBags[1] ?? 0];
}

/**
 * Spades per-seat reward for the search bots: the side's margin over the
 * other side this hand, each side's score taken with its bags charged their
 * expected sandbag cost (SPADES_BAG_PENALTY / SPADES_BAG_THRESHOLD = 10 a
 * bag), so an overtrick is worth −9 net instead of +1 and Forecaster /
 * Strategist stop hunting bags (ROADMAP 5). The match's running bag count is
 * not visible here (the reward is hand-local by design); the expected cost
 * per bag is the same wherever the count stands.
 *
 * The margin, not the side's own score: a bot that counts only its own side
 * has no reason to set the other side's bid or nil, which is half of Spades
 * (bench/reward-ab.ts; lab/bot-experiments.md 2026-12-11).
 */
export function spadesSeatReward(state: HandState, seat: SeatIndex): number {
  if (state.phase.kind !== 'scoring') return 0;
  const scores = state.phase.result.handScores;
  const bags = spadesHandBags(state);
  const side = (team: number): number => (scores[SPADES_PARTNERS[team]![0]] ?? 0) - (SPADES_BAG_PENALTY / SPADES_BAG_THRESHOLD) * (bags[team as 0 | 1] ?? 0);
  const mine = teamOf(SPADES_PARTNERS, seat);
  return side(mine) - side(mine === 0 ? 1 : 0);
}

const readSpadesBags = (aux: MatchAux | undefined): [number, number] => {
  const bags = (aux as { readonly bags?: readonly number[] } | undefined)?.bags;
  return [bags?.[0] ?? 0, bags?.[1] ?? 0];
};

/**
 * Spades sandbags as a `GameDef.finalizeMatch` hook. Accumulates each hand's
 * per-team overtricks in `MatchState.aux.bags`; every 10 accumulated bags costs
 * that team 100 points (applied as a per-seat scoreDelta to both partners) and
 * the running count keeps the remainder. Pure: the running bags are read from
 * the prior aux and the next aux is returned.
 */
export function spadesSandbagFinalize(ctx: FinalizeMatchContext): FinalizeMatchResult {
  const prev = readSpadesBags(ctx.aux);
  const handBags = spadesHandBags(ctx.hand);
  const totals: [number, number] = [prev[0] + handBags[0], prev[1] + handBags[1]];
  const penalty: [number, number] = [0, 0];
  for (const t of [0, 1] as const) {
    while (totals[t] >= SPADES_BAG_THRESHOLD) {
      penalty[t] -= SPADES_BAG_PENALTY;
      totals[t] -= SPADES_BAG_THRESHOLD;
    }
  }
  const aux: MatchAux = { bags: totals };
  // Team 0 = seats 0,2; team 1 = seats 1,3 (SPADES_PARTNERS).
  if (penalty[0] === 0 && penalty[1] === 0) return { aux };
  const scoreDelta: SeatTuple<number> = [penalty[0], penalty[1], penalty[0], penalty[1]];
  return { aux, scoreDelta };
}

/**
 * Per-seat nil adjustment. A "nil" is an explicit bid of exactly 0: +bonus if
 * that seat took no tricks, −bonus if it took any. A null/absent bid or any
 * positive bid is not a nil and adjusts nothing. The nil bidder's tricks still
 * count toward the team total (so a failed nil's tricks become team bags) — the
 * team contract is the partner's bid, since nil contributes 0 to it.
 */
export function spadesNilAdjust(bid: number | null, tricks: number, blind = false): number {
  if (bid !== 0) return 0;
  const bonus = blind ? SPADES_BLIND_NIL_BONUS : SPADES_NIL_BONUS;
  return tricks === 0 ? bonus : -bonus;
}

export const spadesPartnershipPayoff: ScoringStage = (acc, state) => {
  const bids = readBids(state.bids);
  const tricksBy = state.wonCards.map(tricksWon);
  for (const [a, b] of SPADES_PARTNERS) {
    const outcome = spadesTeamOutcome(bids[a] ?? 0, bids[b] ?? 0, tricksBy[a] ?? 0, tricksBy[b] ?? 0);
    const blindA = state.blind?.declared[a] === true;
    const blindB = state.blind?.declared[b] === true;
    const nilA = spadesNilAdjust(state.bids[a] ?? null, tricksBy[a] ?? 0, blindA);
    const nilB = spadesNilAdjust(state.bids[b] ?? null, tricksBy[b] ?? 0, blindB);
    const base = outcome.base;
    const payoff = base + nilA + nilB;
    bump(acc.scores, a, payoff);
    bump(acc.scores, b, payoff);
    bump(acc.raw, a, payoff);
    bump(acc.raw, b, payoff);
    const shared = {
      teamBid: outcome.contractBid,
      teamTricks: outcome.totalTricks,
      teamBase: base,
      teamPayoff: payoff,
      teamMade: outcome.made,
      teamBags: outcome.bags,
    };
    acc.breakdown[a] = {
      ...acc.breakdown[a],
      bid: bids[a] ?? 0,
      tricks: tricksBy[a] ?? 0,
      ...shared,
      nil: (state.bids[a] ?? null) === 0,
      ...(blindA ? { blindNil: true } : {}),
      nilBonus: nilA,
      partner: b,
    };
    acc.breakdown[b] = {
      ...acc.breakdown[b],
      bid: bids[b] ?? 0,
      tricks: tricksBy[b] ?? 0,
      ...shared,
      nil: (state.bids[b] ?? null) === 0,
      ...(blindB ? { blindNil: true } : {}),
      nilBonus: nilB,
      partner: a,
    };
  }
};

// ─── Euchre ─────────────────────────────────────────────────────────────────

export const EUCHRE_PARTNERS: Partnerships = CROSS_TABLE;
/** Makers take 3 or 4 of the 5 tricks. */
export const EUCHRE_MAKE_POINTS = 1;
/** Makers take all 5 (a march). */
export const EUCHRE_MARCH_POINTS = 2;
/** A lone maker who takes all five tricks. */
export const EUCHRE_LONE_MARCH_POINTS = 4;
/** Makers take fewer than 3: the defenders are paid ("euchred"). */
export const EUCHRE_EUCHRED_POINTS = 2;

/** The hand's points and who gets them, from the makers' trick count (0..5). */
export function euchreOutcome(makerTricks: number, alone = false): { readonly points: number; readonly toMakers: boolean; readonly march: boolean; readonly euchred: boolean } {
  if (makerTricks >= 5) return { points: alone ? EUCHRE_LONE_MARCH_POINTS : EUCHRE_MARCH_POINTS, toMakers: true, march: true, euchred: false };
  if (makerTricks >= 3) return { points: EUCHRE_MAKE_POINTS, toMakers: true, march: false, euchred: false };
  return { points: EUCHRE_EUCHRED_POINTS, toMakers: false, march: false, euchred: true };
}

/**
 * Euchre: the makers (the team of `state.maker`) score 1 for three or four
 * tricks and 2 for all five; fewer than three and the defenders score 2. Both
 * partners get the team's points (like Spades); the other team scores 0.
 */
export const euchrePayoff: ScoringStage = (acc, state) => {
  const maker = state.maker ?? null;
  if (maker === null) return; // never for a hand that reached scoring through trump selection
  const makerTeam = teamOf(EUCHRE_PARTNERS, maker);
  // A lone hand: the maker's partner sat it out. All five tricks alone are worth four,
  // and a trick holds three cards, not four.
  const alone = state.seatsInPlay?.[(maker + 2) % 4] === false;
  const tricksBy = state.wonCards.map((won) => (alone ? Math.floor(won.length / 3) : tricksWon(won)));
  const teamTricks = EUCHRE_PARTNERS.map(([a, b]) => (tricksBy[a] ?? 0) + (tricksBy[b] ?? 0));
  const outcome = euchreOutcome(teamTricks[makerTeam] ?? 0, alone);
  const winners = outcome.toMakers ? makerTeam : ((1 - makerTeam) as 0 | 1);
  for (const [a, b] of EUCHRE_PARTNERS) {
    const team = teamOf(EUCHRE_PARTNERS, a);
    const points = team === winners ? outcome.points : 0;
    for (const seat of [a, b]) {
      bump(acc.scores, seat, points);
      bump(acc.raw, seat, points);
      acc.breakdown[seat] = {
        ...acc.breakdown[seat],
        tricks: tricksBy[seat] ?? 0,
        teamTricks: teamTricks[team] ?? 0,
        makers: team === makerTeam,
        maker,
        march: outcome.march,
        ...(alone ? { alone: true } : {}),
        euchred: outcome.euchred,
        points,
        partner: seat === a ? b : a,
      };
    }
  }
};

// ─── Bridge contract scoring ────────────────────────────────────────────────
//
// Duplicate-style per-board scoring. `bridgeContractScore` is the single source
// of truth (pure, exhaustively tested — see tests/bridgeScoring.test.ts), reused
// by the scoring stage and the bot reward. Both partners of a side receive the
// same per-board value (the Spades dual-write pattern) so the per-seat
// SeatTuple<number> contract and matchWinners hold without modification.
//
// Convention: the declaring side's points (when made) and the defenders'
// penalty points (when defeated) are both POSITIVE; the other side gets 0. This
// keeps every board a non-negative gain to exactly one side, which the
// "first partnership to targetScore wins" match model consumes directly.

/** Per-odd-trick base value: minors 20, majors 30, NT 30 (NT adds +10 for the first trick). */
function perTrickValue(strain: Strain): number {
  return strain === 'clubs' || strain === 'diamonds' ? 20 : 30;
}

/** Per-overtrick value, keyed on doubling/vulnerability (doubled/redoubled ignore strain). */
function overtrickValue(strain: Strain, vul: boolean, doubling: Doubling): number {
  if (doubling === 'doubled') return vul ? 200 : 100;
  if (doubling === 'redoubled') return vul ? 400 : 200;
  return perTrickValue(strain);
}

/**
 * Undertrick penalty (positive). Undoubled is linear; doubled is the cumulative
 * non-linear ladder; redoubled is exactly twice the doubled total. Depends only
 * on undertrick count, vulnerability, and doubling — never strain or level.
 */
export function undertrickPenalty(undertricks: number, vul: boolean, doubling: Doubling): number {
  if (undertricks <= 0) return 0;
  if (doubling === 'none') return (vul ? 100 : 50) * undertricks;
  let total = 0;
  for (let i = 1; i <= undertricks; i++) {
    if (vul) total += i === 1 ? 200 : 300;
    else total += i === 1 ? 100 : i <= 3 ? 200 : 300;
  }
  return doubling === 'redoubled' ? total * 2 : total;
}

export interface BridgeScoreOutcome {
  /** Points to the DECLARING side (>0 when made, 0 when defeated). */
  readonly side: number;
  /** Penalty points to the DEFENDING side (>0 when defeated, 0 when made). */
  readonly defenders: number;
  readonly breakdown: Record<string, unknown>;
}

/**
 * Pure contract scorer. Given the contract, the number of tricks the declaring
 * side won (0–13), and the declaring side's vulnerability, returns the board's
 * points. The game/part-score boundary is computed on the DOUBLED trick score
 * (so 2♥ doubled = 120 = game), and NT scores 40 for the first odd trick + 30
 * each thereafter. See STAGE6_BRIDGE_PLAN.md §7 for the full table + KAV.
 */
export function bridgeContractScore(
  contract: Contract,
  declarerTricks: number,
  vul: boolean,
): BridgeScoreOutcome {
  const { level, strain, doubling } = contract;
  const book = 6 + level;
  const mult = doubling === 'doubled' ? 2 : doubling === 'redoubled' ? 4 : 1;
  const ntFirstBonus = strain === 'notrump' ? 10 : 0;
  const trickScore = (perTrickValue(strain) * level + ntFirstBonus) * mult;

  if (declarerTricks >= book) {
    const overtricks = declarerTricks - book;
    const isGame = trickScore >= 100;
    const gameBonus = isGame ? (vul ? 500 : 300) : 50;
    const slamBonus = level === 7 ? (vul ? 1500 : 1000) : level === 6 ? (vul ? 750 : 500) : 0;
    const insult = doubling === 'doubled' ? 50 : doubling === 'redoubled' ? 100 : 0;
    const overtrickScore = overtricks * overtrickValue(strain, vul, doubling);
    const side = trickScore + gameBonus + slamBonus + insult + overtrickScore;
    return {
      side,
      defenders: 0,
      breakdown: {
        made: true, contractTricks: book, declarerTricks, overtricks, vulnerable: vul,
        trickScore, gameBonus, slamBonus, insult, overtrickScore, total: side,
      },
    };
  }

  const undertricks = book - declarerTricks;
  const penalty = undertrickPenalty(undertricks, vul, doubling);
  return {
    side: 0,
    defenders: penalty,
    breakdown: {
      made: false, contractTricks: book, declarerTricks, undertricks, vulnerable: vul, penalty,
    },
  };
}

/**
 * Per-partnership vulnerability for a board, via the canonical 16-board duplicate
 * cycle (index 0 = N-S, 1 = E-W). Deterministic from the board number — no
 * cross-deal state. (None: 1,8,11,14 · N-S: 2,5,12,15 · E-W: 3,6,9,16 ·
 * Both: 4,7,10,13.)
 */
const VULNERABILITY_CYCLE: readonly { readonly ns: boolean; readonly ew: boolean }[] = [
  { ns: false, ew: false }, { ns: true, ew: false }, { ns: false, ew: true }, { ns: true, ew: true }, // boards 1–4
  { ns: true, ew: false }, { ns: false, ew: true }, { ns: true, ew: true }, { ns: false, ew: false }, // 5–8
  { ns: false, ew: true }, { ns: true, ew: true }, { ns: false, ew: false }, { ns: true, ew: false }, // 9–12
  { ns: true, ew: true }, { ns: false, ew: false }, { ns: true, ew: false }, { ns: false, ew: true }, // 13–16
];

export function vulnerabilityForBoard(boardNumber: number): { readonly ns: boolean; readonly ew: boolean } {
  const idx = (((boardNumber - 1) % 16) + 16) % 16;
  return VULNERABILITY_CYCLE[idx]!;
}

/**
 * Per-SIDE terminal reward for a seat (the search bots' `botHints.seatReward`).
 * Unlike per-seat handScores (which is 0 for a side that "lost" the board), this
 * is the SIGNED board swing from the seat's side: positive when its side comes
 * out ahead (declarer makes / defenders set), negative by the magnitude when it
 * comes out behind (declarer goes down / defenders let it make). This makes the
 * declarer minimise undertricks when beaten and the defenders hold declarer to
 * the fewest overtricks — which per-seat scores can't express.
 */
export function bridgeSeatReward(state: HandState, seat: SeatIndex): number {
  if (state.phase.kind !== 'scoring' || !state.contract) return 0;
  const c = state.contract;
  // Recompute the RAW board swing from the contract + tricks taken, rather than
  // reading handScores. In real raw-point play this is identical to side −
  // defenders; the difference is the IMP-scored variant, whose handScores are
  // IMPs (0..24). Keeping the search reward in raw points preserves the
  // per-trick gradient (−50 vs −100, +420 vs +450) and the mctsRewardScale the
  // bot hints assume, so the bots play the same strong card game under either
  // scoring.
  const declarerTricks =
    tricksWon(state.wonCards[c.declarer]) + tricksWon(state.wonCards[c.dummy]);
  const { side, defenders } = bridgeContractScore(
    c,
    declarerTricks,
    state.declarerVulnerable ?? false,
  );
  const onDeclaring = seat === c.declarer || seat === c.dummy;
  return onDeclaring ? side - defenders : defenders - side;
}

/**
 * Bridge scoring stage. Reads the resolved contract + declarer vulnerability off
 * HandState, sums the declaring side's tricks, and dual-writes the board's
 * points to both partners of each side. Passed-out hands (no contract) zero out.
 */
export const bridgeScoring: ScoringStage = (acc, state) => {
  const contract = state.contract;
  if (!contract) {
    for (const i of SEATS) {
      acc.breakdown[i] = { ...acc.breakdown[i], passedOut: true };
    }
    return;
  }
  const { declarerSide, defenders, declarerTricks } = declaringSideInfo(contract, state.wonCards);
  const { side, defenders: penalty, breakdown } = bridgeContractScore(
    contract,
    declarerTricks,
    state.declarerVulnerable ?? false,
  );

  const contractLabel = `${contract.level}${strainLabel(contract.strain)}${doublingLabel(contract.doubling)}`;
  for (const seat of declarerSide) {
    bump(acc.scores, seat, side);
    bump(acc.raw, seat, side);
    acc.breakdown[seat] = {
      ...acc.breakdown[seat], ...breakdown,
      role: bridgeRole(contract, seat), contract: contractLabel,
    };
  }
  for (const seat of defenders) {
    bump(acc.scores, seat, penalty);
    bump(acc.raw, seat, penalty);
    acc.breakdown[seat] = {
      ...acc.breakdown[seat], ...breakdown,
      role: bridgeRole(contract, seat), contract: contractLabel,
    };
  }
};

const strainLabel = (s: Strain): string =>
  s === 'notrump' ? 'NT' : s === 'clubs' ? '♣' : s === 'diamonds' ? '♦' : s === 'hearts' ? '♥' : '♠';

const doublingLabel = (d: Doubling): string => (d === 'doubled' ? 'X' : d === 'redoubled' ? 'XX' : '');

const bridgeRole = (contract: Contract, seat: SeatIndex): string =>
  seat === contract.declarer ? 'declarer' : seat === contract.dummy ? 'dummy' : 'defender';

// ─── Bridge IMP (duplicate) scoring ─────────────────────────────────────────
//
// Single-table swing-IMPs. Authentic duplicate IMPs compare a board's raw score
// to another table's result; with one table there is no field, so we IMP the
// board's own raw partnership swing against zero and award the IMPs to the side
// that won the board, racing to an IMP target. This keeps the appeal of IMP play
// — the non-linear table compresses big numbers so a single doubled game can no
// longer run away with the match — without needing a double-dummy par
// calculation. (The repo ships an exact double-dummy trick solver in
// modules/doubleDummy.ts, used by the Bridge bot, but no par-enumeration layer
// over candidate strains/declarers on top of it.) It rides the existing per-hand scoring + sum-to-
// target aggregation unchanged: the stage simply writes IMP values instead of
// raw points. Those values are on the continuous BBO-style scale (`impScale`, to
// one decimal) rather than whole table IMPs — heads-up IMPs are whole numbers,
// but the tenths-of-an-IMP feel of cross-IMP/Butler play reads more naturally and
// the sum-to-target match math is unaffected. (Par-IMPs and matchpoints would
// need a solver / a field and a new match-aggregation seam; deferred.)

/** Lower point-difference bound for each IMP value 1..24 (WBF / Law 78 table). */
const IMP_LOWER_BOUNDS: readonly number[] = [
  20, 50, 90, 130, 170, 220, 270, 320, 370, 430, 500, 600, 750, 900, 1100,
  1300, 1500, 1750, 2000, 2250, 2500, 3000, 3500, 4000,
];

/** Convert an absolute point difference to IMPs (0..24) via the standard table. */
export function impsFromDiff(diff: number): number {
  const d = Math.abs(diff);
  let imps = 0;
  for (const bound of IMP_LOWER_BOUNDS) {
    if (d >= bound) imps++;
    else break;
  }
  return imps;
}

/**
 * The N-S net of a scored Bridge board in raw points (positive: N-S won it),
 * from per-seat raw scores as `bridgeScoring` writes them (the winning side's
 * seats each carry the board's points). Seats 0/2 are N-S, 1/3 E-W.
 */
export const bridgeNsNet = (rawBySeat: readonly number[]): number => (rawBySeat[0] ?? 0) - (rawBySeat[1] ?? 0);

/**
 * IMPs against a field, cross-IMPed: `here` (one side's net points) is IMPed
 * against every result in `field` on the whole-IMP table, and the IMPs are
 * averaged, to one decimal. Signed: positive when `here` beat the field on
 * average. This is how BBO scores "IMPs across the field" and how a
 * cross-IMP pairs event works; unlike Butler (IMPs against the field's
 * average score) one wild table moves it by at most 24 / N, so a single
 * bot that went for 1100 does not hand everyone else a swing.
 */
export function crossImps(here: number, field: readonly number[]): number {
  if (field.length === 0) return 0;
  let total = 0;
  for (const there of field) total += Math.sign(here - there) * impsFromDiff(here - there);
  const avg = Math.round((total / field.length) * 10) / 10;
  return avg === 0 ? 0 : avg;
}

/**
 * Bridge teams scoring (ROADMAP Bridge plan step 1): the board's result here
 * against the same deal at the other table (`state.reference`, the raw
 * per-seat scores the other table's bots produced). The difference in N-S
 * net points goes through the whole-IMP table, as at a real teams match,
 * and the IMPs go to the side that gained. A passed-out board is just a 0
 * here, compared like any other result.
 *
 * Without a reference (a driver that does not run the other table: the
 * in-app tournament, the text seat, an old save) the board falls back to
 * swing IMPs against zero (`bridgeImpScoring`) and says so in the breakdown
 * (`comparedWith: 'zero'`), so a missing other table is visible rather than
 * silently scored differently (the 2.x B6 lesson).
 *
 * With a field (`ref.field`, more than one other table: Duplicate Bridge (IMPs) plays
 * nine) the board is cross-IMPed against every table (`crossImps`), to one
 * decimal, and the side that beat the field on average gets the IMPs
 * (`comparedWith: 'field'`). One other table is a coin flip on how those bots
 * happened to bid; nine tables are the field's judgement of the deal.
 */
export const bridgeTeamsScoring: ScoringStage = (acc, state) => {
  const ref = state.reference;
  if (!ref) {
    bridgeImpScoring(acc, state);
    for (const seat of SEATS) acc.breakdown[seat] = { ...acc.breakdown[seat], comparedWith: 'zero' };
    return;
  }
  // This table's raw result, through the plain point stage on a scratch accumulator.
  const scratch: ScoringAccumulator = {
    scores: [0, 0, 0, 0],
    raw: [0, 0, 0, 0],
    floored: [false, false, false, false],
    breakdown: [{}, {}, {}, {}],
  };
  bridgeScoring(scratch, state);
  const here = bridgeNsNet(scratch.raw);
  if (ref.field !== undefined && ref.field.length > 1) {
    const there = ref.field.map((t) => bridgeNsNet(t.handScores));
    const imps = crossImps(here, there);
    for (const seat of SEATS) {
      const ns = seat === 0 || seat === 2;
      const earned = ns ? Math.max(0, imps) : Math.max(0, -imps);
      bump(acc.scores, seat, earned);
      bump(acc.raw, seat, earned);
      acc.breakdown[seat] = {
        ...acc.breakdown[seat],
        ...scratch.breakdown[seat],
        comparedWith: 'field',
        imps: earned,
        tableResult: ns ? here : -here,
        // Every table of the field from this seat's side, with its label.
        fieldResults: ref.field.map((t, k) => ({ label: t.label, result: ns ? there[k]! : -there[k]! })),
        otherTable: ref.label,
      };
    }
    return;
  }
  const there = bridgeNsNet(ref.handScores);
  const diff = here - there;
  const imps = impsFromDiff(diff);
  for (const seat of SEATS) {
    const ns = seat === 0 || seat === 2;
    const gained = ns ? diff > 0 : diff < 0;
    const earned = gained ? imps : 0;
    bump(acc.scores, seat, earned);
    bump(acc.raw, seat, earned);
    acc.breakdown[seat] = {
      ...acc.breakdown[seat],
      ...scratch.breakdown[seat],
      comparedWith: 'table',
      imps: earned,
      // Both tables' results from this seat's side, in raw points.
      tableResult: ns ? here : -here,
      otherTableResult: ns ? there : -there,
      otherTable: ref.label,
    };
  }
};

/**
 * Continuous ("BBO-style") IMP scale, to one decimal place. The standard table
 * (`impsFromDiff`) is a step function — every swing in a band scores the same
 * whole IMP. On BBO and in cross-IMP / Butler events, results read in tenths
 * because each board is averaged against a field of tables; a single bots table
 * has no field, so this instead interpolates the table linearly: each band's
 * lower bound anchors its whole-IMP value (20→1.0, 50→2.0, …, 4000→24.0) and a
 * swing partway up a band reads partway to the next IMP (420 → 9.8, not 9). It
 * agrees with `impsFromDiff` exactly at the band boundaries and is capped at 24.
 */
export function impScale(diff: number): number {
  const d = Math.abs(diff);
  if (d <= 0) return 0;
  // anchors[k] is the swing at which the value reaches exactly k IMPs.
  const anchors = [0, ...IMP_LOWER_BOUNDS];
  for (let k = 0; k < anchors.length - 1; k++) {
    const lo = anchors[k]!;
    const hi = anchors[k + 1]!;
    if (d < hi) return Math.round((k + (d - lo) / (hi - lo)) * 10) / 10;
  }
  return 24;
}

/** HCP for a single hand (A=4, K=3, Q=2, J=1). Local so scoring doesn't depend on the bots layer. */
const HCP_BY_RANK: Record<number, number> = { 14: 4, 13: 3, 12: 2, 11: 1 };
const handHcp = (cards: readonly Card[]): number =>
  cards.reduce((s, c) => s + (HCP_BY_RANK[c.rank] ?? 0), 0);

/**
 * Estimate the raw points a side could make ("par") from its combined HCP and
 * vulnerability. This is a transparent HCP ladder, NOT a double-dummy solver —
 * it exists only to give passed-out boards a consequence (a 4-pass auction
 * leaves no contract to score against zero). Only genuine game-or-better values
 * (≈25 combined HCP) return a non-zero par; a weaker passed-out board is a wash,
 * because passing it out was not clearly an error. The honest double-dummy par
 * remains future work: the DD trick solver exists (modules/doubleDummy.ts), but
 * the par-search over candidate contracts on top of it does not — see
 * GAME_IMPROVEMENTS.md.
 */
export function estimatePassoutPar(combinedHcp: number, vul: boolean): number {
  if (combinedHcp >= 37) return vul ? 2210 : 1510; // grand slam
  if (combinedHcp >= 33) return vul ? 1430 : 980;  // small slam
  if (combinedHcp >= 25) return vul ? 620 : 420;   // game
  return 0;
}

/**
 * Bridge IMP scoring stage. Computes the board's raw swing the way `bridgeScoring`
 * does, converts |swing| to IMPs on the continuous BBO-style scale (`impScale`,
 * to one decimal), and dual-writes the IMPs to the side that won the board (0 to
 * the other side). Passed-out hands are scored against an estimated par (see the
 * `!contract` branch) so leaving a game unbid still costs.
 */
export const bridgeImpScoring: ScoringStage = (acc, state) => {
  const contract = state.contract;
  if (!contract) {
    // Passed out. Rather than a free 0–0, compare the deal to an estimated par:
    // the side with the values that could have bid game/slam but didn't concedes
    // the board to its opponents (who, vs par, escaped conceding it). Below game
    // values it's a genuine wash (0 IMPs all round).
    const hcpBySide: readonly [number, number] = [
      handHcp(state.hands[0]) + handHcp(state.hands[2]),
      handHcp(state.hands[1]) + handHcp(state.hands[3]),
    ];
    const strongSide: 0 | 1 = hcpBySide[0] >= hcpBySide[1] ? 0 : 1;
    const vul = strongSide === 0
      ? state.vulnerability?.ns ?? false
      : state.vulnerability?.ew ?? false;
    const parValue = estimatePassoutPar(hcpBySide[strongSide], vul);
    const imps = impScale(parValue);
    // The side that did NOT hold the cards collects the passed-out par.
    const winners = new Set<SeatIndex>(CROSS_TABLE[strongSide === 0 ? 1 : 0]);
    for (const seat of SEATS) {
      const earned = imps > 0 && winners.has(seat) ? imps : 0;
      bump(acc.scores, seat, earned);
      bump(acc.raw, seat, earned);
      acc.breakdown[seat] = {
        ...acc.breakdown[seat],
        passedOut: true,
        imps: earned,
        parValue,
        parSide: parValue > 0 ? (strongSide === 0 ? 'NS' : 'EW') : null,
      };
    }
    return;
  }
  const { declarerSide, defenders, declarerTricks } = declaringSideInfo(contract, state.wonCards);
  const { side, defenders: penalty, breakdown } = bridgeContractScore(
    contract,
    declarerTricks,
    state.declarerVulnerable ?? false,
  );
  const swing = side - penalty; // >0 declaring side won the board, <0 defenders won
  const imps = impScale(swing);
  const winners = swing >= 0 ? declarerSide : defenders;
  const contractLabel = `${contract.level}${strainLabel(contract.strain)}${doublingLabel(contract.doubling)}`;
  const winnerSet = new Set<SeatIndex>(winners);
  for (const seat of SEATS) {
    const earned = winnerSet.has(seat) ? imps : 0;
    bump(acc.scores, seat, earned);
    bump(acc.raw, seat, earned);
    acc.breakdown[seat] = {
      ...acc.breakdown[seat],
      ...breakdown,
      role: bridgeRole(contract, seat),
      contract: contractLabel,
      rawSwing: Math.abs(swing),
      imps: earned,
    };
  }
};

/** House rule id (Hearts): the jack of diamonds takes 10 points off its taker's score (Omnibus Hearts). */
export const HEARTS_JACK_OF_DIAMONDS = 'jackOfDiamonds';
/** What the jack of diamonds is worth to whoever takes it, under that rule. */
export const HEARTS_JACK_BONUS = -10;
/** Every heart and the Q♠. */
export const HEARTS_MOON = 26;

/**
 * Hearts: 1 point per heart, 13 for Q♠. Shooting the moon (all 26): the
 * shooter scores 0 and everyone else 26; the shooter's other choice, 26 off
 * their own score, is made in `heartsMoonChoice`, where the match's scores are
 * known. With the jack-of-diamonds house rule on the hand, the J♦ is worth
 * −10 to its taker, moon or no moon.
 */
export const heartsPoints: ScoringStage = (acc, state) => {
  const pts = state.wonCards.map((wc) => {
    let s = 0;
    for (const c of wc) {
      if (c.suit === 'hearts') s += 1;
      else if (c.suit === 'spades' && c.rank === 12) s += 13;
    }
    return s;
  });
  const jackRule = state.houseRules?.[HEARTS_JACK_OF_DIAMONDS] === true;
  const jackOf = (i: number): boolean =>
    jackRule && (state.wonCards[i]?.some((c) => c.suit === 'diamonds' && c.rank === 11) ?? false);

  const shooter = pts.findIndex((p) => p === HEARTS_MOON);
  pts.forEach((p, i) => {
    // The empty chair of a three-player table is not one of "everyone else" after a moon.
    if (sitsOut(state, i)) return;
    const jack = jackOf(i);
    const base = shooter >= 0 ? (i === shooter ? 0 : HEARTS_MOON) : p;
    const points = base + (jack ? HEARTS_JACK_BONUS : 0);
    bump(acc.scores, i, points);
    bump(acc.raw, i, p);
    acc.breakdown[i] = {
      ...acc.breakdown[i],
      hearts: state.wonCards[i]?.filter((c) => c.suit === 'hearts').length ?? 0,
      queen: state.wonCards[i]?.some((c) => c.suit === 'spades' && c.rank === 12) ?? false,
      // After a moon this is the ADJUSTED hand score, not the raw capture: the
      // summary reads `points` for its number and colour, and the shooter
      // takes 0 while the table takes 26. Raw capture stays in acc.raw.
      points,
      ...(jackRule ? { jack } : {}),
      ...(shooter >= 0 ? { shotTheMoon: i === shooter } : {}),
    };
  });
  if (shooter >= 0) acc.shotTheMoon = shooter as SeatIndex;
};

/**
 * Hearts' moon, as a `GameDef.finalizeMatch` hook: the shooter's choice.
 *
 * The standard rule lets a player who takes all 26 either add 26 to everyone
 * else or take 26 off their own score. Adding is right every time but one:
 * when it would end the match (someone reaches the target) with the shooter
 * not the winner. Then taking 26 off keeps the match alive, or wins it. The
 * choice is made for the shooter on exactly that test, so nobody throws a won
 * moon away by mis-tapping; `aux.moonOffOwn` records the hand it happened in
 * for the summary.
 */
export function heartsMoonChoice(ctx: FinalizeMatchContext): FinalizeMatchResult {
  const aux = ctx.aux ?? {};
  const result = ctx.hand.phase.kind === 'scoring' ? ctx.hand.phase.result : null;
  const shooter = result?.shotTheMoon;
  if (shooter === undefined) return { aux };
  // Only the chairs somebody plays from: the empty one of a three-player table sits on 0.
  const plays = (i: number): boolean => !sitsOut(ctx.hand, i);
  const lowest = (scores: readonly number[]) => Math.min(...scores.filter((_, i) => plays(i)));
  const ends = (scores: readonly number[]) => scores.some((s) => s >= ctx.targetScore);
  const adding = ctx.cumulative;
  // Not the end of the match, or the shooter wins it anyway: add 26 to the others.
  if (!ends(adding) || adding[shooter] === lowest(adding)) return { aux };
  // Otherwise 26 off the shooter's own score: undo the others' 26, charge the shooter −26.
  const scoreDelta = ctx.cumulative.map((_, i) => (plays(i) ? -HEARTS_MOON : 0)) as unknown as SeatTuple<number>;
  return { aux: { ...aux, moonOffOwn: { hand: ctx.hand.handNumber, seat: shooter } }, scoreDelta };
}

/** Sloppy Seconds house rule: a hand that scores nothing stays at nothing (the floor lifts only 1 to 4). */
export const SS_BLANK_SCORES_NOTHING = 'blankScoresNothing';

/**
 * SS: a hand score under `floor` is raised to `floor`, a blank hand included
 * (the published rule: "anyone who scores less than five points scores
 * five"). With the `blankStaysRule` house rule on the hand, a hand that
 * scored nothing stays at nothing.
 */
export const minimumFloor = (floor: number, blankStaysRule?: string): ScoringStage =>
  (acc, state) => {
    const blankStays = blankStaysRule !== undefined && state.houseRules?.[blankStaysRule] === true;
    acc.scores = acc.scores.map((s, i) => {
      if (s < floor && (s > 0 || !blankStays) && (state.seatsInPlay?.[i] ?? true)) {
        acc.floored[i] = true;
        return floor;
      }
      return s;
    });
  };

// ─── Pipeline factory ───────────────────────────────────────────────────────

/** Tuplify a length-4 array. Internal — composeScoring is the only caller. */
const toSeatTuple = <T>(arr: readonly T[], chairs: number): SeatTuple<T> => {
  if (arr.length !== chairs) throw new Error(`toSeatTuple: array length ${arr.length} (need ${chairs})`);
  return [...arr] as unknown as SeatTuple<T>;
};

export function composeScoring(stages: readonly ScoringStage[]): ScoringPipeline {
  return (state: HandState): HandScoreResult => {
    const acc: ScoringAccumulator = {
      scores: state.hands.map(() => 0),
      raw: state.hands.map(() => 0),
      floored: state.hands.map(() => false),
      breakdown: state.hands.map(() => ({})),
    };
    for (const stage of stages) stage(acc, state);
    return {
      handScores: toSeatTuple(acc.scores, state.hands.length),
      raw: toSeatTuple(acc.raw, state.hands.length),
      floored: toSeatTuple(acc.floored, state.hands.length),
      breakdown: toSeatTuple(acc.breakdown, state.hands.length),
      ...(acc.shotTheMoon !== undefined ? { shotTheMoon: acc.shotTheMoon } : {}),
    };
  };
}
