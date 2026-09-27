// A4: one version for the whole project. The Worker's package.json tracks the
// root's (it reports the root's version on /healthz via the deploy workflow's
// APP_VERSION anyway), so a release bumps both — this test fails when a bump
// forgets one.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const versionOf = (path: string): string =>
  (JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as { version: string }).version;

describe('project version (A4)', () => {
  it('worker/package.json tracks the root package.json', () => {
    expect(versionOf('../worker/package.json')).toBe(versionOf('../package.json'));
  });
});
