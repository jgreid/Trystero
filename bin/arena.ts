// The Bot Arena CLI (src/sim/arena.ts): is a candidate bot better than a baseline?
//
//   npm run arena -- hearts --candidate=forecaster --baseline=tactician
//   npm run arena -- euchre --candidate=tactician --baseline=tactician --baseline-ref=main
//       # the baseline is the `tactician` bot as it is at git ref `main` (checked out in
//       # a temporary worktree): the A/B for "did my change to the Tactician help?"
//   npm run arena -- spades --candidate=strategist --strategist-iterations=40 --max-deals=400
//   npm run arena -- hearts --candidate=forecaster --baseline=tactician --log "why I tried this"
//       # append the verdict to lab/bot-experiments.md, the append-only experiment log
//   --json <file>   also write the report as JSON
//   --seed <n>      base seed (default 1)
//   --rule=<id>     play with a house rule on (`--rule=<id>=off`: off)
//
// Exit code: 0 keep / no difference, 1 revert, 2 usage error.

import { appendFileSync, existsSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { GAMES } from '../src/games/index.js';
import { atSeats } from '../src/core/types.js';
import { BOTS, makeStrategistBot } from '../src/bots/index.js';
import { prepareBots, type BotStrategy } from '../src/bots/types.js';
import { renderArena, runArena, type ArenaReport } from '../src/sim/arena.js';
import { houseRuleArgs, withHouseRules } from '../src/sim/runner.js';

const args = process.argv.slice(2);
const valueOf = (name: string): string | undefined => {
  const i = args.findIndex((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (i < 0) return undefined;
  const a = args[i]!;
  return a.includes('=') ? a.slice(a.indexOf('=') + 1) : args[i + 1];
};
const usage = (msg: string): never => {
  console.error(`${msg}\nUsage: npm run arena -- <game> --candidate=<bot> [--baseline=<bot>] [--baseline-ref=<git ref>]`);
  console.error(`Games: ${Object.keys(GAMES).join(', ')}\nBots: ${Object.keys(BOTS).join(', ')}`);
  process.exit(2);
};

const valued = new Set(['seats', 'candidate', 'baseline', 'baseline-ref', 'json', 'seed', 'max-deals', 'log', 'strategist-iterations']);
const positional = args.filter((a, i) => {
  if (a.startsWith('--')) return false;
  const prev = args[i - 1];
  return !(prev?.startsWith('--') && !prev.includes('=') && valued.has(prev.slice(2)));
});
const gameId = positional[0] ?? usage('Name a game.');
// --seats=N: the game at a table of N players.
const seatsArg = valueOf('seats');
const sized = atSeats(GAMES[gameId as keyof typeof GAMES] ?? usage(`Unknown game: ${gameId}`), seatsArg !== undefined ? Number(seatsArg) : undefined);
if (seatsArg !== undefined && (sized.seatCount ?? 4) !== Number(seatsArg)) usage(`${gameId} is not played at a table of ${seatsArg}.`);
const def = withHouseRules(sized, houseRuleArgs(args));

const iterations = Number(valueOf('strategist-iterations') ?? 0);
const pick = (registry: Readonly<Record<string, BotStrategy>>, id: string, where: string): BotStrategy => {
  if (id === 'strategist' && iterations > 0 && registry === BOTS) return makeStrategistBot({ iterations });
  return registry[id] ?? usage(`Unknown bot "${id}" ${where}`);
};

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const candidateId = valueOf('candidate') ?? usage('Name a --candidate.');
const baselineId = valueOf('baseline') ?? candidateId;
const ref = valueOf('baseline-ref');
const candidate = pick(BOTS, candidateId, 'in this tree');

let worktree: string | undefined;
let baseline: BotStrategy;
if (ref) {
  // The baseline bot as it was at `ref`: a detached worktree, its bot registry
  // imported directly. Game state is plain data, so a bot from another commit
  // plays the current engine's hands as long as HandState is compatible.
  worktree = mkdtempSync(join(tmpdir(), 'trystero-arena-'));
  execFileSync('git', ['worktree', 'add', '--detach', worktree, ref], { cwd: root, stdio: 'ignore' });
  symlinkSync(join(root, 'node_modules'), join(worktree, 'node_modules'));
  const mod = (await import(pathToFileURL(join(worktree, 'src', 'bots', 'index.ts')).href)) as {
    BOTS: Readonly<Record<string, BotStrategy>>;
  };
  baseline = pick(mod.BOTS, baselineId, `at ${ref}`);
} else {
  if (baselineId === candidateId) usage('Candidate and baseline are the same bot: give --baseline or --baseline-ref.');
  baseline = pick(BOTS, baselineId, 'in this tree');
}

let report: ArenaReport;
try {
  await prepareBots([candidate, baseline], def);
  report = runArena(def, candidate, baseline, {
    seed: Number(valueOf('seed') ?? 1),
    maxDeals: Number(valueOf('max-deals') ?? 1000),
    onBatch: (deals, e) =>
      process.stderr.write(`  ${deals} deals: ${e.mean >= 0 ? '+' : ''}${e.mean.toFixed(4)} ± ${(3 * e.se).toFixed(4)}\r`),
  });
} finally {
  if (worktree) {
    execFileSync('git', ['worktree', 'remove', '--force', worktree], { cwd: root, stdio: 'ignore' });
    if (existsSync(worktree)) rmSync(worktree, { recursive: true, force: true });
  }
}
if (ref) report = { ...report, baseline: `${baselineId}@${ref}` };
process.stderr.write('\n');
console.log(renderArena(report));

const jsonPath = valueOf('json');
if (jsonPath) writeFileSync(jsonPath, JSON.stringify(report, null, 2) + '\n');

const note = valueOf('log');
if (note !== undefined) {
  const head = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root }).toString().trim();
  const day = new Date().toISOString().slice(0, 10);
  const s = report.score;
  appendFileSync(
    join(root, 'lab', 'bot-experiments.md'),
    `\n- ${day} · \`${head}\` · **${report.game}** ${report.candidate} vs ${report.baseline} → **${report.verdict}** ` +
      `(score ${s.mean >= 0 ? '+' : ''}${s.mean.toFixed(4)} ± ${(report.z * s.se).toFixed(4)}, ${report.deals} deals). ${note}\n`,
  );
  console.log('Logged to lab/bot-experiments.md');
}
process.exit(report.verdict === 'revert' ? 1 : 0);
