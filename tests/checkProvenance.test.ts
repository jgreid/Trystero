// The provenance screen (bin/check-provenance.ts): which dependency licences
// pass for shipped code and for tools, how SPDX "OR" / "AND" are read, and
// that an uncredited asset or web font is reported. The last test runs the
// rules over the repository's own lockfiles.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  googleFontFamilies,
  licenceAllowed,
  licenceProblems,
  uncreditedAssets,
  unnamed,
  type LockPackage,
} from '../bin/check-provenance.js';

describe('licenceAllowed', () => {
  it('takes permissive licences anywhere', () => {
    for (const id of ['MIT', 'ISC', 'Apache-2.0', 'BSD-3-Clause', '0BSD']) {
      expect(licenceAllowed(id, true)).toBe(true);
      expect(licenceAllowed(id, false)).toBe(true);
    }
  });

  it('takes weak copyleft for a tool and refuses it in shipped code', () => {
    expect(licenceAllowed('MPL-2.0', false)).toBe(true);
    expect(licenceAllowed('LGPL-3.0-or-later', false)).toBe(true);
    expect(licenceAllowed('MPL-2.0', true)).toBe(false);
    expect(licenceAllowed('LGPL-3.0-or-later', true)).toBe(false);
  });

  it('refuses strong copyleft, proprietary and empty licences everywhere', () => {
    for (const id of ['GPL-3.0-only', 'AGPL-3.0-or-later', 'UNLICENSED', 'SEE LICENSE IN LICENSE.txt', '']) {
      expect(licenceAllowed(id, true)).toBe(false);
      expect(licenceAllowed(id, false)).toBe(false);
    }
  });

  it('needs one side of an OR and both sides of an AND', () => {
    expect(licenceAllowed('(MIT OR GPL-3.0-only)', true)).toBe(true);
    expect(licenceAllowed('MIT AND GPL-3.0-only', true)).toBe(false);
    expect(licenceAllowed('Apache-2.0 AND LGPL-3.0-or-later AND MIT', false)).toBe(true);
    expect(licenceAllowed('Apache-2.0 AND LGPL-3.0-or-later AND MIT', true)).toBe(false);
    expect(licenceAllowed('GPL-2.0-only OR MIT AND LGPL-3.0-or-later', true)).toBe(false);
  });
});

describe('licenceProblems', () => {
  const packages: Record<string, LockPackage> = {
    '': { license: 'MIT' },
    'node_modules/shipped-ok': { license: 'MIT' },
    'node_modules/shipped-copyleft': { license: 'MPL-2.0' },
    'node_modules/tool-copyleft': { license: 'MPL-2.0', dev: true },
    'node_modules/tool-gpl': { license: 'GPL-3.0-only', dev: true },
    'node_modules/tool-silent': { dev: true },
    'node_modules/linked': { link: true },
  };

  it('names each package the rules refuse, and nothing else', () => {
    expect(licenceProblems(packages, { lockfile: 'lock', exceptions: {} })).toEqual([
      'lock: node_modules/shipped-copyleft (shipped) is MPL-2.0',
      'lock: node_modules/tool-gpl (tool) is GPL-3.0-only',
      'lock: node_modules/tool-silent (tool) declares no licence',
    ]);
  });

  it('skips a package a person has accepted', () => {
    const exceptions = { 'node_modules/tool-gpl': 'read on 2026-12-15: runs in CI only' };
    expect(licenceProblems(packages, { lockfile: 'lock', exceptions })).toHaveLength(2);
  });
});

describe('assets and fonts', () => {
  it('reports a tracked asset the notices do not name by path', () => {
    const files = ['src/a.ts', 'public/icon.svg', 'public/felt.jpg', 'src/ui/chime.mp3', 'README.md'];
    expect(uncreditedAssets(files, 'the icon (`public/icon.svg`) was drawn here')).toEqual(['public/felt.jpg', 'src/ui/chime.mp3']);
  });

  it('reads the families out of a Google Fonts link', () => {
    const html =
      '<link href="https://fonts.googleapis.com/css2?family=Big+Shoulders+Display:wght@700;800&family=Jost:wght@500&display=swap">' +
      "@import url('https://fonts.googleapis.com/css2?family=Outfit&display=swap');";
    expect(googleFontFamilies(html)).toEqual(['Big Shoulders Display', 'Jost', 'Outfit']);
    expect(unnamed(googleFontFamilies(html), 'Jost and Outfit, under the OFL')).toEqual(['Big Shoulders Display']);
  });
});

describe('this repository', () => {
  it('has no dependency licence the rules refuse', () => {
    for (const lockfile of ['package-lock.json', 'worker/package-lock.json']) {
      const { packages } = JSON.parse(readFileSync(new URL(`../${lockfile}`, import.meta.url), 'utf8')) as {
        packages: Record<string, LockPackage>;
      };
      expect(licenceProblems(packages, { lockfile })).toEqual([]);
    }
  });
});
