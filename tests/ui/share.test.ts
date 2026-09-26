// data/share.ts (E2): the share sheet when there is one, the async clipboard,
// the execCommand fallback, and an honest failure; local-only origins.

import { describe, expect, it, vi } from 'vitest';
import { canShare, copyText, isLocalOnlyOrigin, shareOrCopy } from '../../src/ui/data/share.js';

function fakeDoc(execResult: boolean | 'throw') {
  const appended: unknown[] = [];
  const area = {
    value: '',
    style: {} as Record<string, string>,
    setAttribute: () => {},
    select: () => {},
    setSelectionRange: () => {},
    remove: () => {},
  };
  const doc = {
    body: { appendChild: (el: unknown) => appended.push(el) },
    createElement: () => area,
    execCommand: vi.fn(() => {
      if (execResult === 'throw') throw new Error('nope');
      return execResult;
    }),
  };
  return { doc: doc as unknown as Document, area, appended };
}

describe('copyText', () => {
  it('uses the async clipboard when it works', async () => {
    const writeText = vi.fn(async (_text: string) => {});
    const { doc } = fakeDoc(true);
    expect(await copyText('hi', { navigator: { clipboard: { writeText } as unknown as Navigator['clipboard'] }, document: doc })).toBe(true);
    expect(writeText).toHaveBeenCalledWith('hi');
    expect(doc.execCommand).not.toHaveBeenCalled();
  });

  it('falls back to execCommand when there is no clipboard (plain http) or it refuses', async () => {
    const { doc, area } = fakeDoc(true);
    expect(await copyText('link', { navigator: {}, document: doc })).toBe(true);
    expect(area.value).toBe('link');
    const refusing = { writeText: vi.fn(async () => Promise.reject(new Error('denied'))) } as unknown as Navigator['clipboard'];
    expect(await copyText('link', { navigator: { clipboard: refusing }, document: fakeDoc(true).doc })).toBe(true);
  });

  it('reports failure when nothing works, and never throws', async () => {
    expect(await copyText('x', { navigator: {}, document: fakeDoc(false).doc })).toBe(false);
    expect(await copyText('x', { navigator: {}, document: fakeDoc('throw').doc })).toBe(false);
    expect(await copyText('x', {})).toBe(false);
  });
});

describe('shareOrCopy', () => {
  it('uses the share sheet where there is one', async () => {
    const share = vi.fn(async () => {});
    expect(canShare({ navigator: { share } })).toBe(true);
    expect(await shareOrCopy({ title: 'T', url: 'https://x/#join' }, { navigator: { share } })).toBe('shared');
    expect(share).toHaveBeenCalledWith({ title: 'T', url: 'https://x/#join' });
  });

  it('a closed sheet is "cancelled", not a failure; a refusing sheet falls back to copying', async () => {
    const abort = Object.assign(new Error('closed'), { name: 'AbortError' });
    expect(await shareOrCopy({ title: 'T', url: 'u' }, { navigator: { share: vi.fn(async () => Promise.reject(abort)) } })).toBe('cancelled');
    const writeText = vi.fn(async (_text: string) => {});
    const env = {
      navigator: { share: vi.fn(async () => Promise.reject(new TypeError('bad data'))), clipboard: { writeText } as unknown as Navigator['clipboard'] },
    };
    expect(await shareOrCopy({ title: 'T', url: 'u' }, env)).toBe('copied');
    expect(await shareOrCopy({ title: 'T', url: 'u' }, { navigator: {} })).toBe('failed');
  });
});

describe('isLocalOnlyOrigin', () => {
  it('flags addresses only this machine can open', () => {
    for (const href of ['http://localhost:5173/#join', 'http://127.0.0.1/', 'http://0.0.0.0:4173', 'http://[::1]:8080', 'http://app.localhost/']) {
      expect(isLocalOnlyOrigin(href), href).toBe(true);
    }
    for (const href of ['https://trystero.pages.dev/', 'http://192.168.1.20:5173/', 'not a url']) {
      expect(isLocalOnlyOrigin(href), href).toBe(false);
    }
  });
});
