// The rule experiment: does changing this rule change the game, or only the
// numbers a table of bots tuned for the old rule happens to produce?
//
// The Playtest Lab (lab.ts) says whether one game is healthy and the Bot Arena
// (arena.ts) whether one bot beats another. Neither compares two RULES. Before
// this module every rule question was a bench file of its own with its own
// loop, its own counters and, sometimes, its own copy of the rules. Here a
// rule test is a small spec (a hunch, the variants, the tables that play them,
// the things to count) and everything else is shared:
//
// - Same deals. Every variant is dealt from the same seeds and played with
//   the same random streams, and each count is compared deal by deal. The
//   luck of the cards, most of the variance in a trick-taking hand, cancels,
//   so a real difference shows in hundreds of deals. (A variant that changes
//   what is dealt is still compared deal by deal; the pairing just buys less.)
// - Counts that belong to the game. A probe reads a finished hand and returns
//   a number, or a numerator and a denominator ("calls that were right" over
//   "calls made"); a rate is the ratio of the sums, with the interval of a
//   ratio, not the mean of per-hand rates.
// - Said twice. Every run is made on several seeds (two by default). A
//   difference is reported only when the pooled interval clears zero AND
//   every seed points the same way; one that a second seed does not repeat is
//   marked so (lab/bot-experiments.md, 2026-12-24: +1.15 a hand on one
//   1,000-hand run, +0.09 on the next).
// - Settled bots. The bots were tuned for the shipped rules, so a count
//   under a new rule may only show them playing yesterday's game. A spec may
//   name the habits a seat could change (`settle.styles`). Under each variant
//   one seat tries each habit against a table of the current one, same deals
//   and chair with and without the change (the Arena's pairing); while some
//   habit gains, the table adopts it and the trial repeats. The counts are
//   then taken at the settled table too, and a difference that holds with the
//   bots as shipped but not with the bots settled (or the reverse) is marked
//   as depending on the bots. It only looks among the habits offered: a rule
//   that rewards a play no bot here knows is still misjudged, and the report
//   names the players behind every row so that stays visible.
//
// - Did the bots notice? Each hand's bids, trump and cards are fingerprinted,
//   and the report says on what share of deals a table played a variant card
//   for card as it played the shipped rules. A rule that changes what things
//   are worth while the bots play 100 % of deals unchanged has measured the
//   rule's arithmetic, not its play: the bots have no way to respond to it,
//   and the verdict says so instead of pretending. The bids are fingerprinted
//   apart from the cards: a rule can change the card play on every deal and
//   leave every bid where it was (Spades without the sandbag penalty did),
//   and a rule a spec marks as meant to move the bidding (`movesBids`) is
//   then "cannot judge yet", not a finding.
// - A verdict. A spec says beforehand what the hunch hopes to see (`hopes`:
//   this count up, that one unchanged). Each variant then ends in one of
//   three: the bots support it, the bots contradict it, or the bots cannot
//   say (they did not react, or the finding moved when they settled, or the
//   run was too small, or one hope was met and another missed), which is the
//   cue to put it in front of people.
//
// Pure and seeded: a report is a function of the spec and the options, in any
// number of processes (work is cut into jobs whose results do not depend on
// how it was cut; bin/experiment.ts runs them on every core).

import { dealHand, makeMatch, matchHands } from '../core/engine.js';
import type { GameDef, HandState, MatchState, SeatIndex } from '../core/types.js';
import { chairCount, fillSeats, playingSeats } from '../core/types.js';
import { mulberry32 } from '../modules/prng.js';
import { prepareBots, type BotStrategy } from '../bots/types.js';
import { relativeScore } from './arena.js';
import { handCredit } from './lab.js';
import { playOut, standardRngPool } from './runner.js';

// ─── The spec ───────────────────────────────────────────────────────────────

/** The bot for a chair under a variant's rules (a maker, so a bot can be built for the def it will play). */
export type BotMaker = (def: GameDef) => BotStrategy;

/** One set of rules to play. The first variant of a spec is the baseline: the game as it ships. */
export interface Variant {
  readonly id: string;
  /** A few words for the table's row ("Two calls a seat"). */
  readonly label: string;
  /** The game under this rule. Absent: the base game unchanged. */
  readonly apply?: (base: GameDef) => GameDef;
  /**
   * The rule is meant to change what gets bid (a penalty for bidding low, a
   * bonus for a bold bid). If the bots then bid as they did before, the rule
   * has not been tested, however differently the cards fell, and the verdict
   * is "cannot judge yet".
   */
  readonly movesBids?: boolean;
}

/** Who sits at the table that plays the deals. */
export interface Table {
  readonly id: string;
  /** Names the players, since every number is theirs ("Four Experts"). */
  readonly label: string;
  /** Every chair, or every chair but the hero's. */
  readonly field: BotMaker;
  /**
   * One seat (a pair, in a partnership game) played by another bot, moving
   * round the table deal by deal. A table with a hero also reports
   * `heroScore` and `heroWin`, and hands the hero's seats to the probes.
   */
  readonly hero?: BotMaker;
}

/** A probe's answer for one hand: a number, a numerator over a denominator, or nothing to count. */
export type ProbeValue = number | { readonly num: number; readonly den: number } | undefined;

/** Something to count in a finished hand. */
export interface Probe {
  readonly id: string;
  /** The column heading ("Calls a hand", "Calls right"). */
  readonly label: string;
  /** Print as a percentage. */
  readonly percent?: boolean;
  /** `hero`: the hero's seats at a table that has one. */
  readonly measure: (def: GameDef, state: HandState, hero: readonly SeatIndex[] | undefined) => ProbeValue;
}

/** A habit a seat could play with: the same skill, another disposition. */
export interface Style {
  readonly id: string;
  readonly label: string;
  readonly bot: BotMaker;
}

export interface SettleSpec {
  /** The habits on offer. The first is the one the bots ship with. */
  readonly styles: readonly Style[];
  /**
   * The habits to start the search from (default: the first only). With three
   * or more seats the resting point need not be unique, so a spec that can
   * afford it starts from two and the report says whether they met.
   */
  readonly starts?: readonly string[];
  /** How many times the table may change habit before the search stops (default 3). */
  readonly rounds?: number;
  /** A habit must gain this much (`relativeScore` units, a seat a hand) for the table to adopt it (default 0: any gain the interval supports). */
  readonly minGain?: number;
}

/** What the hunch hopes a variant does to a count, said before the run. */
export interface Hope {
  readonly probe: string;
  /** The table to read it at. Absent: the settled table when habits were settled, else the spec's first table. */
  readonly table?: string;
  readonly want: 'up' | 'down' | 'unchanged';
}

export interface ExperimentSpec {
  readonly id: string;
  readonly game: GameDef;
  /** The hunch being tested, in a sentence: it goes in the log with the answer. */
  readonly hunch: string;
  readonly variants: readonly Variant[];
  readonly tables: readonly Table[];
  readonly probes: readonly Probe[];
  readonly settle?: SettleSpec;
  readonly hopes?: readonly Hope[];
}

export interface ExperimentOptions {
  /** Deals a seed (default 200). */
  readonly deals?: number;
  /** Independent seeds; a difference must show on each (default 2). */
  readonly seeds?: number;
  /** Base seed (default 1). */
  readonly seed?: number;
  /** Standard errors the pooled difference must clear zero by (default 3, as the Arena). */
  readonly z?: number;
  /** Deals a job (default 25). Changes how the work is cut, never the result. */
  readonly chunk?: number;
  /** Only these variants (the baseline is always kept). */
  readonly only?: readonly string[];
}

// ─── Jobs: the unit of work, safe to run in any process ─────────────────────

/** Play deals `from..to` of `seed` under `variant`: at a table, or as a trial of one habit against a table of another. */
export type Job =
  | { readonly kind: 'table'; readonly variant: string; readonly table: string; readonly seed: number; readonly from: number; readonly to: number }
  | { readonly kind: 'settled'; readonly variant: string; readonly style: string; readonly seed: number; readonly from: number; readonly to: number }
  | { readonly kind: 'trial'; readonly variant: string; readonly field: string; readonly challenger: string; readonly seed: number; readonly from: number; readonly to: number };

/**
 * A job's answer: per deal, `[num, den]` for each probe in order, then the
 * hand's fingerprint (a trial has one probe, the challenger's gain, and no
 * fingerprint).
 */
export interface JobResult {
  readonly job: Job;
  readonly rows: readonly (readonly number[])[];
}

/** Runs a batch of jobs. The default plays them here, one after another; bin/experiment.ts spreads them over child processes. */
export type JobRunner = (jobs: readonly Job[]) => Promise<readonly JobResult[]>;

/** The built-in probes of a table with a hero, ahead of the spec's own. */
const HERO_PROBES: readonly Probe[] = [
  {
    id: 'heroScore',
    label: 'Hero’s score against the rest',
    measure: (def, state, hero) => (hero ? relativeScore(def, state, hero[0]!) : undefined),
  },
  {
    id: 'heroWin',
    label: 'Hands the hero wins',
    percent: true,
    measure: (def, state, hero) => {
      if (!hero) return undefined;
      const credit = handCredit(def, state);
      return hero.reduce<number>((a, s) => a + credit[s]!, 0);
    },
  },
];

const probesFor = (spec: ExperimentSpec, hero: boolean): readonly Probe[] => (hero ? [...HERO_PROBES, ...spec.probes] : spec.probes);

const byId = <T extends { readonly id: string }>(items: readonly T[], id: string, what: string): T => {
  const found = items.find((x) => x.id === id);
  if (!found) throw new Error(`experiment: no ${what} "${id}" (has: ${items.map((x) => x.id).join(', ')})`);
  return found;
};

/** The game a variant plays. */
export function variantDef(spec: ExperimentSpec, variant: Variant): GameDef {
  return variant.apply ? variant.apply(spec.game) : spec.game;
}

/** The seats a hero takes in turn: each playing seat, or each pair of partners. */
const seatings = (def: GameDef): readonly (readonly SeatIndex[])[] =>
  def.partnerships
    ? [
        [0, 2],
        [1, 3],
      ]
    : playingSeats(def).map((s) => [s]);

/** The match a deal follows: the hand number and the dealer move with the deal index, as in the Arena. */
const priorFor = (def: GameDef, d: number): MatchState => ({
  ...makeMatch(def),
  handNumber: def.matchLength === 'hands' ? d % matchHands(def, def.defaultTargetScore) : d % 112,
  dealer: playingSeats(def)[d % playingSeats(def).length]!,
});

const dealSeedOf = (seed: number, d: number): number => seed * 2_147_483 + d * 1009;

/**
 * A 32-bit fingerprint of what the players did in a hand: its bids, its trump,
 * every card in order, and any calls of a sealed bid (who named whom, what
 * number, at which trick). Only choices go in: what a call staked or a trick
 * scored is the rule's doing, and a rule that changes nothing else must leave
 * the fingerprint alone.
 */
export function playFingerprint(state: HandState): number {
  const text = JSON.stringify([
    state.bids,
    state.trump.suit,
    state.completedTricks.map((t) => t.plays.map((p) => `${p.seat}${p.card.id}`)),
    (state.challenges ?? []).map((c) => [c.by, c.target, c.bid, c.trick]),
  ]);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** The same for the bids alone: a rule can change the card play and leave every bid where it was. */
export function bidFingerprint(state: HandState): number {
  const text = JSON.stringify(state.bids);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

const pair = (v: ProbeValue): readonly [number, number] =>
  v === undefined ? [0, 0] : typeof v === 'number' ? [Number.isFinite(v) ? v : 0, 1] : [v.num, v.den];

/** Play one job. Async only to let a bot load what it needs for the def (`BotStrategy.prepare`). */
export async function runJob(spec: ExperimentSpec, job: Job): Promise<JobResult> {
  const variant = byId(spec.variants, job.variant, 'variant');
  const def = variantDef(spec, variant);
  const chairs = fillSeats(chairCount(def), (s) => s);
  const seats = seatings(def);
  const rows: number[][] = [];

  if (job.kind === 'trial') {
    const styles = spec.settle?.styles ?? [];
    const field = byId(styles, job.field, 'style').bot(def);
    const challenger = byId(styles, job.challenger, 'style').bot(def);
    await prepareBots([field, challenger], def);
    for (let d = job.from; d < job.to; d++) {
      const dealSeed = dealSeedOf(job.seed, d);
      const deal = dealHand(def, priorFor(def, d), mulberry32(dealSeed));
      const hero = seats[d % seats.length]!;
      // The Arena's pairing: the same deal, chair and streams with and without the one change.
      const a = playOut(def, chairs.map((s) => (hero.includes(s) ? challenger : field)), deal, standardRngPool(dealSeed + 7));
      const b = playOut(def, chairs.map(() => field), deal, standardRngPool(dealSeed + 7));
      rows.push([relativeScore(def, a, hero[0]!) - relativeScore(def, b, hero[0]!), 1]);
    }
    return { job, rows };
  }

  let fieldBot: BotStrategy;
  let heroBot: BotStrategy | undefined;
  if (job.kind === 'settled') {
    fieldBot = byId(spec.settle?.styles ?? [], job.style, 'style').bot(def);
  } else {
    const table = byId(spec.tables, job.table, 'table');
    fieldBot = table.field(def);
    heroBot = table.hero?.(def);
  }
  await prepareBots(heroBot ? [fieldBot, heroBot] : [fieldBot], def);
  const probes = probesFor(spec, heroBot !== undefined);
  for (let d = job.from; d < job.to; d++) {
    const dealSeed = dealSeedOf(job.seed, d);
    const deal = dealHand(def, priorFor(def, d), mulberry32(dealSeed));
    const hero = heroBot ? seats[d % seats.length]! : undefined;
    const lineup = chairs.map((s) => (hero?.includes(s) ? heroBot! : fieldBot));
    const end = playOut(def, lineup, deal, standardRngPool(dealSeed + 7));
    rows.push([...probes.flatMap((p) => pair(p.measure(def, end, hero))), bidFingerprint(end), playFingerprint(end)]);
  }
  return { job, rows };
}

const inline =
  (spec: ExperimentSpec): JobRunner =>
  async (jobs) => {
    const out: JobResult[] = [];
    for (const job of jobs) out.push(await runJob(spec, job));
    return out;
  };

// ─── Estimates ──────────────────────────────────────────────────────────────

export interface Estimate {
  readonly mean: number;
  readonly se: number;
  readonly n: number;
}

/** Sum of numerators over sum of denominators, and each deal's share of its error (the ratio estimator's linearisation). */
function ratio(rows: readonly (readonly [number, number])[]): { readonly est: Estimate; readonly lin: readonly number[] } {
  const n = rows.length;
  let num = 0;
  let den = 0;
  for (const [a, b] of rows) {
    num += a;
    den += b;
  }
  if (n === 0 || den === 0) return { est: { mean: 0, se: 0, n: 0 }, lin: rows.map(() => 0) };
  const r = num / den;
  const meanDen = den / n;
  const lin = rows.map(([a, b]) => (a - r * b) / meanDen);
  return { est: { mean: r, se: seOf(lin), n }, lin };
}

function seOf(xs: readonly number[]): number {
  const n = xs.length;
  if (n < 2) return 0;
  const m = xs.reduce((a, b) => a + b, 0) / n;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1) / n);
}

/** What the runs say about a variant against the baseline. */
export type Finding = 'up' | 'down' | 'not repeated' | 'no difference seen';

export interface Cell {
  readonly variant: string;
  readonly value: Estimate;
  /** Variant minus baseline, deal by deal (absent on the baseline's own row). */
  readonly diff?: Estimate;
  /** The same difference on each seed alone. */
  readonly bySeed?: readonly number[];
  readonly finding?: Finding;
}

export interface ProbeTable {
  readonly probe: string;
  readonly label: string;
  readonly percent: boolean;
  readonly cells: readonly Cell[];
}

export interface TableReport {
  readonly table: string;
  readonly label: string;
  readonly probes: readonly ProbeTable[];
  /** Per variant: the share of deals this table played card for card as it played the baseline. */
  readonly samePlay: readonly { readonly variant: string; readonly share: number; /** The share of deals bid exactly as the baseline was, in a game with bids. */ readonly bids?: number }[];
}

/** Where a variant ends: the bots bear the hunch out, speak against it, or cannot tell. */
export type Verdict = 'supported' | 'contradicted' | 'ask people' | 'cannot judge';

export interface VariantVerdict {
  readonly variant: string;
  readonly verdict: Verdict;
  /** Why, a line a hope and a line a doubt. */
  readonly reasons: readonly string[];
}

export interface SettleRound {
  /** The habit the table played in this round. */
  readonly field: string;
  /** What a lone seat gained by each other habit. */
  readonly trials: readonly { readonly style: string; readonly gain: Estimate }[];
  /** The habit the table adopted after it, if any. */
  readonly adopted?: string;
}

export interface SettleReport {
  readonly variant: string;
  /** The habit the search began from. */
  readonly start: string;
  readonly rounds: readonly SettleRound[];
  /** The habit left standing. */
  readonly settled: string;
  /** No habit on offer gained against it; false when the rounds ran out first. */
  readonly stable: boolean;
  /**
   * Regret at the table left standing: the most a lone seat gained in the
   * last round by any other habit on offer (`relativeScore` units a hand;
   * about zero or below when settled). It bounds what was tried, nothing more:
   * a habit nobody offered may still beat the table.
   */
  readonly regret: Estimate;
}

export interface ExperimentReport {
  readonly schema: 'trystero-experiment/1';
  readonly id: string;
  readonly game: string;
  readonly hunch: string;
  readonly options: Required<Omit<ExperimentOptions, 'only'>>;
  readonly variants: readonly { readonly id: string; readonly label: string }[];
  readonly tables: readonly TableReport[];
  readonly settle?: readonly SettleReport[];
  /** Probes whose finding with the bots as shipped differs from the finding with the bots settled. */
  readonly dependsOnBots: readonly { readonly variant: string; readonly probe: string; readonly asShipped: Finding; readonly settled: Finding }[];
  /** One per variant but the baseline, when the spec said what it hoped for. */
  readonly verdicts: readonly VariantVerdict[];
  /** Hands played in all. */
  readonly hands: number;
  readonly wallMs: number;
}

// ─── The run ────────────────────────────────────────────────────────────────

const chunks = (deals: number, size: number): readonly (readonly [number, number])[] => {
  const out: [number, number][] = [];
  for (let from = 0; from < deals; from += size) out.push([from, Math.min(deals, from + size)]);
  return out;
};

/** Rows of a set of jobs, back in deal order, split by seed. */
function gather(results: readonly JobResult[], match: (job: Job) => boolean, seeds: readonly number[]): readonly (readonly (readonly number[])[])[] {
  return seeds.map((seed) =>
    results
      .filter((r) => r.job.seed === seed && match(r.job))
      .sort((a, b) => a.job.from - b.job.from)
      .flatMap((r) => r.rows),
  );
}

/** A difference counts when the pooled interval clears zero by `z` standard errors and every seed points the same way. */
export function findingOf(diff: Estimate, bySeed: readonly number[], z: number): Finding {
  const clear = diff.se > 0 ? Math.abs(diff.mean) > z * diff.se : diff.mean !== 0;
  if (!clear) return 'no difference seen';
  if (!bySeed.every((d) => Math.sign(d) === Math.sign(diff.mean))) return 'not repeated';
  return diff.mean > 0 ? 'up' : 'down';
}

function compare(
  probes: readonly Probe[],
  variants: readonly Variant[],
  rowsOf: (variant: Variant) => readonly (readonly (readonly number[])[])[],
  z: number,
): readonly ProbeTable[] {
  const perVariant = variants.map(rowsOf);
  return probes.map((probe, p) => {
    const pairsOf = (rows: readonly (readonly number[])[]): readonly (readonly [number, number])[] => rows.map((r) => [r[2 * p]!, r[2 * p + 1]!]);
    const base = perVariant[0]!;
    const basePooled = ratio(pairsOf(base.flat()));
    const cells: Cell[] = variants.map((variant, v) => {
      const mine = perVariant[v]!;
      const pooled = ratio(pairsOf(mine.flat()));
      if (v === 0) return { variant: variant.id, value: pooled.est };
      const paired = pooled.lin.map((x, i) => x - (basePooled.lin[i] ?? 0));
      const diff: Estimate = { mean: pooled.est.mean - basePooled.est.mean, se: seOf(paired), n: paired.length };
      const bySeed = mine.map((rows, s) => ratio(pairsOf(rows)).est.mean - ratio(pairsOf(base[s]!)).est.mean);
      return { variant: variant.id, value: pooled.est, diff, bySeed, finding: findingOf(diff, bySeed, z) };
    });
    return { probe: probe.id, label: probe.label, percent: probe.percent === true, cells };
  });
}

/**
 * The share of deals each variant was played exactly as the baseline was,
 * and, in a game with bids, the share bid exactly as it was (a row ends with
 * its bid fingerprint and its play fingerprint).
 */
function samePlay(variants: readonly Variant[], rowsOf: (variant: Variant) => readonly (readonly (readonly number[])[])[], hasBids: boolean): TableReport['samePlay'] {
  const base = rowsOf(variants[0]!).flat();
  return variants.slice(1).map((v) => {
    const mine = rowsOf(v).flat();
    const same = (back: number): number => (mine.length ? mine.filter((r, i) => r[r.length - back] === base[i]?.[base[i]!.length - back]).length / mine.length : 0);
    return { variant: v.id, share: same(1), ...(hasBids ? { bids: same(2) } : {}) };
  });
}

/** At or above this share of deals played unchanged, the bots are taken not to have reacted to a rule. */
export const UNMOVED = 0.98;

function verdictsOf(
  spec: ExperimentSpec,
  variants: readonly Variant[],
  tables: readonly TableReport[],
  settle: readonly SettleReport[] | undefined,
  dependsOnBots: ExperimentReport['dependsOnBots'],
): VariantVerdict[] {
  const settled = settle !== undefined;
  const hopes = spec.hopes ?? [];
  if (hopes.length === 0) return [];
  return variants.slice(1).map((v) => {
    const reasons: string[] = [];
    let met = 0;
    let against = 0;
    let doubt = 0;
    let untested = false;
    for (const hope of hopes) {
      const tableId = hope.table ?? (settled ? 'settled' : spec.tables[0]?.id);
      const table = tables.find((t) => t.table === tableId);
      const probe = table?.probes.find((p) => p.probe === hope.probe);
      const cell = probe?.cells.find((c) => c.variant === v.id);
      if (!table || !probe || !cell?.finding) {
        reasons.push(`${hope.probe}: not measured at "${tableId ?? '?'}"`);
        doubt++;
        continue;
      }
      const f = cell.finding;
      const name = probe.label;
      if (f === 'not repeated') {
        reasons.push(`${name}: moved on one seed and not the other`);
        doubt++;
      } else if (hope.want === 'unchanged') {
        if (f === 'no difference seen') {
          reasons.push(`${name}: unchanged, as hoped (to within the interval)`);
          met++;
        } else {
          reasons.push(`${name}: went ${f}, hoped unchanged`);
          against++;
        }
      } else if (f === hope.want) {
        reasons.push(`${name}: ${f}, as hoped`);
        met++;
      } else if (f === 'no difference seen') {
        reasons.push(`${name}: no difference seen, hoped ${hope.want}`);
        doubt++;
      } else {
        reasons.push(`${name}: went ${f}, hoped ${hope.want}`);
        against++;
      }
      const unmoved = table.samePlay.find((x) => x.variant === v.id);
      if (unmoved && unmoved.share >= UNMOVED && !reasons.some((r) => r.startsWith('The bots played'))) {
        reasons.push(`The bots played ${(100 * unmoved.share).toFixed(0)} % of deals card for card as under the shipped rules: they did not react to this rule`);
        doubt++;
      }
      if (v.movesBids && unmoved?.bids !== undefined && unmoved.bids >= UNMOVED && !reasons.some((r) => r.startsWith('The bots bid'))) {
        reasons.push(`The bots bid ${(100 * unmoved.bids).toFixed(0)} % of deals exactly as under the shipped rules, and this rule is meant to change the bidding: it has not been tested`);
        untested = true;
      }
    }
    for (const d of dependsOnBots.filter((x) => x.variant === v.id && hopes.some((h) => h.probe === x.probe))) {
      reasons.push(`${d.probe}: ${d.asShipped} with the bots as shipped, ${d.settled} once they settled`);
      doubt++;
    }
    // The comparison leans on both ends: the variant's table and the baseline's must each have come to rest, in one place.
    for (const id of [variants[0]!.id, v.id]) {
      const mine = (settle ?? []).filter((x) => x.variant === id);
      if (mine.some((x) => !x.stable)) {
        reasons.push(`The bots were still changing habit under "${id}" when the rounds ran out`);
        doubt++;
      } else if (new Set(mine.map((x) => x.settled)).size > 1) {
        reasons.push(`Under "${id}" the bots came to rest on different habits from different starts (${mine.map((x) => x.settled).join(', ')})`);
        doubt++;
      }
    }
    // Hopes met on one count and missed on another are a trade, and a trade is for people to weigh.
    const verdict: Verdict = untested ? 'cannot judge' : doubt > 0 || (met > 0 && against > 0) ? 'ask people' : against > 0 ? 'contradicted' : 'supported';
    return { variant: v.id, verdict, reasons };
  });
}

/** Run a rule experiment. `exec` plays the jobs (default: here, in order). */
export async function runExperiment(spec: ExperimentSpec, options: ExperimentOptions = {}, exec: JobRunner = inline(spec)): Promise<ExperimentReport> {
  const t0 = Date.now();
  const opts = { deals: options.deals ?? 200, seeds: options.seeds ?? 2, seed: options.seed ?? 1, z: options.z ?? 3, chunk: options.chunk ?? 25 };
  if (spec.variants.length === 0) throw new Error('experiment: a spec needs a baseline variant');
  for (const id of options.only ?? []) byId(spec.variants, id, 'variant');
  const variants = spec.variants.filter((v, i) => i === 0 || !options.only || options.only.includes(v.id));
  const seeds = Array.from({ length: opts.seeds }, (_, i) => opts.seed + i);
  const cut = chunks(opts.deals, opts.chunk);
  let hands = 0;
  const run = async (jobs: readonly Job[]): Promise<readonly JobResult[]> => {
    const results = await exec(jobs);
    for (const r of results) hands += r.rows.length * (r.job.kind === 'trial' ? 2 : 1);
    return results;
  };

  // 1. The tables as the spec seats them.
  const tableJobs: Job[] = variants.flatMap((v) =>
    spec.tables.flatMap((t) => seeds.flatMap((seed) => cut.map(([from, to]): Job => ({ kind: 'table', variant: v.id, table: t.id, seed, from, to })))),
  );
  const tableResults = await run(tableJobs);
  const tables: TableReport[] = spec.tables.map((t) => {
    const rowsOf = (v: Variant) => gather(tableResults, (j) => j.kind === 'table' && j.variant === v.id && j.table === t.id, seeds);
    return { table: t.id, label: t.label, probes: compare(probesFor(spec, t.hero !== undefined), variants, rowsOf, opts.z), samePlay: samePlay(variants, rowsOf, spec.game.bidding !== undefined) };
  });

  // 2. Let the habits settle under each variant, then count again at the settled table.
  let settle: SettleReport[] | undefined;
  const dependsOnBots: ExperimentReport['dependsOnBots'][number][] = [];
  if (spec.settle && spec.settle.styles.length > 1) {
    const { styles } = spec.settle;
    const maxRounds = spec.settle.rounds ?? 3;
    const minGain = spec.settle.minGain ?? 0;
    const starts = (spec.settle.starts ?? [styles[0]!.id]).map((id) => byId(styles, id, 'style').id);
    const state = variants.flatMap((v) => starts.map((start) => ({ variant: v.id, start, field: start, rounds: [] as SettleRound[], done: false, seen: [start] })));
    for (let round = 0; round < maxRounds && state.some((s) => !s.done); round++) {
      const live = state.filter((s) => !s.done);
      // Two searches standing at the same table under the same rule share its trials.
      const wanted = new Map<string, { readonly variant: string; readonly field: string }>();
      for (const s of live) wanted.set(`${s.variant}\u0000${s.field}`, { variant: s.variant, field: s.field });
      const jobs: Job[] = [...wanted.values()].flatMap((s) =>
        styles
          .filter((c) => c.id !== s.field)
          .flatMap((c) => seeds.flatMap((seed) => cut.map(([from, to]): Job => ({ kind: 'trial', variant: s.variant, field: s.field, challenger: c.id, seed, from, to })))),
      );
      const results = await run(jobs);
      for (const s of live) {
        const trials = styles
          .filter((c) => c.id !== s.field)
          .map((c) => {
            const rows = gather(results, (j) => j.kind === 'trial' && j.variant === s.variant && j.field === s.field && j.challenger === c.id, seeds).flat();
            const xs = rows.map((r) => r[0]!);
            const mean = xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
            return { style: c.id, gain: { mean, se: seOf(xs), n: xs.length } };
          });
        // A habit is adopted on evidence, not on noise; one already tried and left is not gone back to (no cycling).
        const better = trials
          .filter((t) => t.gain.mean > minGain && t.gain.mean > opts.z * t.gain.se && !s.seen.includes(t.style))
          .sort((a, b) => b.gain.mean - a.gain.mean)[0];
        s.rounds.push({ field: s.field, trials, ...(better ? { adopted: better.style } : {}) });
        if (better) {
          s.field = better.style;
          s.seen.push(better.style);
        } else s.done = true;
      }
    }
    settle = state.map((s) => {
      const last = s.rounds.at(-1)?.trials ?? [];
      const top = [...last].sort((a, b) => b.gain.mean - a.gain.mean)[0];
      return { variant: s.variant, start: s.start, rounds: s.rounds, settled: s.field, stable: s.done, regret: top?.gain ?? { mean: 0, se: 0, n: 0 } };
    });

    // The counts are taken where the first start came to rest.
    const settledJobs: Job[] = state.filter((s) => s.start === starts[0]).flatMap((s) => seeds.flatMap((seed) => cut.map(([from, to]): Job => ({ kind: 'settled', variant: s.variant, style: s.field, seed, from, to }))));
    const settledResults = await run(settledJobs);
    const settledRows = (v: Variant) => gather(settledResults, (j) => j.kind === 'settled' && j.variant === v.id, seeds);
    const settledTable: TableReport = {
      table: 'settled',
      label: 'Every seat on the habit that settled under each rule',
      probes: compare(spec.probes, variants, settledRows, opts.z),
      samePlay: samePlay(variants, settledRows, spec.game.bidding !== undefined),
    };
    tables.push(settledTable);

    // The same count with the bots as shipped: the first table that seats no hero, if the spec has one.
    const shipped = tables.find((t) => t.table !== 'settled' && spec.tables.find((x) => x.id === t.table)?.hero === undefined);
    if (shipped) {
      for (const probe of settledTable.probes) {
        const before = shipped.probes.find((p) => p.probe === probe.probe);
        for (const cell of probe.cells) {
          const was = before?.cells.find((c) => c.variant === cell.variant);
          if (cell.finding && was?.finding && cell.finding !== was.finding) {
            dependsOnBots.push({ variant: cell.variant, probe: probe.probe, asShipped: was.finding, settled: cell.finding });
          }
        }
      }
    }
  }

  return {
    schema: 'trystero-experiment/1',
    id: spec.id,
    game: spec.game.id,
    hunch: spec.hunch,
    options: opts,
    variants: variants.map((v) => ({ id: v.id, label: v.label })),
    tables,
    ...(settle ? { settle } : {}),
    dependsOnBots,
    verdicts: verdictsOf(spec, variants, tables, settle, dependsOnBots),
    hands,
    wallMs: Date.now() - t0,
  };
}

// ─── The page ───────────────────────────────────────────────────────────────

const FINDING_WORDS: Record<Finding, string> = {
  up: 'up',
  down: 'down',
  'not repeated': 'NOT REPEATED on the other seed',
  'no difference seen': 'no difference seen',
};

/** The report as Markdown: one table a seating, a row a variant, a column a count; differences with their 95 % intervals. */
export function renderExperiment(r: ExperimentReport, spec?: ExperimentSpec): string {
  const lines: string[] = [];
  const label = (id: string): string => r.variants.find((v) => v.id === id)?.label ?? id;
  const styleLabel = (id: string): string => spec?.settle?.styles.find((s) => s.id === id)?.label ?? id;
  const fmt = (x: number, percent: boolean): string => (percent ? `${(100 * x).toFixed(1)} %` : x.toFixed(2));
  const signed = (x: number, percent: boolean): string => `${x >= 0 ? '+' : '−'}${fmt(Math.abs(x), percent)}`;
  lines.push(`## ${r.id} (${r.game})`, '', `Hunch: ${r.hunch}`, '');
  lines.push(
    `${r.options.deals} deals on each of ${r.options.seeds} seeds, the same deals under every rule; ${r.hands.toLocaleString('en-US')} hands in all. ` +
      `A difference is given with its 95 % interval and counted only when it clears ${r.options.z} standard errors on all the deals and points the same way on every seed.`,
    '',
  );
  for (const t of r.tables) {
    lines.push(`### ${t.label}`, '');
    lines.push(`| Rule | ${t.probes.map((p) => p.label).join(' | ')} |`, `| --- | ${t.probes.map(() => '---').join(' | ')} |`);
    for (const v of r.variants) {
      const cols = t.probes.map((p) => {
        const c = p.cells.find((x) => x.variant === v.id)!;
        const value = `${fmt(c.value.mean, p.percent)} ± ${fmt(1.96 * c.value.se, p.percent).replace(' %', '')}`;
        if (!c.diff || !c.finding) return value;
        if (c.finding === 'no difference seen') return `${value} (no difference seen: ${signed(c.diff.mean, p.percent)} ± ${fmt(1.96 * c.diff.se, p.percent).replace(' %', '')})`;
        return `${value} (**${FINDING_WORDS[c.finding]}** ${signed(c.diff.mean, p.percent)} ± ${fmt(1.96 * c.diff.se, p.percent).replace(' %', '')})`;
      });
      lines.push(`| ${label(v.id)} | ${cols.join(' | ')} |`);
    }
    lines.push('');
    for (const x of t.samePlay) {
      const pct = `${(100 * x.share).toFixed(0)} %`;
      lines.push(
        x.share >= UNMOVED
          ? `**The bots did not react to "${label(x.variant)}"**: ${pct} of deals were played card for card as under the shipped rules, so the row above is the rule's arithmetic on unchanged play.`
          : `Under "${label(x.variant)}" ${pct} of deals were played card for card as under the shipped rules.`,
      );
      if (x.bids !== undefined && x.bids >= UNMOVED && x.share < UNMOVED) {
        lines.push(`**The bots bid as before under "${label(x.variant)}"**: ${(100 * x.bids).toFixed(0)} % of deals were bid exactly as under the shipped rules, so whatever this rule does through the bidding is not in the row above.`);
      }
    }
    if (t.samePlay.length) lines.push('');
  }
  if (r.settle) {
    lines.push('### Were the bots settled under each rule?', '');
    for (const s of r.settle) {
      const steps = s.rounds.map((round) => {
        const trials = round.trials.map((t) => `${styleLabel(t.style)} ${signed(t.gain.mean, false)} ± ${(1.96 * t.gain.se).toFixed(2)}`).join(', ');
        return `against a table of ${styleLabel(round.field)}, a lone seat gains: ${trials}${round.adopted ? `; the table takes up ${styleLabel(round.adopted)}` : ''}`;
      });
      const from = r.settle.filter((x) => x.variant === s.variant).length > 1 ? `, starting from ${styleLabel(s.start)}` : '';
      lines.push(`- **${label(s.variant)}**${from}: ${steps.join('. Then ')}. ${s.stable ? `Settled on ${styleLabel(s.settled)}.` : `Still moving when the rounds ran out (at ${styleLabel(s.settled)}).`}`);
    }
    lines.push('');
    lines.push('A table is settled only among the habits it was offered: a habit nobody tried may still beat it.', '');
    if (r.dependsOnBots.length === 0) lines.push('No finding changed once the bots had settled.', '');
    else {
      lines.push('**Findings that depend on the bots** (the rule alone does not explain them):', '');
      for (const d of r.dependsOnBots) lines.push(`- ${label(d.variant)}, ${d.probe}: ${d.asShipped} with the bots as shipped, ${d.settled} once they settled.`);
      lines.push('');
    }
  }
  if (r.verdicts.length) {
    const words: Record<Verdict, string> = { supported: 'the bots support it', contradicted: 'the bots speak against it', 'ask people': 'the bots cannot say: try it with people', 'cannot judge': 'cannot judge yet: the bots do not know how to answer this rule' };
    lines.push('### Verdict', '');
    for (const v of r.verdicts) lines.push(`- **${label(v.variant)}: ${words[v.verdict]}.** ${v.reasons.join('; ')}.`);
    lines.push('');
  }
  return lines.join('\n');
}
