// The provenance screen: is everything in the repository that is not ours
// accounted for? Three checks, none of which needs `npm install`:
//
//   1. Licences. Every package in both lockfiles carries a licence we accept.
//      A package the app ships (not `dev` in the root lockfile) must be
//      permissive; a build or test tool may also be weak copyleft (MPL, LGPL),
//      because it runs on a developer's machine and is never distributed.
//      Anything else (GPL, AGPL, "UNLICENSED", no licence field) fails until a
//      person has read it and added it to EXCEPTIONS with the reason.
//   2. Shipped packages are credited: each of package.json's `dependencies`
//      is named in THIRD_PARTY_NOTICES.md.
//   3. Assets and fonts are credited. Every tracked image, font, sound or
//      other binary is named by path in THIRD_PARTY_NOTICES.md, and so is
//      every family asked of Google Fonts. An asset added without saying
//      where it came from is the usual way someone else's work gets in.
//
//   node bin/check-provenance.ts        (Node strips the types itself)
//   npm run provenance:check
//
// CI runs it in the `screen` job (ci.yml) beside the secret scan. It does not
// judge rules text or names: THIRD_PARTY_NOTICES.md "Games and rules" is kept
// by hand, and CONTRIBUTING.md says what a new game owes it.

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

/** Licences that ask for a notice at most. Fine anywhere. */
export const PERMISSIVE: ReadonlySet<string> = new Set([
  'MIT', 'MIT-0', 'ISC', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD',
  'BlueOak-1.0.0', 'CC0-1.0', 'CC-BY-4.0', 'Unlicense', 'Zlib',
]);

/** Weak copyleft: fine for a tool we run, not for code we ship. */
export const TOOLING_ONLY: ReadonlySet<string> = new Set([
  'MPL-2.0', 'LGPL-2.1-or-later', 'LGPL-3.0-or-later',
]);

/**
 * Packages a person has read and accepted although the rule above refuses
 * them: the lockfile key (`node_modules/…`) and why. Empty is the goal.
 */
export const EXCEPTIONS: Readonly<Record<string, string>> = {};

/** File types that are somebody's work rather than our source text. */
const ASSET = /\.(png|jpe?g|gif|webp|avif|svg|ico|bmp|woff2?|ttf|otf|eot|mp3|ogg|wav|flac|m4a|mp4|webm|mov|pdf|wasm|zip)$/i;

export interface LockPackage {
  readonly license?: unknown;
  readonly dev?: boolean;
  readonly devOptional?: boolean;
  readonly link?: boolean;
}

/**
 * Whether an SPDX expression is acceptable. "A OR B" needs one side, "A AND
 * B" needs both; the lockfiles hold nothing more nested than that.
 */
export function licenceAllowed(expression: string, shipped: boolean): boolean {
  const ok = (id: string): boolean => PERMISSIVE.has(id) || (!shipped && TOOLING_ONLY.has(id));
  const flat = expression.replace(/[()]/g, ' ').trim();
  if (flat === '') return false;
  return flat.split(/\s+OR\s+/).some((alt) => alt.split(/\s+AND\s+/).every((id) => ok(id.trim())));
}

/** The licence problems in one lockfile's `packages`, one line each. */
export function licenceProblems(
  packages: Readonly<Record<string, LockPackage>>,
  opts: { readonly lockfile: string; readonly allShipped?: boolean; readonly exceptions?: Readonly<Record<string, string>> },
): string[] {
  const exceptions = opts.exceptions ?? EXCEPTIONS;
  const problems: string[] = [];
  for (const [key, pkg] of Object.entries(packages)) {
    if (key === '' || pkg.link === true || key in exceptions) continue;
    const shipped = opts.allShipped === true || !(pkg.dev === true || pkg.devOptional === true);
    const kind = shipped ? 'shipped' : 'tool';
    if (typeof pkg.license !== 'string') {
      problems.push(`${opts.lockfile}: ${key} (${kind}) declares no licence`);
    } else if (!licenceAllowed(pkg.license, shipped)) {
      problems.push(`${opts.lockfile}: ${key} (${kind}) is ${pkg.license}`);
    }
  }
  return problems;
}

/** Tracked files that are assets and are not named by path in the notices. */
export function uncreditedAssets(files: readonly string[], notices: string): string[] {
  return files.filter((f) => ASSET.test(f) && !notices.includes(f));
}

/** The families a text asks of Google Fonts ("Big+Shoulders+Display" → "Big Shoulders Display"). */
export function googleFontFamilies(text: string): string[] {
  const families = new Set<string>();
  for (const url of text.match(/fonts\.googleapis\.com\/css2?\?[^"'\s)<>]+/g) ?? []) {
    for (const m of url.matchAll(/family=([^:&]+)/g)) families.add(decodeURIComponent(m[1]!.replace(/\+/g, ' ')));
  }
  return [...families].sort();
}

/** Names that the notices never mention. */
export function unnamed(names: readonly string[], notices: string): string[] {
  return names.filter((n) => !notices.includes(n));
}

function main(): void {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const read = (rel: string): string => readFileSync(resolve(root, rel), 'utf8');
  const lock = (rel: string): Record<string, LockPackage> =>
    (JSON.parse(read(rel)) as { packages: Record<string, LockPackage> }).packages;

  const notices = read('THIRD_PARTY_NOTICES.md');
  const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  const direct = Object.keys((JSON.parse(read('package.json')) as { dependencies?: Record<string, string> }).dependencies ?? {});
  const fontSources = tracked.filter((f) => f === 'index.html' || (f.startsWith('src/') && /\.(html|css|tsx?)$/.test(f)));
  const fonts = googleFontFamilies(fontSources.map(read).join('\n'));

  const problems = [
    ...licenceProblems(lock('package-lock.json'), { lockfile: 'package-lock.json' }),
    ...licenceProblems(lock('worker/package-lock.json'), { lockfile: 'worker/package-lock.json' }),
    ...unnamed(direct, notices).map((n) => `THIRD_PARTY_NOTICES.md does not credit the shipped package ${n}`),
    ...uncreditedAssets(tracked, notices).map((f) => `THIRD_PARTY_NOTICES.md does not say where ${f} came from`),
    ...unnamed(fonts, notices).map((n) => `THIRD_PARTY_NOTICES.md does not credit the font ${n}`),
  ];

  if (problems.length > 0) {
    for (const p of problems) console.error(`provenance: ${p}`);
    console.error(
      `\n${problems.length} problem(s). Credit the work in THIRD_PARTY_NOTICES.md, or replace the package; ` +
        'a licence a person has read and accepted goes in EXCEPTIONS (bin/check-provenance.ts) with the reason.',
    );
    process.exit(1);
  }
  console.log(`provenance: licences, ${direct.length} shipped packages, ${tracked.filter((f) => ASSET.test(f)).length} assets and ${fonts.length} fonts are all accounted for.`);
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
