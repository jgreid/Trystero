// The Playtest Lab: game-health numbers for a GameDef, measured by bots.
//
// The bench answers "do the bots still play the way they did?" The lab asks
// the designer's questions instead: does skill show, how much does the deal
// decide, does a seat have an edge, how many decisions are dead or actually
// matter, do matches swing or run away. Every number comes with its sample
// size and a standard error where one applies, so a difference between two
// reports can be judged, not just read.
//
// It takes a GameDef, not a game id, so a rule variant is just a different
// def: build the variant, run `runLab` on both, compare. Pure and seeded like
// the runner: a report is a function of (def, bots, options).

import { applyMove, dealHand, finalizeHand, makeMatch } from '../core/engine.js';
import type { Card, GameDef, HandState, MatchState, Move, PRNG, SeatIndex } from '../core/types.js';
import { chairCount, fillSeats, playingSeats } from '../core/types.js';
import { mulberry32 } from '../modules/prng.js';
import type { BotContext, BotStrategy } from '../bots/types.js';
import { botMove, playOut, standardRngPool, withOtherTable } from './runner.js';
import { chooseMoveForPhase } from '../core/botMove.js';

/** Every chair at the game's table (four, or five or six at a wider one). */
const chairsOf = (def: GameDef): readonly SeatIndex[] => fillSeats(chairCount(def), (s) => s);

// ─── Small statistics ───────────────────────────────────────────────────────

/** A mean with its standard error and sample size. */
export interface Estimate {
  readonly mean: number;
  readonly se: number;
  readonly n: number;
}

export function estimate(samples: readonly number[]): Estimate {
  const n = samples.length;
  if (n === 0) return { mean: 0, se: 0, n: 0 };
  const mean = samples.reduce((a, b) => a + b, 0) / n;
  if (n === 1) return { mean, se: 0, n };
  const variance = samples.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1);
  return { mean, se: Math.sqrt(variance / n), n };
}

// ─── Hand winners ───────────────────────────────────────────────────────────

/**
 * Per-seat credit for one scored hand: 1/k to each of the k seats at the best
 * hand score (partners share a score, so a partnership win credits both
 * seats ½). High-score games other than those with negative scores
 * (`negativeScoreShift`) award nobody for an all-zero-or-worse hand — the
 * bench's convention (an Oh Hell hand where everyone missed has no winner).
 */
export function handCredit(def: GameDef, state: HandState): readonly [number, number, number, number] {
  if (state.phase.kind !== 'scoring') throw new Error('handCredit: hand is not scored');
  const scores = state.phase.result.handScores;
  // Only the seats that play: a three-player game's empty chair scores 0 and wins nothing.
  const seated = playingSeats(def).map((s) => scores[s]);
  const best = def.lowScoreWins ? Math.min(...seated) : Math.max(...seated);
  const allowNeg = (def.botHints.negativeScoreShift ?? 0) !== 0;
  if (!def.lowScoreWins && !allowNeg && best <= 0) return chairsOf(def).map(() => 0) as unknown as readonly [number, number, number, number];
  const winners = playingSeats(def).filter((s) => scores[s] === best);
  return chairsOf(def).map((s) => (winners.includes(s) ? 1 / winners.length : 0)) as unknown as readonly [
    number,
    number,
    number,
    number,
  ];
}

/**
 * Seat position relative to the dealer: 0 = dealer's left (usually leads
 * first), `players − 1` = the dealer. A three-player table counts round seats
 * 0–2 only.
 */
export const positionFromDealer = (seat: SeatIndex, dealer: SeatIndex, players = 4): number =>
  (seat - dealer - 1 + 2 * players) % players;

// ─── A noisy Tactician, for luck measurements ───────────────────────────────

/**
 * Wrap a bot so that with probability `epsilon` it plays a uniformly random
 * legal card instead (bids, passes and calls are left to the bot). Two
 * replays of one deal with different noise streams then differ only by
 * small, plausible mistakes — which is what "would the deal have gone the
 * same way?" needs.
 */
export function noisy(bot: BotStrategy, epsilon: number): BotStrategy {
  const chooseCard = (ctx: BotContext) => {
    if (ctx.rng.next() < epsilon) {
      const legal = ctx.def.legalMoves(ctx.state, ctx.seat);
      if (legal.length > 0) return legal[ctx.rng.nextInt(legal.length)]!;
    }
    return bot.chooseCard(ctx);
  };
  return { ...bot, id: `${bot.id}~${epsilon}`, name: `${bot.name} (ε=${epsilon})`, chooseCard };
}

// ─── The report ─────────────────────────────────────────────────────────────

export interface LabOptions {
  /** Matches for the match-dynamics, seat and decision metrics (default 60). */
  readonly matches?: number;
  /** Hands per bot for the skill gradient (default 240). */
  readonly skillHands?: number;
  /** Deals for the luck measurement (default 120). */
  readonly luckDeals?: number;
  /** Noisy replays per deal for the luck measurement (default 4). */
  readonly luckReplays?: number;
  /** Fraction of non-forced card plays re-played with an alternative card (default 0.25). */
  readonly consequenceSample?: number;
  /** Base seed (default 1). */
  readonly seed?: number;
  /** Hand cap per match (default 60). */
  readonly handCap?: number;
}

export interface LabBots {
  /** The field everyone plays against, and the table for the non-skill metrics. */
  readonly field: BotStrategy;
  /** The ladder for the skill gradient, weakest first; each plays seat-rotated against three `field` bots. */
  readonly ladder: readonly BotStrategy[];
}

export interface LabReport {
  readonly schema: 'trystero-lab/1';
  readonly game: string;
  readonly name: string;
  readonly field: string;
  readonly options: Required<LabOptions>;
  /** A field-strength hero's expected share: 0.25, or 0.5 for a partnership pair. */
  readonly fairShare: number;
  /** Hero hand-win share against three field bots, per ladder bot. Fair share 0.25 (0.5 for a partnership pair). */
  readonly skill: readonly { readonly bot: string; readonly share: Estimate }[];
  /** Skill spread: best ladder share minus worst. Near 0 = skill barely shows at the hand level. */
  readonly skillSpread: number;
  /** Probability that every noisy replay of a deal is won by the same seat; and the chance level for comparison. */
  readonly luck: { readonly sameWinner: Estimate; readonly chance: number };
  /** Hand-win share by position from the dealer (0 = dealer's left … 3 = dealer), four field bots. */
  readonly seat: { readonly byPosition: readonly Estimate[]; readonly maxEdge: number };
  /** Card plays with exactly one legal card; and the mean number of legal cards per play. */
  readonly decisions: {
    readonly forced: Estimate;
    readonly meanOptions: number;
    /** Of the sampled non-forced plays: an alternative card changed the player's own hand score. */
    readonly consequential: Estimate;
  };
  /** Match shape with four field bots. */
  readonly matchShape: {
    readonly hands: Estimate;
    readonly decidedShare: number;
    /** Times the (unique) leader changed between hands, per match. */
    readonly leadChanges: Estimate;
    /** The winner was in last place at the halfway hand. */
    readonly comebacks: Estimate;
    /** The winner led after every hand from the first on. */
    readonly wireToWire: Estimate;
    /** Final margin between the winner and the runner-up, as a share of the target. */
    readonly margin: Estimate;
  };
  readonly wallMs: number;
}

/** Run the lab for one game. */
export function runLab(def: GameDef, bots: LabBots, options: LabOptions = {}): LabReport {
  const t0 = Date.now();
  const opts: Required<LabOptions> = {
    matches: options.matches ?? 60,
    skillHands: options.skillHands ?? 240,
    luckDeals: options.luckDeals ?? 120,
    luckReplays: options.luckReplays ?? 4,
    consequenceSample: options.consequenceSample ?? 0.25,
    seed: options.seed ?? 1,
    handCap: options.handCap ?? 60,
  };
  const field = bots.field;
  const four = chairsOf(def).map(() => field);

  const skill = bots.ladder.map((hero) => ({ bot: hero.name, share: skillShare(def, hero, field, opts) }));
  const shares = skill.map((s) => s.share.mean);
  const skillSpread = shares.length ? Math.max(...shares) - Math.min(...shares) : 0;

  const luck = luckOf(def, field, opts);
  const { seat, decisions, matchShape } = tableMetrics(def, four, opts);

  return {
    schema: 'trystero-lab/1',
    game: def.id,
    name: def.name,
    field: field.name,
    options: opts,
    fairShare: def.partnerships ? 0.5 : 1 / playingSeats(def).length,
    skill,
    skillSpread,
    luck,
    seat,
    decisions,
    matchShape,
    wallMs: Date.now() - t0,
  };
}

/**
 * The hero's per-hand win share against three field bots, played inside real
 * matches so the dealer rotates; the hero changes seat every match (and with
 * it the partner seat in partnership games), so no seat edge leaks in.
 */
function skillShare(def: GameDef, hero: BotStrategy, field: BotStrategy, opts: Required<LabOptions>): Estimate {
  const samples: number[] = [];
  let m = 0;
  while (samples.length < opts.skillHands) {
    const seats = playingSeats(def);
    const heroSeat = seats[m % seats.length]!;
    const partner = def.partnerships ? ((heroSeat + 2) % 4) as SeatIndex : null;
    const lineup = chairsOf(def).map((s) => (s === heroSeat || s === partner ? hero : field));
    let match = makeMatch(def);
    for (let h = 0; h < opts.handCap && match.winners === null && samples.length < opts.skillHands; h++) {
      const dealSeed = opts.seed * 7919 + m * 1009 + h * 7;
      const state = playOut(def, lineup, dealHand(def, match, mulberry32(dealSeed)), standardRngPool(dealSeed));
      const credit = handCredit(def, state);
      samples.push(partner === null ? credit[heroSeat] : credit[heroSeat] + credit[partner]);
      match = finalizeHand(def, state, match);
    }
    m++;
  }
  return estimate(samples);
}

/**
 * Deal the same hand `luckReplays` times to four noisy field bots (ε = 0.15,
 * a different noise stream each time) and record whether the same seat won
 * every replay. `chance` is what the same statistic would be if winners were
 * drawn independently from the observed per-seat win rates.
 */
function luckOf(def: GameDef, field: BotStrategy, opts: Required<LabOptions>): LabReport['luck'] {
  const bot = noisy(field, 0.15);
  const lineup = chairsOf(def).map(() => bot);
  const same: number[] = [];
  const winCounts = chairsOf(def).map(() => 0);
  let total = 0;
  for (let d = 0; d < opts.luckDeals; d++) {
    const dealSeed = opts.seed * 104729 + d * 1013;
    // Spread deals across the hand-number cycle (pass directions, hand sizes, vulnerability).
    const seats = playingSeats(def);
    const prior: MatchState = { ...makeMatch(def), handNumber: d % 4, dealer: seats[d % seats.length]! };
    const deal = dealHand(def, prior, mulberry32(dealSeed));
    const winners: number[] = [];
    for (let r = 0; r < opts.luckReplays; r++) {
      const state = playOut(def, lineup, deal, standardRngPool(dealSeed + 1 + r * 977));
      const credit = handCredit(def, state);
      const best = Math.max(...credit);
      if (best === 0) {
        winners.push(-1);
        continue;
      }
      // A tie or a partnership: name the lowest-numbered winning seat; partners
      // count as one "winner" because they always share.
      const w = credit.findIndex((c) => c === best);
      winners.push(w);
      winCounts[w]! += 1;
      total++;
    }
    same.push(winners.every((w) => w === winners[0] && w !== -1) ? 1 : 0);
  }
  const p = winCounts.map((c) => (total ? c / total : 0));
  const chance = p.reduce((a, pi) => a + pi ** opts.luckReplays, 0);
  return { sameWinner: estimate(same), chance };
}

/** Seat edge, decision texture and match shape, from `matches` matches of four field bots. */
function tableMetrics(
  def: GameDef,
  four: readonly BotStrategy[],
  opts: Required<LabOptions>,
): Pick<LabReport, 'seat' | 'decisions' | 'matchShape'> {
  const players = playingSeats(def).length;
  const byPosition: number[][] = playingSeats(def).map(() => []);
  const forced: number[] = [];
  let optionTotal = 0;
  const consequential: number[] = [];
  const hands: number[] = [];
  const leadChanges: number[] = [];
  const comebacks: number[] = [];
  const wireToWire: number[] = [];
  const margins: number[] = [];
  let decided = 0;
  const sampler = mulberry32(opts.seed * 31337);

  for (let m = 0; m < opts.matches; m++) {
    let match = makeMatch(def);
    const leaders: (number | null)[] = [];
    const lastPlace: (readonly number[])[] = [];
    for (let h = 0; h < opts.handCap && match.winners === null; h++) {
      const dealSeed = opts.seed * 15485863 + m * 1009 + h * 7;
      const rng = standardRngPool(dealSeed);
      let state = withOtherTable(def, four, dealHand(def, match, mulberry32(dealSeed)));
      let guard = 1500;
      while (state.phase.kind !== 'scoring' && guard-- > 0) {
        if (state.phase.kind === 'playing') {
          const seat = state.phase.currentPlayer;
          const legal = def.legalMoves(state, seat);
          forced.push(legal.length === 1 ? 1 : 0);
          optionTotal += legal.length;
          if (legal.length > 1 && sampler.next() < opts.consequenceSample) {
            consequential.push(consequenceOf(def, four, state, seat, legal, sampler, dealSeed + h * 131 + forced.length));
          }
        }
        state = applyMove(def, state, botMove(def, four, state, rng));
      }
      const credit = handCredit(def, state);
      for (const s of playingSeats(def)) byPosition[positionFromDealer(s, state.dealer, players)]!.push(credit[s]);
      match = finalizeHand(def, state, match);
      leaders.push(uniqueLeader(def, match.cumulativeScores));
      lastPlace.push(trailers(def, match.cumulativeScores));
    }
    hands.push(leaders.length);
    let changes = 0;
    for (let i = 1; i < leaders.length; i++) if (leaders[i] !== leaders[i - 1]) changes++;
    leadChanges.push(changes);
    if (match.winners !== null && match.winners.length > 0) {
      decided++;
      const w = match.winners[0]!;
      const half = Math.floor((leaders.length - 1) / 2);
      comebacks.push(lastPlace[half]!.includes(w) ? 1 : 0);
      wireToWire.push(leaders.every((l) => l === w) ? 1 : 0);
      const sorted = playingSeats(def)
        .map((s) => match.cumulativeScores[s])
        .sort((a, b) => (def.lowScoreWins ? a - b : b - a));
      // Partners share a score: the runner-up is the best score that is not the winner's.
      const runnerUp = sorted.find((s) => s !== match.cumulativeScores[w]) ?? sorted[1]!;
      margins.push(Math.abs(match.cumulativeScores[w] - runnerUp) / Math.max(1, match.targetScore));
    }
  }

  const positions = byPosition.map((xs) => estimate(xs));
  const fair = positions.reduce((a, e) => a + e.mean, 0) / players;
  return {
    seat: { byPosition: positions, maxEdge: Math.max(...positions.map((e) => Math.abs(e.mean - fair))) },
    decisions: {
      forced: estimate(forced),
      meanOptions: forced.length ? optionTotal / forced.length : 0,
      consequential: estimate(consequential),
    },
    matchShape: {
      hands: estimate(hands),
      decidedShare: opts.matches ? decided / opts.matches : 0,
      leadChanges: estimate(leadChanges),
      comebacks: estimate(comebacks),
      wireToWire: estimate(wireToWire),
      margin: estimate(margins),
    },
  };
}

/**
 * Would a different card have mattered? Play the hand out from `state` twice
 * with the same bots and RNG seeds — once after the bot's own choice, once
 * after a random other legal card — and report whether `seat`'s hand score
 * differs. Neither playout touches the caller's RNG streams.
 */
function consequenceOf(
  def: GameDef,
  bots: readonly BotStrategy[],
  state: HandState,
  seat: SeatIndex,
  legal: readonly Card[],
  sampler: PRNG,
  forkSeed: number,
): number {
  const chosen = chooseMoveForPhase(bots[seat]!, { state, def, seat, rng: mulberry32(forkSeed) });
  if (chosen === null || chosen.kind !== 'play') return 0;
  const others = legal.filter((c) => c.id !== chosen.card.id);
  if (others.length === 0) return 0;
  const alt: Move = { kind: 'play', seat, card: others[sampler.nextInt(others.length)]! };
  const a = playOut(def, bots, applyMove(def, state, chosen), standardRngPool(forkSeed));
  const b = playOut(def, bots, applyMove(def, state, alt), standardRngPool(forkSeed));
  const score = (s: HandState) => (s.phase.kind === 'scoring' ? s.phase.result.handScores[seat] : 0);
  return score(a) === score(b) ? 0 : 1;
}

function uniqueLeader(def: GameDef, scores: readonly number[]): number | null {
  const seats = playingSeats(def);
  const seated = seats.map((s) => scores[s]!);
  const best = def.lowScoreWins ? Math.min(...seated) : Math.max(...seated);
  const at = seats.filter((s) => scores[s] === best);
  // Partners share a score; call the partnership by its lower seat.
  if (def.partnerships && at.length === 2) return at[0]!;
  return at.length === 1 ? at[0]! : null;
}

function trailers(def: GameDef, scores: readonly number[]): readonly number[] {
  const seats = playingSeats(def);
  const seated = seats.map((s) => scores[s]!);
  const worst = def.lowScoreWins ? Math.max(...seated) : Math.min(...seated);
  return seats.filter((s) => scores[s] === worst);
}

// ─── Comparison ─────────────────────────────────────────────────────────────

export interface LabDelta {
  readonly metric: string;
  readonly baseline: number;
  readonly current: number;
  /** |current − baseline| in units of the combined standard error (∞ when both SEs are 0 and they differ). */
  readonly z: number;
}

/**
 * The metrics that moved between two reports of the same game, by more than
 * `zLimit` combined standard errors. Used by `npm run lab -- --check` against
 * the committed baselines, and to compare a rule variant with its base game.
 */
export function compareReports(baseline: LabReport, current: LabReport, zLimit = 3): LabDelta[] {
  const pairs: [string, Estimate, Estimate][] = [];
  baseline.skill.forEach((b, i) => {
    const c = current.skill[i];
    if (c && c.bot === b.bot) pairs.push([`skill: ${b.bot}`, b.share, c.share]);
  });
  pairs.push(['luck: same winner', baseline.luck.sameWinner, current.luck.sameWinner]);
  baseline.seat.byPosition.forEach((b, i) => pairs.push([`seat: position ${i}`, b, current.seat.byPosition[i]!]));
  pairs.push(['decisions: forced', baseline.decisions.forced, current.decisions.forced]);
  pairs.push(['decisions: consequential', baseline.decisions.consequential, current.decisions.consequential]);
  pairs.push(['match: hands', baseline.matchShape.hands, current.matchShape.hands]);
  pairs.push(['match: lead changes', baseline.matchShape.leadChanges, current.matchShape.leadChanges]);
  pairs.push(['match: comebacks', baseline.matchShape.comebacks, current.matchShape.comebacks]);
  pairs.push(['match: margin', baseline.matchShape.margin, current.matchShape.margin]);
  const out: LabDelta[] = [];
  for (const [metric, b, c] of pairs) {
    const se = Math.sqrt(b.se ** 2 + c.se ** 2);
    const diff = Math.abs(c.mean - b.mean);
    const z = se > 0 ? diff / se : diff > 1e-9 ? Infinity : 0;
    if (z > zLimit) out.push({ metric, baseline: b.mean, current: c.mean, z });
  }
  return out;
}

// ─── Rendering ──────────────────────────────────────────────────────────────

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const pm = (e: Estimate, f: (x: number) => string = pct) => `${f(e.mean)} ± ${f(1.96 * e.se)}`;
const num = (x: number) => x.toFixed(2);

/** A Markdown summary of one report. */
export function renderReport(r: LabReport): string {
  const lines: string[] = [];
  lines.push(`### ${r.name}`, '');
  const players = r.seat.byPosition.length;
  lines.push(`Field: ${['three', 'four', 'five', 'six'][players - 3] ?? players} ${r.field}s. ${r.options.matches} matches, ${r.options.skillHands} hands per ladder bot, ${r.options.luckDeals} deals × ${r.options.luckReplays} replays. ±: 95% interval.`, '');
  lines.push('| Measure | Value | Reading |', '| --- | --- | --- |');
  const rivals = players - 1;
  for (const s of r.skill) lines.push(`| Skill: ${s.bot} vs ${rivals} ${r.field}s | ${pm(s.share)} | hand-win share; fair share ${pct(r.fairShare)}${r.fairShare === 0.5 ? ' (a pair)' : ''} |`);
  lines.push(`| Skill spread | ${pct(r.skillSpread)} | best ladder bot minus worst; small = the deal outweighs play |`);
  lines.push(`| Luck: same winner on every replay | ${pm(r.luck.sameWinner)} | chance level ${pct(r.luck.chance)}; high = the deal decides the hand |`);
  lines.push(`| Seat: by position from dealer | ${r.seat.byPosition.map((e) => pct(e.mean)).join(' / ')} | dealer's left … dealer; biggest edge ${pct(r.seat.maxEdge)} |`);
  lines.push(`| Forced plays | ${pm(r.decisions.forced)} | one legal card; mean options ${num(r.decisions.meanOptions)} |`);
  lines.push(`| Consequential plays | ${pm(r.decisions.consequential)} | another card would have changed the player's hand score |`);
  lines.push(`| Hands per match | ${pm(r.matchShape.hands, num)} | ${pct(r.matchShape.decidedShare)} of matches reached the target |`);
  lines.push(`| Lead changes per match | ${pm(r.matchShape.leadChanges, num)} | |`);
  lines.push(`| Comebacks | ${pm(r.matchShape.comebacks)} | winner was last at the halfway hand |`);
  lines.push(`| Wire to wire | ${pm(r.matchShape.wireToWire)} | winner led after every hand |`);
  lines.push(`| Winning margin | ${pm(r.matchShape.margin)} | over the runner-up, as a share of the target |`);
  lines.push('', `_${(r.wallMs / 1000).toFixed(1)} s_`, '');
  return lines.join('\n');
}
