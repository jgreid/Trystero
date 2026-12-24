// Under the Rose under test rules: the game as it is played at the table (the
// engine, the face-down card, the bots of bots/roseBot.ts), with other
// numbers. Nothing here changes the game a player can reach; the findings are
// in lab/under-the-rose.md. (Jeff, 2026-12-24: "more detailed bot simulations
// with different test rules"; what is being looked for is a game where the
// bluff and the catch decide more.)
//
//   npx tsx bench/under-the-rose-rules.ts --rule=<name> [--table=experts|ladder|habit|probe] [--q=0.4]
//       [--hands=840] [--seed=1] [--seats=4] [--cheap=1] [--stray=0.7] [--margin=0.05] [--others=habit|standard] [--json]
//
// Rules, by name (`--rule=a+b` puts two together):
//   built      the game as it ships
//   wrong2     a wrong call loses two stakes        right2    a right call wins two
//   wrong3     a wrong call loses three             half      every stake halved
//   double     every stake doubled                  flat3     every call stakes 3
//   calls2     two calls a seat a hand              first1    a call may be made at the opening lead
//   first3     no call before the third lead        made5     a made bid scores 5 and a point a trick
//   made15     15 and a point a trick               trick2    10 and two points a trick
//   trick3     5 and three points a trick           cards9    nine cards each
//   cards10    ten cards each                       cards5    five cards each
//   kept3      a made bid never named right scores 3 more (kept5: 5 more)
//
// Tables:
//   experts    four Experts: every seat bluffs where it is cheap and hides its
//              number, so this is where the bluff and the catch are counted;
//   ladder     one Expert and three Standard bots: what the Expert's habits
//              are worth, a hand and over matches of seven hands;
//   habit      four Experts that seal an odd bid `--q` of the time whatever they
//              hold, read by a table that knows the rate. Since the hand does
//              not choose the bluff, what an odd bid scores less what a plain
//              one does is what bluffing is worth at that rate; the rate where
//              that is nothing is where the table would settle;
//   probe      one seat with the habits given by --cheap, --stray and --margin
//              among three Experts (`--others=habit`: among three seats of
//              the habit table; `--others=standard`: among three Standard
//              bots): which habit pays best under a rule.
// Chairs turn one place every hand, so no player keeps a seat. Every run of a
// seed is dealt the same hands, whatever the rule or the habits, so the first
// player's lead can be compared hand by hand between two runs (`leads` in --json).
// A bid is "odd"
// when it is not the bid the seat's own reading of the table calls natural.
// Intervals are 95 %: Wilson for a share, 1.96 standard errors for a mean.
import '../src/bots/allBotKits.js';
import type { Card, GameDef, SeatCount } from '../src/core/types.js';
import { applyMove, dealHand, finalizeHand, makeMatch } from '../src/core/engine.js';
import { chooseMoveForPhase } from '../src/core/botMove.js';
import { BOTS } from '../src/bots/index.js';
import type { BotContext, BotStrategy } from '../src/bots/types.js';
import { ROSE_STYLES, roseBid, roseChallenge, roseNatural, rosePlay, roseTable, type LevelStyle } from '../src/bots/roseBot.js';
import { underTheRoseWith, type RoseRules } from '../src/games/underTheRose.js';
import { mulberry32 } from '../src/modules/prng.js';
import { actorOf } from '../src/sim/runner.js';

const arg = (name: string): string | undefined => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const num = (name: string, fallback: number): number => (arg(name) !== undefined ? Number(arg(name)) : fallback);
const ruleName = arg('rule') ?? 'built';
const table = arg('table') ?? 'experts';
const hands = num('hands', 840);
const seed = num('seed', 1);
const seats = num('seats', 4) as SeatCount;
const MATCH = 7;

const RULES: Readonly<Record<string, Partial<RoseRules>>> = {
  built: {},
  wrong2: { wrong: 2 },
  wrong3: { wrong: 3 },
  right2: { right: 2 },
  half: { stake: (left) => left / 2 },
  double: { stake: (left) => 2 * left },
  flat3: { stake: () => 3 },
  calls2: { calls: 2 },
  first1: { firstCall: 1 },
  first3: { firstCall: 3 },
  made5: { made: 5 },
  made15: { made: 15 },
  trick2: { aTrick: 2 },
  trick3: { made: 5, aTrick: 3 },
  kept3: { kept: 3 },
  kept5: { kept: 5 },
  cards5: { hand: 5 },
  cards9: { hand: 9 },
  cards10: { hand: 10 },
};
const rules: Partial<RoseRules> = {};
for (const part of ruleName.split('+')) {
  const r = RULES[part];
  if (!r) throw new Error(`no rule "${part}": ${Object.keys(RULES).join(', ')}`);
  Object.assign(rules, r);
}
const def: GameDef = underTheRoseWith(rules, seats);

// ─── The players ────────────────────────────────────────────────────────────

/** What a seat's own reading called its natural bid, noted as it bids: `noted[seat]`. */
const noted: number[] = [];
const legalOf = (ctx: BotContext): readonly Card[] => ctx.def.legalMoves(ctx.state, ctx.seat);
/** A bot of the kit with the habits of `style`, which notes its natural bid as it seals one. */
const styled = (id: string, base: BotStrategy, level: 0 | 1 | 2, style: LevelStyle): BotStrategy => ({
  ...base,
  id,
  chooseBid: (ctx) => {
    noted[ctx.seat] = roseNatural(ctx)[ctx.seat] ?? 0;
    return roseBid(ctx, level, style);
  },
  chooseCard: (ctx) => {
    const legal = legalOf(ctx);
    return rosePlay(ctx, legal, level, style);
  },
  chooseChallenge: (ctx) => roseChallenge(ctx, level, style),
});
const expert = styled('expert', BOTS.forecaster!, 2, ROSE_STYLES[2]);
const standard = styled('standard', BOTS.tactician!, 1, ROSE_STYLES[1]);
const probeStyle: LevelStyle = { ...ROSE_STYLES[2], cheap: num('cheap', 1), stray: num('stray', 0.7), margin: num('margin', 0.05) };
const probe = styled('probe', BOTS.forecaster!, 2, probeStyle);
// A table of one habit: every seat seals an odd bid `--q` of the time, whatever it holds, and every reader knows that rate.
const q = num('q', 0.4);
const { cheap: _selective, ...plainExpert } = ROSE_STYLES[2];
const habitual = styled('habit', BOTS.forecaster!, 2, { ...plainExpert, stray: q });
const others = arg('others') === 'habit' ? habitual : arg('others') === 'standard' ? standard : expert; // whom a probe sits among
if (table === 'habit' || arg('others') === 'habit') roseTable.stray = q;
const players: readonly BotStrategy[] =
  table === 'habit'
    ? Array.from({ length: seats }, () => habitual)
    : table === 'ladder'
    ? [expert, ...Array.from({ length: seats - 1 }, () => standard)]
    : table === 'probe'
      ? [probe, ...Array.from({ length: seats - 1 }, () => others)]
      : Array.from({ length: seats }, () => expert);

// ─── The count ──────────────────────────────────────────────────────────────

interface Tally {
  n: number;
  sum: number;
  sq: number;
}
const tally = (): Tally => ({ n: 0, sum: 0, sq: 0 });
const add = (t: Tally, x: number): void => {
  t.n++;
  t.sum += x;
  t.sq += x * x;
};
const mean = (t: Tally): number => (t.n ? t.sum / t.n : 0);
const half = (t: Tally): number => (t.n > 1 ? 1.96 * Math.sqrt(Math.max(0, t.sq / t.n - mean(t) ** 2) / (t.n - 1)) : 0);
const wilson = (k: number, n: number): [number, number, number] => {
  if (n === 0) return [0, 0, 0];
  const z = 1.96;
  const p = k / n;
  const mid = (p + (z * z) / (2 * n)) / (1 + (z * z) / n);
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / (1 + (z * z) / n);
  return [p, mid - h, mid + h];
};

/** Bids by kind: plain (the natural bid) and odd. */
const kinds = { plain: { n: 0, made: 0, caught: 0, named: 0, points: tally() }, odd: { n: 0, made: 0, caught: 0, named: 0, points: tally() } };
/** Calls on an odd bid: `fooled` named the natural bid the seat did not seal; `caught` named the odd one. */
const bluffs = { called: 0, fooled: 0, caught: 0 };
/** Calls by the trick they were made at the lead to: `at[trick]`. */
const at: { n: number; right: number }[] = [];
let calls = 0;
let right = 0;
let early = 0; // right calls with more than half the hand still to play
const stakeOfRight = tally();
const moved = tally(); // points the calls moved in a hand, all seats, each counted once
const first = tally(); // the first player's points a hand, less the others' average
const firstPoints = tally();
const restPoints = tally();
const firstCalls = { n: 0, right: 0 };
const restCalls = { n: 0, right: 0 };
const firstBids = { n: 0, odd: 0 };
const totals = players.map(() => 0);
let matches = 0;
let firstWins = 0;
let decided = 0; // hands whose winner the calls changed

const leads: number[] = []; // the first player's lead, hand by hand: runs of one seed share their deals, so two can be paired
let match = makeMatch(def, { targetScore: 1_000_000 });
const started = Date.now();
for (let h = 0; h < hands; h++) {
  const who = (seat: number): number => (seat + h) % seats; // the player in a chair this hand
  // A hand's deal and its bots' random numbers depend on the seed and the hand alone: the same deals under every rule and habit.
  const rng = mulberry32(seed * 1_000_003 + h * 2 + 1);
  let hand = dealHand(def, match, mulberry32(seed * 1_000_003 + h * 2));
  while (hand.phase.kind !== 'scoring') {
    const { seat } = actorOf(hand);
    const move = chooseMoveForPhase(players[who(seat)]!, { state: hand, def, seat, rng });
    if (!move) throw new Error(`no move at ${hand.phase.kind}`);
    hand = applyMove(def, hand, move);
  }
  const scores = hand.phase.result.handScores;
  const rows = hand.phase.result.breakdown as unknown as readonly { bid: number; made: boolean; bidPoints: number; calling: number; called: number }[];
  const list = hand.challenges ?? [];
  const size = def.handSize({ seatCount: seats } as never);
  for (const c of list) {
    calls++;
    const when = (at[c.trick] ??= { n: 0, right: 0 });
    when.n++;
    if (c.right) when.right++;
    if (rows[c.target]!.bid !== noted[c.target]) {
      bluffs.called++;
      if (c.right) bluffs.caught++;
      else if (c.bid === noted[c.target]) bluffs.fooled++;
    }
    const by = who(c.by) === 0 ? firstCalls : restCalls;
    by.n++;
    if (c.right) {
      right++;
      by.right++;
      add(stakeOfRight, c.stake);
      if (size - c.trick + 1 > size / 2) early++;
    }
  }
  let swing = 0;
  for (let s = 0; s < seats; s++) {
    const row = rows[s]!;
    const kind = row.bid === noted[s] ? kinds.plain : kinds.odd;
    kind.n++;
    if (row.made) kind.made++;
    if (list.some((c) => c.target === s && c.right)) kind.caught++;
    if (list.some((c) => c.target === s)) kind.named++;
    add(kind.points, scores[s]!);
    swing += Math.abs(row.calling);
    totals[who(s)]! += scores[s]!;
    if (who(s) === 0) {
      firstBids.n++;
      if (row.bid !== noted[s]) firstBids.odd++;
      add(firstPoints, scores[s]!);
    } else add(restPoints, scores[s]!);
  }
  add(moved, swing);
  const firstSeat = (seats - (h % seats)) % seats;
  let others = 0;
  for (let s = 0; s < seats; s++) if (s !== firstSeat) others += scores[s]!;
  add(first, scores[firstSeat]! - others / (seats - 1));
  leads.push(Math.round(100 * (scores[firstSeat]! - others / (seats - 1))) / 100);
  // Did the calls change who won the hand?
  const top = (xs: readonly number[]): number => xs.indexOf(Math.max(...xs));
  if (top(scores as readonly number[]) !== top(rows.map((r) => r.bidPoints))) decided++;
  match = finalizeHand(def, hand, match);
  if ((h + 1) % MATCH === 0) {
    matches++;
    const best = Math.max(...totals);
    const tied = totals.filter((t) => t === best).length;
    if (totals[0] === best) firstWins += 1 / tied;
    totals.fill(0);
  }
}

// ─── The report ─────────────────────────────────────────────────────────────

const pct = (x: number): string => `${(100 * x).toFixed(0)} %`;
const share = (k: number, n: number): string => {
  const [p, lo, hi] = wilson(k, n);
  return `${pct(p)} [${(100 * lo).toFixed(0)}, ${(100 * hi).toFixed(0)}] of ${n}`;
};
const pm = (t: Tally): string => `${mean(t).toFixed(2)} ± ${half(t).toFixed(2)}`;
const out = {
  rule: ruleName,
  table,
  hands,
  seed,
  seats,
  ...(table === 'habit' ? { q } : {}),
  ...(table === 'probe' ? { probe: { cheap: probeStyle.cheap, stray: probeStyle.stray, margin: probeStyle.margin } } : {}),
  callsAHand: calls / hands,
  callsRight: wilson(right, calls),
  earlyCatchesAHand: early / hands,
  stakeOfRightCall: mean(stakeOfRight),
  pointsMovedAHand: mean(moved),
  callsChangedWinner: wilson(decided, hands),
  oddShare: wilson(kinds.odd.n, kinds.odd.n + kinds.plain.n),
  plain: { n: kinds.plain.n, made: wilson(kinds.plain.made, kinds.plain.n), caught: wilson(kinds.plain.caught, kinds.plain.n), points: [mean(kinds.plain.points), half(kinds.plain.points)] },
  odd: { n: kinds.odd.n, made: wilson(kinds.odd.made, kinds.odd.n), caught: wilson(kinds.odd.caught, kinds.odd.n), points: [mean(kinds.odd.points), half(kinds.odd.points)] },
  bluffs,
  callsAt: at.map((x, trick) => ({ trick, ...x })).filter((x) => x.n > 0),
  wrongCallsTaken: { plain: (kinds.plain.named - kinds.plain.caught) / Math.max(1, kinds.plain.n), odd: (kinds.odd.named - kinds.odd.caught) / Math.max(1, kinds.odd.n) },
  first: { lead: [mean(first), half(first)], points: [mean(firstPoints), half(firstPoints)], rest: [mean(restPoints), half(restPoints)], matches, wins: wilson(firstWins, matches), calls: firstCalls, odd: firstBids },
  leads,
  seconds: Math.round((Date.now() - started) / 1000),
};
if (process.argv.includes('--json')) console.log(JSON.stringify(out));
else {
  console.log(`Under the Rose, rule "${ruleName}", table "${table}", ${hands} hands at ${seats} seats, seed ${seed} (${out.seconds} s)`);
  console.log(`  calls a hand ${out.callsAHand.toFixed(2)}, right ${share(right, calls)}; right calls with over half the hand to play: ${out.earlyCatchesAHand.toFixed(2)} a hand; a right call's stake ${out.stakeOfRightCall.toFixed(1)}`);
  console.log(`  points the calls move a hand ${pm(moved)}; the calls changed the hand's winner ${share(decided, hands)}`);
  console.log(`  odd bids ${share(kinds.odd.n, kinds.odd.n + kinds.plain.n)}`);
  console.log(`  calls on an odd bid ${bluffs.called}: caught ${bluffs.caught}, fooled into naming the plain number ${bluffs.fooled}`);
  console.log(`  calls by trick: ${out.callsAt.map((x) => `${x.trick}: ${x.n} (${pct(x.right / x.n)})`).join(', ')}`);
  for (const [name, k] of Object.entries(kinds)) console.log(`  ${name.padEnd(5)} made ${share(k.made, k.n)}; caught ${share(k.caught, k.n)}; points a hand ${pm(k.points)}`);
  console.log(`  the first player (${players[0]!.id}): ${pm(firstPoints)} a hand, the others ${pm(restPoints)}; lead ${pm(first)}; wins ${share(Math.round(firstWins), matches)} matches of ${MATCH} hands (even is ${pct(1 / seats)})`);
  console.log(`  its calls ${firstCalls.n} (right ${pct(firstCalls.right / Math.max(1, firstCalls.n))}), its odd bids ${pct(firstBids.odd / Math.max(1, firstBids.n))}`);
}
