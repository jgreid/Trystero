// The version, in one command. A release names its number in a dozen places
// (two package.json files, two lockfiles at two entries each, the deploy
// commands in the protocol spec, the runbook's tag and healthz examples, the
// tester kit, the roadmap's first line, the changelog heading). Done by hand,
// one was missed more than once: 4.3.1 shipped with a lockfile still at 4.3.0,
// which `npm ci` then rewrote on every machine.
//
//   npm run bump -- 4.5.0            set every location, and turn the changelog's
//   npm run bump -- minor            "Unreleased" into "4.5.0 — <today>"
//   npm run bump -- patch --dry-run  say what would change, write nothing
//   npm run bump -- 4.5.0 --date=2026-12-20
//   npm run version:check            every location agrees with package.json
//                                    (part of `npm run check`)
//
// LOCATIONS is the whole list. A new place that states the current version is
// added there, and the check then holds it to package.json for good. After a
// bump the script also looks through the tracked files for the old number and
// names any it did not expect, so a place nobody listed is seen at the next
// release instead of three releases later.
//
// It writes files and nothing else: no commit, no tag. The tag is the
// production deploy (docs/RUNBOOK.md), and that stays a person's decision.
//
//   node bin/bump-version.ts …       (Node strips the types itself)

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const SEMVER = String.raw`\d+\.\d+\.\d+`;
const SEMVER_RE = new RegExp(`^${SEMVER}$`);

/** One way a file states the current version. Group 1 of `pattern` is the number. */
export interface VersionSpot {
  readonly what: string;
  /** Global, with exactly one capture group: the version. */
  readonly pattern: RegExp;
  /** How many times the file must say it. */
  readonly count: number;
}

export interface VersionLocation {
  readonly file: string;
  readonly spots: readonly VersionSpot[];
}

const spot = (what: string, source: string, count = 1): VersionSpot => ({ what, pattern: new RegExp(source, 'gm'), count });

/** A package.json's own version: the first top-level "version". */
const PACKAGE_VERSION = spot('"version"', `^  "version": "(${SEMVER})"`);
/** A lockfile's second copy: the root package's entry under "packages". */
const LOCK_ROOT_VERSION = spot('packages[""].version', `^    "": \\{\\n      "name": "[^"]+",\\n      "version": "(${SEMVER})"`);

/** Every place that states the current version. The changelog heading is handled apart (releaseChangelog). */
export const LOCATIONS: readonly VersionLocation[] = [
  { file: 'package.json', spots: [PACKAGE_VERSION] },
  { file: 'package-lock.json', spots: [PACKAGE_VERSION, LOCK_ROOT_VERSION] },
  { file: 'worker/package.json', spots: [PACKAGE_VERSION] },
  { file: 'worker/package-lock.json', spots: [PACKAGE_VERSION, LOCK_ROOT_VERSION] },
  { file: 'STAGE3_PROTOCOL.md', spots: [spot('the wrangler deploy commands', `APP_VERSION:(${SEMVER})`, 2)] },
  { file: 'ROADMAP.md', spots: [spot('the first line', `^What is open after (${SEMVER})`)] },
  {
    file: 'docs/RUNBOOK.md',
    spots: [spot('the release tag', `\\bv(${SEMVER})\\b`, 3), spot('the healthz examples', `"version":"(${SEMVER})"`, 2)],
  },
  {
    file: 'docs/TESTING.md',
    spots: [spot('the build line', `"Trystero (${SEMVER}) \\(`), spot('the release tag', `\\bv(${SEMVER})\\b`, 2)],
  },
];

/** Tracked files where an older number is history, not a stale copy. */
const HISTORY = /^(CHANGELOG\.md$|docs\/history\/|lab\/)/;

export type Level = 'major' | 'minor' | 'patch';

/** "4.4.2" + "minor" → "4.5.0"; an explicit version is returned as it is. */
export function nextVersion(current: string, to: string): string {
  if (SEMVER_RE.test(to)) return to;
  const parts = current.split('.').map(Number) as [number, number, number];
  if (to === 'major') return `${parts[0] + 1}.0.0`;
  if (to === 'minor') return `${parts[0]}.${parts[1] + 1}.0`;
  if (to === 'patch') return `${parts[0]}.${parts[1]}.${parts[2] + 1}`;
  throw new Error(`"${to}" is neither a version (4.5.0) nor major, minor or patch`);
}

/** -1, 0 or 1 as `a` is older than, the same as or newer than `b`. */
export function compareVersions(a: string, b: string): number {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return Math.sign(d);
  }
  return 0;
}

/** What is wrong with one file's statement of the version (nothing, when it agrees). */
export function spotProblems(location: VersionLocation, text: string, version: string): string[] {
  const problems: string[] = [];
  for (const s of location.spots) {
    const found = [...text.matchAll(s.pattern)].map((m) => m[1]!);
    if (found.length !== s.count) {
      problems.push(`${location.file}: ${s.what} should state the version ${s.count} time(s), and does ${found.length}`);
    }
    const stale = [...new Set(found.filter((v) => v !== version))];
    if (stale.length > 0) problems.push(`${location.file}: ${s.what} says ${stale.join(', ')}, not ${version}`);
  }
  return problems;
}

/** The file with every listed statement of the version set to `version`. */
export function rewrite(location: VersionLocation, text: string, version: string): string {
  let out = text;
  for (const s of location.spots) {
    out = out.replace(s.pattern, (match: string, found: string) => {
      // Group 1 is the last thing in most patterns and never repeats inside one match.
      const at = match.lastIndexOf(found);
      return match.slice(0, at) + version + match.slice(at + found.length);
    });
  }
  return out;
}

const UNRELEASED = /^## Unreleased[ \t]*$/m;
/**
 * Is `version` written at `at` in `text` as a whole number, not as part of a longer one (4.4.2 in 14.4.21)?
 * Done with string comparison: the version can come from the command line, and never becomes a pattern.
 */
const wholeAt = (text: string, version: string, at: number): boolean =>
  !/[\d.]/.test(text.charAt(at - 1)) && !/[\d.]/.test(text.charAt(at + version.length));

/** Does `text` state `version` as a whole number anywhere? */
export function mentions(text: string, version: string): boolean {
  for (let at = text.indexOf(version); at !== -1; at = text.indexOf(version, at + 1)) {
    if (wholeAt(text, version, at)) return true;
  }
  return false;
}

/** Does the changelog head a section with `version` ("## 4.5.0 — 2026-12-20")? */
const hasHeading = (changelog: string, version: string): boolean =>
  changelog.split('\n').some((line) => line.startsWith(`## ${version}`) && wholeAt(line, version, 3));

/** True when the changelog has entries waiting under "Unreleased". */
export function hasUnreleased(changelog: string): boolean {
  const m = UNRELEASED.exec(changelog);
  if (m === null) return false;
  const rest = changelog.slice(m.index + m[0].length);
  const next = rest.search(/^## /m);
  return (next === -1 ? rest : rest.slice(0, next)).trim() !== '';
}

/**
 * The changelog for a release: "## Unreleased" becomes "## <version> — <date>".
 * An empty Unreleased heading is dropped; a changelog that already has the
 * version's heading is left alone (the bump is being run again).
 */
export function releaseChangelog(changelog: string, version: string, date: string): string {
  if (hasHeading(changelog, version)) return changelog;
  const m = UNRELEASED.exec(changelog);
  if (m === null) throw new Error(`CHANGELOG.md has no "## Unreleased" section to release as ${version}`);
  if (!hasUnreleased(changelog)) throw new Error(`CHANGELOG.md has nothing under "## Unreleased": ${version} would be an empty release`);
  return changelog.replace(UNRELEASED, `## ${version} — ${date}`);
}

/** The changelog must head a section with the version: a release without its record is half a release. */
export function changelogProblems(changelog: string, version: string): string[] {
  return hasHeading(changelog, version) ? [] : [`CHANGELOG.md has no "## ${version}" section`];
}

interface Files {
  read(rel: string): string;
  write(rel: string, text: string): void;
}

/** Every disagreement with `version` across LOCATIONS and the changelog. */
export function checkAll(files: Pick<Files, 'read'>, version: string): string[] {
  return [
    ...LOCATIONS.flatMap((l) => spotProblems(l, files.read(l.file), version)),
    ...changelogProblems(files.read('CHANGELOG.md'), version),
  ];
}

/** Set every location and release the changelog. Returns the files that changed. */
export function bumpAll(files: Files, version: string, date: string, dryRun = false): string[] {
  const changed: string[] = [];
  const put = (rel: string, before: string, after: string): void => {
    if (after === before) return;
    changed.push(rel);
    if (!dryRun) files.write(rel, after);
  };
  // The changelog first: it is the one step that can refuse, and it should refuse before anything is written.
  const changelog = files.read('CHANGELOG.md');
  const released = releaseChangelog(changelog, version, date);
  for (const l of LOCATIONS) {
    const before = files.read(l.file);
    put(l.file, before, rewrite(l, before, version));
  }
  put('CHANGELOG.md', changelog, released);
  return changed;
}

/** Lines of tracked files outside LOCATIONS and the history that still carry `old`. */
export function strays(old: string, grepLines: readonly string[]): string[] {
  return grepLines.filter((line) => {
    const file = line.slice(0, line.indexOf(':'));
    if (HISTORY.test(file)) return false;
    // A lockfile's dependencies have versions of their own; its two entries are held by the check.
    if (file.endsWith('package-lock.json')) return false;
    // A listed file may still mention the old number in passing ("the bots of 4.4.0"): shown, for a person to judge.
    return mentions(line.slice(line.indexOf(':') + 1), old);
  });
}

function main(): void {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const files: Files = {
    read: (rel) => readFileSync(resolve(root, rel), 'utf8'),
    write: (rel, text) => writeFileSync(resolve(root, rel), text),
  };
  const args = process.argv.slice(2);
  const flags = args.filter((a) => a.startsWith('--'));
  const [to] = args.filter((a) => !a.startsWith('--'));
  const current = (JSON.parse(files.read('package.json')) as { version: string }).version;

  if (flags.includes('--check')) {
    const problems = checkAll(files, current);
    if (problems.length > 0) {
      for (const p of problems) console.error(`version: ${p}`);
      console.error(`\n${problems.length} place(s) disagree with package.json (${current}). \`npm run bump -- ${current}\` sets them all.`);
      process.exit(1);
    }
    console.log(`version: ${current} in all ${LOCATIONS.length} files and the changelog.`);
    return;
  }

  if (to === undefined) {
    console.error('usage: npm run bump -- <version | major | minor | patch> [--dry-run] [--date=YYYY-MM-DD]\n       npm run version:check');
    process.exit(2);
  }
  const dryRun = flags.includes('--dry-run');
  const dateFlag = flags.find((f) => f.startsWith('--date='))?.slice('--date='.length);
  const date = dateFlag ?? new Date().toISOString().slice(0, 10);
  let version: string;
  try {
    version = nextVersion(current, to);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`--date=${date} is not YYYY-MM-DD`);
    if (compareVersions(version, current) < 0) throw new Error(`${version} is older than the current ${current}`);
    const changed = bumpAll(files, version, date, dryRun);
    console.log(`${dryRun ? 'would set' : 'set'} ${current} → ${version} in ${changed.length} file(s):`);
    for (const f of changed) console.log(`  ${f}`);
  } catch (e) {
    console.error(`bump: ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
  if (dryRun) return;

  const problems = checkAll(files, version);
  for (const p of problems) console.error(`version: ${p}`);

  if (version !== current) {
    let grep = '';
    try {
      grep = execFileSync('git', ['grep', '-n', '-I', '-F', current], { cwd: root, encoding: 'utf8' });
    } catch {
      /* git grep exits 1 when nothing matches: the good case */
    }
    const left = strays(current, grep.split('\n').filter(Boolean));
    if (left.length > 0) {
      console.log(`\n${current} is still written here. History is fine; a stale copy belongs in LOCATIONS (bin/bump-version.ts):`);
      for (const line of left) console.log(`  ${line.length > 160 ? `${line.slice(0, 160)}…` : line}`);
    }
  }
  if (problems.length > 0) process.exit(1);
  console.log(
    `\nNext: give the changelog's "${version}" section its one-line summary, \`npm run check\`, commit, merge.` +
      `\nThen the tag is the production deploy: git tag v${version} && git push origin v${version}`,
  );
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
