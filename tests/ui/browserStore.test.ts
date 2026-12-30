// The browser's storage read safely (src/ui/data/browserStore.ts): no storage,
// a getter that throws (blocked site data), a value that does not parse and a
// write that is refused (a full quota) each come back as null or false, never
// as an exception.

import { afterEach, describe, expect, it } from 'vitest';
import { browserStore, readJson, writeJson } from '../../src/ui/data/browserStore.js';

const define = (descriptor: PropertyDescriptor): void => {
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, ...descriptor });
};
const memory = (): Storage => {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) } as unknown as Storage;
};

afterEach(() => {
  delete (globalThis as { localStorage?: unknown }).localStorage;
});

describe('browserStore', () => {
  it('is null where there is no storage, and reads and writes nothing there', () => {
    expect(browserStore()).toBeNull();
    expect(readJson('k')).toBeNull();
    expect(writeJson('k', 1)).toBe(false);
  });

  it('is null where the getter throws (site data blocked)', () => {
    define({ get: () => { throw new Error('SecurityError'); } });
    expect(browserStore()).toBeNull();
    expect(readJson('k')).toBeNull();
    expect(writeJson('k', 1)).toBe(false);
  });

  it('round-trips JSON, and reads what does not parse as null', () => {
    const store = memory();
    define({ value: store });
    expect(writeJson('k', { a: [1, 2] })).toBe(true);
    expect(readJson('k')).toEqual({ a: [1, 2] });
    store.setItem('bad', '{not json');
    expect(readJson('bad')).toBeNull();
    expect(readJson('absent')).toBeNull();
  });

  it('answers false when the write is refused (a full quota)', () => {
    define({ value: { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } } });
    expect(writeJson('k', 1)).toBe(false);
  });
});
