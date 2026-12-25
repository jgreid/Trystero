// The rule experiment CLI (src/sim/experiment.ts): play a game under several
// rules on the same deals and say which differences are real.
//
//   npm run experiment -- black-maria-moon                 # a spec in bench/experiments/
//   npm run experiment -- bench/experiments/my-test.ts     # or a path to one
//   npm run experiment -- black-maria-moon --quick         # 40 deals a seed: a smoke run, wide intervals
//   --deals=200      deals on each seed (the same deals under every rule)
//   --seeds=2        independent seeds; a difference must show on each
//   --seed=1         base seed
//   --only=a,b       only these variants (the baseline always plays)
//   --jobs=4         processes (default: every core)
//   --json <file>    also write the report as JSON
//   --log "note"     append the report and the note to lab/rule-experiments.md (append-only)
//
// A spec is a module whose default export is an `ExperimentSpec`: the hunch,
// the variants (each a whole GameDef), the tables that play them, the things
// to count and, when the bots have habits that a rule could change, the habits
// to try. See bench/experiments/ for two.

import { appendFileSync, existsSync, writeFileSync } from 'node:fs';
import { execFileSync, fork } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import '../src/bots/allBotKits.js';
import { renderExperiment, runExperiment, runJob, type ExperimentSpec, type Job, type JobResult, type JobRunner } from '../src/sim/experiment.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const valued = new Set(['deals', 'seeds', 'seed', 'only', 'jobs', 'json', 'log']);
const valueOf = (name: string): string | undefined => {
  const i = args.findIndex((a) => a === `--${name}` || a.startsWith(`--${name}=`));
  if (i < 0) return undefined;
  const a = args[i]!;
  return a.includes('=') ? a.slice(a.indexOf('=') + 1) : args[i + 1];
};
const flag = (name: string): boolean => args.includes(`--${name}`);
const usage = (msg: string): never => {
  console.error(`${msg}\nUsage: npm run experiment -- <spec id or path> [--deals=200] [--seeds=2] [--only=a,b] [--jobs=N] [--json file] [--log "note"]`);
  process.exit(2);
};
const positional = args.filter((a, i) => {
  if (a.startsWith('--')) return false;
  const prev = args[i - 1];
  return !(prev?.startsWith('--') && !prev.includes('=') && valued.has(prev.slice(2)));
});

async function loadSpec(nameOrPath: string): Promise<{ readonly spec: ExperimentSpec; readonly path: string }> {
  const candidates = [resolve(nameOrPath), join(root, 'bench', 'experiments', `${nameOrPath}.ts`)];
  const path = candidates.find((p) => existsSync(p)) ?? usage(`No experiment "${nameOrPath}" (looked in bench/experiments/).`);
  const mod = (await import(pathToFileURL(path).href)) as { default?: ExperimentSpec };
  if (!mod.default?.variants) usage(`${path} has no default export that is an ExperimentSpec.`);
  return { spec: mod.default!, path };
}

type WorkerReply = { readonly ok?: JobResult; readonly error?: string };

/** Child-process side: answer jobs until the parent disconnects. */
function serve(spec: ExperimentSpec): void {
  process.on('message', (job: Job) => {
    runJob(spec, job).then(
      (ok) => process.send!({ ok } satisfies WorkerReply),
      (err: unknown) => process.send!({ error: err instanceof Error ? (err.stack ?? err.message) : String(err) } satisfies WorkerReply),
    );
  });
}

/** Spread jobs over `parallel` child processes, each loading the same spec. */
const pool =
  (specPath: string, parallel: number, total: { done: number }): JobRunner =>
  async (jobs) => {
    const queue = [...jobs];
    const results: JobResult[] = [];
    const workers = Array.from({ length: Math.min(parallel, jobs.length) }, () =>
      new Promise<void>((done, fail) => {
        const child = fork(fileURLToPath(import.meta.url), ['--experiment-worker', specPath], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
        const next = (): void => {
          const job = queue.shift();
          if (job) child.send(job);
          else {
            child.disconnect();
            done();
          }
        };
        child.on('message', (msg: WorkerReply) => {
          if (msg.error !== undefined || !msg.ok) {
            child.kill();
            fail(new Error(`experiment worker failed: ${msg.error ?? 'no result'}`));
            return;
          }
          results.push(msg.ok);
          total.done += msg.ok.rows.length;
          if (process.stderr.isTTY) process.stderr.write(`\r  ${total.done} deals played`);
          next();
        });
        child.on('exit', (code) => {
          if (code !== 0 && code !== null) fail(new Error(`experiment worker exited with code ${code}`));
        });
        next();
      }),
    );
    await Promise.all(workers);
    return results;
  };

async function main(): Promise<void> {
  if (flag('experiment-worker')) {
    const { spec } = await loadSpec(positional[0] ?? usage('worker: no spec'));
    serve(spec);
    return;
  }
  const { spec, path } = await loadSpec(positional[0] ?? usage('Name an experiment.'));
  const quick = flag('quick');
  const parallel = Math.max(1, Number(valueOf('jobs') ?? availableParallelism()));
  const only = valueOf('only')?.split(',').filter(Boolean);
  const options = {
    deals: Number(valueOf('deals') ?? (quick ? 40 : 200)),
    seeds: Number(valueOf('seeds') ?? 2),
    seed: Number(valueOf('seed') ?? 1),
    ...(only ? { only } : {}),
  };
  const total = { done: 0 };
  const report = await runExperiment(spec, options, parallel > 1 ? pool(path, parallel, total) : undefined);
  if (process.stderr.isTTY) process.stderr.write('\r');
  const page = renderExperiment(report, spec);
  console.log(page);
  console.log(`(${(report.wallMs / 1000).toFixed(0)} s on ${parallel} process${parallel === 1 ? '' : 'es'})`);

  const jsonPath = valueOf('json');
  if (jsonPath) writeFileSync(jsonPath, JSON.stringify(report, null, 2) + '\n');

  const note = valueOf('log');
  if (note !== undefined) {
    let sha = 'unknown';
    try {
      sha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    } catch {
      // Not a checkout: the entry says so.
    }
    const date = new Date().toISOString().slice(0, 10);
    const command = `npm run experiment -- ${args.filter((a, i) => a !== '--log' && args[i - 1] !== '--log' && !a.startsWith('--log=')).join(' ')}`;
    const entry = `\n---\n\n${page.replace(/^## /, `## ${date} · \`${sha}\` · `)}\nNote: ${note}\n\nRun: \`${command}\`\n`;
    appendFileSync(join(root, 'lab', 'rule-experiments.md'), entry);
    console.log('Logged to lab/rule-experiments.md');
  }
}

await main();
