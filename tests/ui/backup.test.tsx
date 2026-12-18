// Save and restore progress (src/ui/data/backup.ts, the Settings → Save
// tab): what a backup carries and what it never does, that a file and a code
// both read back to the same thing, that a restore replaces rather than
// mixes, what is refused, and the tab's own flow from a pasted code to a
// reloaded page.

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  applyBackup,
  askToKeep,
  backupFileName,
  backupToCode,
  collectBackup,
  isBackupKey,
  keeping,
  parseBackup,
  readBackup,
  summarizeBackup,
  MAX_BACKUP_BYTES,
} from '../../src/ui/data/backup.js';
import { ProgressTab, describeBackup } from '../../src/ui/components/SettingsModal/ProgressTab.js';

function memoryStore(init: Record<string, string>): Storage {
  const m = new Map(Object.entries(init));
  return {
    get length() {
      return m.size;
    },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

const NOW = new Date('2026-12-15T22:30:00Z');
const PROGRESS = {
  'trystero:v1': JSON.stringify({ version: 1, settings: { gameId: 'hearts', look: 'ledger' }, game: { match: {}, hand: {} } }),
  'trystero:rivals:v1': JSON.stringify({ mine: { hearts: { wins: 3, losses: 1, ties: 0 } } }),
  'trystero:daily:results': JSON.stringify({ '2026-12-14': { imps: 2.5 }, '2026-12-15': { imps: -1 } }),
  'trystero:dispatch:results': JSON.stringify({ '2026-12-15': { cleared: true } }),
  'trystero:daily-hearts:results': JSON.stringify({ '2026-12-18': { beaten: 5 } }),
  'trystero:daily-spades:results': JSON.stringify({ '2026-12-18': { beaten: 2 }, '2026-12-19': { beaten: 8 } }),
  'trystero:daily:posted:ABCD': '["2026-12-15"]',
};

describe('a backup', () => {
  it('carries the progress keys and never a seat, a token or another site key', () => {
    const store = memoryStore({
      ...PROGRESS,
      'trystero:identity:wss://x.example/room/1': 'p-secret',
      'trystero:admin-token': 'hunter2',
      'trystero:chunk-reload': '1',
      'other-app': 'x',
    });
    const backup = collectBackup(store, NOW, '4.6.0');
    expect(Object.keys(backup.keys).sort()).toEqual(Object.keys(PROGRESS).sort());
    expect(backup).toMatchObject({ app: 'trystero', format: 1, saved: '2026-12-15T22:30:00.000Z', version: '4.6.0' });
    expect(isBackupKey('trystero:identity:anything')).toBe(false);
    expect(backupFileName(backup)).toBe('trystero-progress-2026-12-15.json');
  });

  it('reads back the same from its file and from its code, even a code a mail program wrapped', async () => {
    const backup = collectBackup(memoryStore(PROGRESS), NOW, '4.6.0');
    expect(await readBackup(JSON.stringify(backup))).toEqual(backup);
    const code = await backupToCode(backup);
    expect(code).toMatch(/^TRY[01]\.[A-Za-z0-9_-]+$/);
    expect(await readBackup(`  ${code}\n`)).toEqual(backup);
    const wrapped = code.replace(/(.{40})/g, '$1\n');
    expect(await readBackup(wrapped)).toEqual(backup);
  });

  it('says what it holds', () => {
    const backup = collectBackup(memoryStore(PROGRESS), NOW, '4.6.0');
    expect(summarizeBackup(backup)).toEqual({ savedDay: '2026-12-15', version: '4.6.0', matchGame: 'hearts', dailyDays: 2, dispatchDays: 1, handDays: 3 });
    expect(describeBackup(backup)).toBe(
      'Saved 2026-12-15 by Trystero 4.6.0: settings and records, a match of Hearts in progress, 2 daily boards, 1 daily dispatch, 3 daily hands.',
    );
  });

  it('replaces what the browser held: nothing of the old progress is left, and what a backup never carries is untouched', () => {
    const backup = collectBackup(memoryStore(PROGRESS), NOW, '4.6.0');
    const store = memoryStore({
      'trystero:v1': '{"old":true}',
      'trystero:bidcard': '{"mine":1}',
      'trystero:identity:wss://x.example/room/1': 'p-mine',
      'other-app': 'x',
    });
    applyBackup(store, backup);
    expect(store.getItem('trystero:v1')).toBe(PROGRESS['trystero:v1']);
    expect(store.getItem('trystero:bidcard')).toBeNull();
    expect(store.getItem('trystero:identity:wss://x.example/room/1')).toBe('p-mine');
    expect(store.getItem('other-app')).toBe('x');
  });

  it('refuses what is not a save, a save from a newer build, and one too large; drops keys it would not back up', async () => {
    expect(parseBackup('not json')).toBe('not-a-backup');
    expect(parseBackup('{"app":"other","format":1,"keys":{"trystero:v1":"x"}}')).toBe('not-a-backup');
    expect(parseBackup('{"app":"trystero","format":1,"keys":{}}')).toBe('not-a-backup');
    expect(parseBackup('{"app":"trystero","format":2,"keys":{"trystero:v1":"x"}}')).toBe('newer-format');
    expect(parseBackup(' '.repeat(MAX_BACKUP_BYTES + 1))).toBe('too-large');
    expect(await readBackup('TRY1.not!base64')).toBe('not-a-backup');
    expect(await readBackup('TRY1.AAAA')).toBe('not-a-backup');
    expect(await readBackup('hello')).toBe('not-a-backup');
    const sneaky = parseBackup(
      JSON.stringify({ app: 'trystero', format: 1, keys: { 'trystero:v1': 'x', 'trystero:admin-token': 't', 'trystero:identity:r': 'p', evil: 'y', 'trystero:n': 5 } }),
    );
    expect(typeof sneaky === 'object' && Object.keys(sneaky.keys)).toEqual(['trystero:v1']);
  });
});

describe('asking the browser to keep storage', () => {
  it('reports what the browser says, and unknown where it cannot be asked', async () => {
    expect(await keeping({ persisted: async () => true })).toBe('kept');
    expect(await keeping({ persisted: async () => false })).toBe('may-clear');
    expect(await keeping(null)).toBe('unknown');
    expect(await askToKeep({ persist: async () => true })).toBe('kept');
    expect(await askToKeep({ persist: async () => false })).toBe('may-clear');
    expect(await askToKeep({ persist: () => Promise.reject(new Error('blocked')) })).toBe('unknown');
  });
});

describe('Settings → Save', () => {
  it('reads a pasted code, says what it holds, and restores it before reloading', async () => {
    const code = await backupToCode(collectBackup(memoryStore(PROGRESS), NOW, '4.6.0'));
    window.localStorage.clear();
    window.localStorage.setItem('trystero:v1', '{"old":true}');
    const reload = vi.fn();
    render(<ProgressTab reload={reload} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'A save code' }), { target: { value: code } });
    fireEvent.click(screen.getByRole('button', { name: 'Read the code' }));
    const group = await screen.findByRole('group', { name: 'Restore this save' });
    expect(group.textContent).toContain('a match of Hearts in progress');
    expect(group.textContent).toContain('replaces what this browser holds now');
    expect(reload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Restore it' }));
    expect(window.localStorage.getItem('trystero:v1')).toBe(PROGRESS['trystero:v1']);
    expect(window.localStorage.getItem('trystero:rivals:v1')).toBe(PROGRESS['trystero:rivals:v1']);
    expect(reload).toHaveBeenCalledTimes(1);
    window.localStorage.clear();
  });

  it('says so when the code is not one of ours, and changes nothing', async () => {
    window.localStorage.clear();
    window.localStorage.setItem('trystero:v1', '{"old":true}');
    render(<ProgressTab reload={() => {}} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'A save code' }), { target: { value: 'TRY1.oops' } });
    fireEvent.click(screen.getByRole('button', { name: 'Read the code' }));
    expect((await screen.findByRole('alert')).textContent).toContain('not a Trystero save');
    expect(screen.queryByRole('button', { name: 'Restore it' })).toBeNull();
    expect(window.localStorage.getItem('trystero:v1')).toBe('{"old":true}');
    window.localStorage.clear();
  });
});
