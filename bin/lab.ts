// The Playtest Lab CLI (src/sim/lab.ts): game-health numbers per game.
//
//   npm run lab                          # every game, default sample sizes, Markdown to stdout
//   npm run lab -- hearts euchre         # just these games
//   npm run lab -- --quick               # small samples (~10x faster; wide intervals)
//   npm run lab -- --strategist          # add the Strategist (40 iterations) to the skill ladder
//   npm run lab -- --json lab.json       # also write every report as JSON
//   npm run lab -- --write-baseline      # record lab/baselines/<game>.json
//   npm run lab -- euchre --rule=dealersPartnerPasses   # a house rule on (`--rule=id=off`: off)
//   npm run lab -- --check               # compare with lab/baselines; exit 1 when a metric
//                                        # moved by more than 3 combined standard errors
//
// The reports are pure functions of the code and the options, so an unchanged
// tree reproduces its baseline exactly and `--check` flags only real change.
// A rule or bot change that is MEANT to move a metric re-records with
// `--write-baseline` and says why in the CHANGELOG.

import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GAMES } from '../src/games/index.js';
import { atSeats } from '../src/core/types.js';
import { forecasterBot, makeStrategistBot, randomBot, tacticianBot } from '../src/bots/index.js';
import { prepareBots, type BotStrategy } from '../src/bots/types.js';
import { compareReports, renderReport, runLab, type LabOptions, type LabReport } from '../src/sim/lab.js';
import { houseRuleArgs, withHouseRules } from '../src/sim/runner.js';

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const valueOf = (name: string): string | undefined => {
  const i = args.findIndex((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (i < 0) return undefined;
  const a = args[i]!;
  return a.includes('=') ? a.slice(a.indexOf('=') + 1) : args[i + 1];
};
const consumed = new Set<string>();
for (const name of ['json', 'matches', 'seed']) {
  const i = args.findIndex((a) => a === `--${name}`);
  if (i >= 0 && args[i + 1]) consumed.add(args[i + 1]!);
}
const gameArgs = args.filter((a) => !a.startsWith('--') && !consumed.has(a));
const unknown = gameArgs.filter((g) => !(g in GAMES));
if (unknown.length) {
  console.error(`Unknown game(s): ${unknown.join(', ')}. Known: ${Object.keys(GAMES).join(', ')}`);
  process.exit(2);
}
const rules = houseRuleArgs(args);
// A --rule applies to the games that declare it; naming one no game here has is an error.
for (const id of Object.keys(rules)) {
  const picked = gameArgs.length ? gameArgs : Object.keys(GAMES);
  if (!picked.some((g) => GAMES[g as keyof typeof GAMES]!.houseRules?.some((r) => r.id === id))) {
    console.error(`No selected game has the house rule "${id}".`);
    process.exit(2);
  }
}
// --seats=N: the games at a table of N (those that offer it). Baselines are kept per size: lab/baselines/<game>-<N>p.json.
const seats = valueOf('seats') !== undefined ? Number(valueOf('seats')) : undefined;
const labId = (def: { readonly id: string }): string => (seats !== undefined && seats !== 4 ? `${def.id}-${seats}p` : def.id);
const games = (gameArgs.length ? gameArgs : Object.keys(GAMES)).map((id) => {
  const def = atSeats(GAMES[id as keyof typeof GAMES]!, seats);
  if (seats !== undefined && (def.seatCount ?? 4) !== seats) {
    console.error(`${id} is not played at a table of ${seats}.`);
    process.exit(2);
  }
  const mine = Object.fromEntries(Object.entries(rules).filter(([r]) => def.houseRules?.some((h) => h.id === r)));
  return withHouseRules(def, mine);
});

const quick = flag('quick');
const options: LabOptions = {
  matches: Number(valueOf('matches') ?? (quick ? 12 : 60)),
  skillHands: quick ? 60 : 240,
  luckDeals: quick ? 30 : 120,
  seed: Number(valueOf('seed') ?? 1),
};
const ladder: BotStrategy[] = [randomBot, tacticianBot, forecasterBot];
if (flag('strategist')) ladder.push(makeStrategistBot({ iterations: 40 }));

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const baselineDir = join(root, 'lab', 'baselines');
const baselinePath = (id: string) => join(baselineDir, `${id}.json`);

const reports: LabReport[] = [];
let drifted = 0;
for (const def of games) {
  await prepareBots([...ladder, tacticianBot], def);
  const report = runLab(def, { field: tacticianBot, ladder }, options);
  reports.push(report);
  console.log(renderReport(report));
  if (flag('write-baseline')) {
    mkdirSync(baselineDir, { recursive: true });
    const { wallMs: _wallMs, ...stable } = report;
    writeFileSync(baselinePath(labId(def)), JSON.stringify(stable, null, 2) + '\n');
    console.log(`Recorded ${baselinePath(labId(def))}\n`);
  }
  if (flag('check')) {
    if (!existsSync(baselinePath(labId(def)))) {
      console.log(`No baseline for ${def.id} (run with --write-baseline).\n`);
      drifted++;
      continue;
    }
    const baseline = JSON.parse(readFileSync(baselinePath(labId(def)), 'utf8')) as LabReport;
    if (JSON.stringify(baseline.options) !== JSON.stringify(report.options) || baseline.skill.length !== report.skill.length) {
      console.log(`Baseline for ${def.id} was recorded with other options or another ladder; re-run with the same flags.\n`);
      drifted++;
      continue;
    }
    const deltas = compareReports(baseline, report);
    if (deltas.length === 0) console.log(`${def.id}: matches its baseline.\n`);
    else {
      drifted++;
      console.log(`${def.id}: ${deltas.length} metric(s) moved beyond 3 standard errors:`);
      for (const d of deltas) console.log(`  - ${d.metric}: ${d.baseline.toFixed(3)} → ${d.current.toFixed(3)} (z ${d.z === Infinity ? '∞' : d.z.toFixed(1)})`);
      console.log('');
    }
  }
}

const jsonPath = valueOf('json');
if (jsonPath) writeFileSync(jsonPath, JSON.stringify(reports, null, 2) + '\n');
if (flag('check') && drifted > 0) process.exit(1);
