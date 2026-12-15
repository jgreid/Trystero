// The version bump (bin/bump-version.ts): how a level or a number becomes the
// next version, that a bump over a copy of the repository's own files leaves
// every listed location and the changelog agreeing, that the check names a
// location left behind (the 4.3.1 lockfile), and what the changelog step
// refuses. The first test runs the check over the tree as it is.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  LOCATIONS,
  bumpAll,
  checkAll,
  compareVersions,
  hasUnreleased,
  nextVersion,
  releaseChangelog,
  strays,
} from '../bin/bump-version.js';

const real = (rel: string): string => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const current = (JSON.parse(real('package.json')) as { version: string }).version;

/** The repository's version files in memory, so a bump can be tried without touching the tree. */
function copyOfTheTree() {
  const files = new Map<string, string>([...LOCATIONS.map((l) => l.file), 'CHANGELOG.md'].map((f) => [f, real(f)]));
  return {
    files,
    read: (rel: string): string => files.get(rel)!,
    write: (rel: string, text: string): void => void files.set(rel, text),
  };
}

const withUnreleased = (changelog: string): string =>
  hasUnreleased(changelog) ? changelog : changelog.replace(/^## /m, '## Unreleased\n\n- **Something new.** And why.\n\n## ');

describe('the repository', () => {
  it('states one version everywhere', () => {
    expect(checkAll({ read: real }, current)).toEqual([]);
  });
});

describe('nextVersion', () => {
  it('steps a level and resets what is below it', () => {
    expect(nextVersion('4.4.2', 'patch')).toBe('4.4.3');
    expect(nextVersion('4.4.2', 'minor')).toBe('4.5.0');
    expect(nextVersion('4.4.2', 'major')).toBe('5.0.0');
    expect(nextVersion('4.9.9', 'minor')).toBe('4.10.0');
  });

  it('takes a version as given and refuses anything else', () => {
    expect(nextVersion('4.4.2', '5.0.0')).toBe('5.0.0');
    expect(() => nextVersion('4.4.2', 'v5.0.0')).toThrow();
    expect(() => nextVersion('4.4.2', '5.0')).toThrow();
  });

  it('orders versions by number, not by text', () => {
    expect(compareVersions('4.10.0', '4.9.9')).toBe(1);
    expect(compareVersions('4.4.2', '4.4.2')).toBe(0);
    expect(compareVersions('4.4.2', '5.0.0')).toBe(-1);
  });
});

describe('bumpAll', () => {
  it('moves every location and the changelog, and the check then passes', () => {
    const tree = copyOfTheTree();
    tree.files.set('CHANGELOG.md', withUnreleased(tree.read('CHANGELOG.md')));
    const changed = bumpAll(tree, '9.8.7', '2027-01-02');
    expect(changed.sort()).toEqual([...tree.files.keys()].sort());
    expect(checkAll(tree, '9.8.7')).toEqual([]);
    expect(tree.read('CHANGELOG.md')).toContain('## 9.8.7 — 2027-01-02');
    expect(tree.read('CHANGELOG.md')).not.toMatch(/^## Unreleased/m);
    // The lockfiles are still lockfiles, with only their two own entries moved.
    for (const lock of ['package-lock.json', 'worker/package-lock.json']) {
      const before = JSON.parse(real(lock)) as { version: string; packages: Record<string, { version?: string }> };
      const after = JSON.parse(tree.read(lock)) as typeof before;
      expect(after.version).toBe('9.8.7');
      expect(after.packages['']!.version).toBe('9.8.7');
      before.version = '9.8.7';
      before.packages['']!.version = '9.8.7';
      expect(after).toEqual(before);
    }
    // No listed file still carries the old number where the new one belongs.
    for (const l of LOCATIONS) expect(tree.read(l.file).split(current).length).toBeLessThan(real(l.file).split(current).length);
  });

  it('writes nothing on a dry run, and nothing when the changelog refuses', () => {
    const tree = copyOfTheTree();
    tree.files.set('CHANGELOG.md', withUnreleased(tree.read('CHANGELOG.md')));
    const before = new Map(tree.files);
    expect(bumpAll(tree, '9.8.7', '2027-01-02', true)).toHaveLength(tree.files.size);
    expect(tree.files).toEqual(before);

    tree.files.set('CHANGELOG.md', '# Changelog\n\n## Unreleased\n\n## 1.0.0 — 2020-01-01\n\n- First.\n');
    const empty = new Map(tree.files);
    expect(() => bumpAll(tree, '9.8.7', '2027-01-02')).toThrow(/empty release/);
    expect(tree.files).toEqual(empty);
  });

  it('can be run again at the same version', () => {
    const tree = copyOfTheTree();
    expect(bumpAll(tree, current, '2027-01-02')).toEqual([]);
  });
});

describe('checkAll', () => {
  it('names a lockfile left at the old version', () => {
    const tree = copyOfTheTree();
    tree.files.set('CHANGELOG.md', withUnreleased(tree.read('CHANGELOG.md')));
    const staleLock = tree.read('worker/package-lock.json');
    bumpAll(tree, '9.8.7', '2027-01-02');
    tree.files.set('worker/package-lock.json', staleLock);
    const problems = checkAll(tree, '9.8.7');
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain('worker/package-lock.json');
    expect(problems[0]).toContain(current);
  });

  it('notices a statement of the version that has gone missing', () => {
    const tree = copyOfTheTree();
    tree.files.set('ROADMAP.md', '# Roadmap\n\nWhat is open, grouped by kind.\n');
    expect(checkAll(tree, current)).toEqual(['ROADMAP.md: the first line should state the version 1 time(s), and does 0']);
  });

  it('wants the changelog to head a section with the version', () => {
    const tree = copyOfTheTree();
    expect(checkAll(tree, '9.8.7').at(-1)).toBe('CHANGELOG.md has no "## 9.8.7" section');
  });
});

describe('releaseChangelog', () => {
  const log = '# Changelog\n\n## Unreleased\n\n- **New.** Why.\n\n## 1.0.0 — 2020-01-01\n\n- First.\n';

  it('turns Unreleased into the dated release', () => {
    expect(releaseChangelog(log, '1.1.0', '2027-01-02')).toBe('# Changelog\n\n## 1.1.0 — 2027-01-02\n\n- **New.** Why.\n\n## 1.0.0 — 2020-01-01\n\n- First.\n');
  });

  it('refuses a changelog with no Unreleased section', () => {
    expect(() => releaseChangelog('# Changelog\n\n## 1.0.0 — 2020-01-01\n', '1.1.0', '2027-01-02')).toThrow(/Unreleased/);
  });

  it('does not take 1.1.0 for 1.1.01', () => {
    expect(() => releaseChangelog('# Changelog\n\n## 1.1.01 — 2020-01-01\n', '1.1.0', '2027-01-02')).toThrow();
  });
});

describe('strays', () => {
  it('reports the old number outside the history and the lockfiles, whole numbers only', () => {
    const lines = [
      'CHANGELOG.md:14:## 4.4.2 — 2026-12-15',
      'docs/history/CHANGELOG-3.0.md:3:4.4.2',
      'lab/bot-experiments.md:9:at 4.4.2',
      'package-lock.json:880:      "version": "4.4.2",',
      'README.md:5:Trystero 4.4.2 is out',
      'src/ui/x.ts:1:const V = "14.4.21";',
    ];
    expect(strays('4.4.2', lines)).toEqual(['README.md:5:Trystero 4.4.2 is out']);
  });
});
