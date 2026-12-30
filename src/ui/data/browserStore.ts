// This browser's own storage, read so that a page never breaks on it.
//
// Chrome and Firefox raise `SecurityError` from the `localStorage` getter
// itself when the site's data is blocked, a full quota throws on a write, and
// a restored backup or an older build may have left anything under a key. So
// every reader goes through here: no storage is null, an unreadable value is
// null, and a write that cannot be made is dropped (what is kept this way is
// a convenience; the table plays on without it).

/** `localStorage`, or null where there is none or it is blocked. */
export function browserStore(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : (localStorage ?? null);
  } catch {
    return null;
  }
}

/** The JSON under `key`, or null when there is none or it does not parse. The caller checks its shape. */
export function readJson<T>(key: string): T | null {
  try {
    const raw = browserStore()?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/** Writes `value` under `key` as JSON; false when it could not be kept. */
export function writeJson(key: string, value: unknown): boolean {
  try {
    const store = browserStore();
    if (store === null) return false;
    store.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
