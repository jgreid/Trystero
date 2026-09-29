// Flake tally for the nightly e2e repeat (V3_RELEASE_READINESS gate 1.4).
//
// `.github/workflows/e2e-repeat.yml` runs every Playwright test N times with
// no retries and writes a JSON report. This script turns that report into
// one table — test, project, runs, failures — so the flake rate is a number
// on the job summary and in the tracking issue, instead of a surprise on a
// merge to `main` where `failOnFlakyTests` turns one bad retry into a red
// run.
//
// Usage:
//   tsx bin/e2e-flake-report.ts <report.json>          # Markdown table
//   tsx bin/e2e-flake-report.ts <report.json> --json   # { runs, failed, flakyTests, rows }
//
// Exits 0 whether or not anything flaked (the tally is the output, not the
// verdict); exits 1 only when the report is missing or unreadable, since
// that means the run itself broke.

import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** The parts of Playwright's JSON reporter output this script reads. */
export interface PlaywrightReport {
  readonly suites?: readonly PlaywrightSuite[];
}

export interface PlaywrightSuite {
  readonly title: string;
  readonly file?: string;
  readonly specs?: readonly PlaywrightSpec[];
  readonly suites?: readonly PlaywrightSuite[];
}

export interface PlaywrightSpec {
  readonly title: string;
  readonly file?: string;
  readonly tests?: readonly PlaywrightTest[];
}

export interface PlaywrightTest {
  readonly projectName?: string;
  readonly results?: readonly PlaywrightResult[];
}

export interface PlaywrightResult {
  readonly status: 'passed' | 'failed' | 'timedOut' | 'skipped' | 'interrupted';
}

export interface FlakeRow {
  /** `file › title`, the spec as the list reporter prints it. */
  readonly test: string;
  readonly project: string;
  /** Attempts that ran (skipped ones are not counted). */
  readonly runs: number;
  /** Attempts that did not pass. */
  readonly failed: number;
}

export interface FlakeSummary {
  readonly runs: number;
  readonly failed: number;
  /** Rows with at least one failure, i.e. tests that did not pass every time. */
  readonly flakyTests: number;
  readonly rows: readonly FlakeRow[];
}

/**
 * One row per (spec, project): every attempt of every repetition counted,
 * skipped attempts left out. Rows are sorted by failures (most first), then
 * by name, so the table leads with what needs looking at.
 */
export function tallyRuns(report: PlaywrightReport): FlakeRow[] {
  const acc = new Map<string, { test: string; project: string; runs: number; failed: number }>();
  const visit = (suite: PlaywrightSuite, file: string | undefined): void => {
    const suiteFile = suite.file ?? file;
    for (const spec of suite.specs ?? []) {
      const specFile = spec.file ?? suiteFile;
      const test = specFile ? `${specFile} › ${spec.title}` : spec.title;
      for (const t of spec.tests ?? []) {
        const project = t.projectName ?? '';
        const key = `${project}\u0000${test}`;
        const row = acc.get(key) ?? { test, project, runs: 0, failed: 0 };
        for (const r of t.results ?? []) {
          if (r.status === 'skipped') continue;
          row.runs += 1;
          if (r.status !== 'passed') row.failed += 1;
        }
        acc.set(key, row);
      }
    }
    for (const child of suite.suites ?? []) visit(child, suiteFile);
  };
  for (const suite of report.suites ?? []) visit(suite, undefined);
  return [...acc.values()]
    .filter((r) => r.runs > 0)
    .sort((a, b) => b.failed - a.failed || a.project.localeCompare(b.project) || a.test.localeCompare(b.test));
}

export function summarize(rows: readonly FlakeRow[]): FlakeSummary {
  let runs = 0;
  let failed = 0;
  let flakyTests = 0;
  for (const r of rows) {
    runs += r.runs;
    failed += r.failed;
    if (r.failed > 0) flakyTests += 1;
  }
  return { runs, failed, flakyTests, rows };
}

/** The job-summary Markdown: a one-line verdict, then the rows that failed (or the whole table when none did). */
export function renderMarkdown(summary: FlakeSummary): string {
  const { runs, failed, flakyTests, rows } = summary;
  const rate = runs === 0 ? 'n/a' : `${((100 * failed) / runs).toFixed(1)}%`;
  const lines: string[] = [];
  lines.push('## e2e repeat: flake tally');
  lines.push('');
  if (rows.length === 0) {
    lines.push('No test attempts were recorded.');
    return lines.join('\n') + '\n';
  }
  lines.push(
    failed === 0
      ? `**${rows.length} tests × ${runs / rows.length} runs: no failures.**`
      : `**${failed} of ${runs} attempts failed (${rate}) across ${flakyTests} of ${rows.length} tests.**`,
  );
  lines.push('');
  lines.push('| Test | Project | Runs | Failed |');
  lines.push('|---|---|---:|---:|');
  const shown = failed === 0 ? rows : rows.filter((r) => r.failed > 0);
  for (const r of shown) lines.push(`| ${escapeCell(r.test)} | ${r.project} | ${r.runs} | ${r.failed} |`);
  return lines.join('\n') + '\n';
}

function escapeCell(s: string): string {
  return s.replace(/\|/g, '\\|');
}

function main(): void {
  const [path, flag] = process.argv.slice(2);
  if (!path) {
    console.error('usage: e2e-flake-report <playwright-report.json> [--json]');
    process.exit(1);
  }
  let report: PlaywrightReport;
  try {
    report = JSON.parse(readFileSync(path, 'utf8')) as PlaywrightReport;
  } catch (err) {
    console.error(`e2e-flake-report: cannot read ${path}: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
  const summary = summarize(tallyRuns(report));
  process.stdout.write(flag === '--json' ? JSON.stringify(summary) + '\n' : renderMarkdown(summary));
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) main();
