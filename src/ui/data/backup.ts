// Save and restore progress (5.0 plan, 4.6 "solid ground").
//
// Everything a player has earned lives in this browser's localStorage, under
// about a dozen `trystero:` keys: settings and the match in progress, records
// against the regulars, the daily board's and the daily dispatch's results and
// streaks, friends boards joined, the player's own bid card. A new phone, a
// cleared browser or Safari's seven-day eviction loses all of it. A backup is
// those keys in one JSON object, saved as a file or as a code to paste; a
// restore replaces this browser's keys with the backup's.
//
// The keys travel as the strings they are stored as. Each module already
// reads its own key defensively (a blob it cannot read is ignored), so a
// restore does no deeper validation than "a `trystero:` key this build would
// back up, holding a string"; an old backup reaches a newer build exactly as
// an old browser does, through the same migrations.
//
// Left out on purpose: the per-room player ids (`trystero:identity:…`: a seat
// at a table is not progress, and an id pasted to a friend would hand them the
// seat), the feedback admin token, and the reload guard.

import { DAILY_RESULTS_KEY } from './dailyStreak.js';
import { DISPATCH_RESULTS_KEY } from './hornDaily.js';
import { IDENTITY_KEY_PREFIX } from './identity.js';
import { STORAGE_KEY } from './persistence.js';

export const BACKUP_FORMAT = 1;
/** A backup larger than this is refused: localStorage itself holds about 5 MB. */
export const MAX_BACKUP_BYTES = 2_000_000;
const MAX_KEYS = 500;
const PREFIX = 'trystero:';
const NEVER = new Set(['trystero:admin-token', 'trystero:chunk-reload']);

/** Is `key` one a backup carries? */
export const isBackupKey = (key: string): boolean =>
  key.startsWith(PREFIX) && !NEVER.has(key) && !key.startsWith(IDENTITY_KEY_PREFIX);

export interface Backup {
  readonly app: 'trystero';
  readonly format: number;
  /** When it was saved, ISO 8601. */
  readonly saved: string;
  /** The build that saved it. */
  readonly version: string;
  readonly keys: Readonly<Record<string, string>>;
}

type ReadStore = Pick<Storage, 'length' | 'key' | 'getItem'>;
type WriteStore = ReadStore & Pick<Storage, 'setItem' | 'removeItem'>;

function backupKeys(storage: ReadStore): string[] {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k !== null && isBackupKey(k)) keys.push(k);
  }
  return keys.sort();
}

/** This browser's progress as a backup. */
export function collectBackup(storage: ReadStore, now: Date, version: string): Backup {
  const keys: Record<string, string> = {};
  for (const k of backupKeys(storage)) {
    const v = storage.getItem(k);
    if (v !== null) keys[k] = v;
  }
  return { app: 'trystero', format: BACKUP_FORMAT, saved: now.toISOString(), version, keys };
}

export type BackupError = 'not-a-backup' | 'too-large' | 'newer-format';

/** What the player is told when a file or code is refused. */
export const BACKUP_ERROR_TEXT: Readonly<Record<BackupError, string>> = {
  'not-a-backup': 'That is not a Trystero save. Check that the whole code was copied, or pick the file again.',
  'too-large': 'That save is too large to be one of ours.',
  'newer-format': 'That save comes from a newer version of Trystero. Reload this page to update, then try again.',
};

/** Read a backup from its JSON. Keys this build would not back up are dropped, not refused. */
export function parseBackup(json: string): Backup | BackupError {
  if (json.length > MAX_BACKUP_BYTES) return 'too-large';
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return 'not-a-backup';
  }
  if (raw === null || typeof raw !== 'object') return 'not-a-backup';
  const r = raw as Partial<Record<keyof Backup, unknown>>;
  if (r.app !== 'trystero' || typeof r.format !== 'number' || r.keys === null || typeof r.keys !== 'object') return 'not-a-backup';
  if (r.format > BACKUP_FORMAT) return 'newer-format';
  const entries = Object.entries(r.keys as Record<string, unknown>);
  if (entries.length > MAX_KEYS) return 'too-large';
  const keys: Record<string, string> = {};
  for (const [k, v] of entries) {
    if (typeof v === 'string' && isBackupKey(k)) keys[k] = v;
  }
  if (Object.keys(keys).length === 0) return 'not-a-backup';
  return {
    app: 'trystero',
    format: r.format,
    saved: typeof r.saved === 'string' ? r.saved : '',
    version: typeof r.version === 'string' ? r.version : '',
    keys,
  };
}

/**
 * Replace this browser's progress with the backup's: every key a backup
 * carries is removed first, so nothing of the old progress is left mixed
 * into the new. The caller reloads the page; modules hold what they read.
 */
export function applyBackup(storage: WriteStore, backup: Backup): void {
  for (const k of backupKeys(storage)) storage.removeItem(k);
  for (const [k, v] of Object.entries(backup.keys)) {
    if (isBackupKey(k)) storage.setItem(k, v);
  }
}

export interface BackupSummary {
  /** The day it was saved, `YYYY-MM-DD`, or '' when the backup does not say. */
  readonly savedDay: string;
  readonly version: string;
  /** The game of the match in progress, by id, or null. */
  readonly matchGame: string | null;
  readonly dailyDays: number;
  readonly dispatchDays: number;
  /** Daily hands of Hearts and Spades played (the keys are data/dailyHand.ts's; not imported, so this file carries no game). */
  readonly handDays: number;
}

const countKeys = (json: string | undefined): number => {
  try {
    const v: unknown = JSON.parse(json ?? '{}');
    return v !== null && typeof v === 'object' ? Object.keys(v).length : 0;
  } catch {
    return 0;
  }
};

/** What a backup holds, for the line shown before a restore. */
export function summarizeBackup(backup: Backup): BackupSummary {
  let matchGame: string | null = null;
  try {
    const blob = JSON.parse(backup.keys[STORAGE_KEY] ?? '{}') as { settings?: { gameId?: unknown }; game?: unknown } | null;
    if (blob?.game !== undefined && blob.game !== null && typeof blob.settings?.gameId === 'string') matchGame = blob.settings.gameId;
  } catch {
    /* an unreadable blob has no match to name */
  }
  return {
    savedDay: /^\d{4}-\d{2}-\d{2}/.test(backup.saved) ? backup.saved.slice(0, 10) : '',
    version: backup.version,
    matchGame,
    dailyDays: countKeys(backup.keys[DAILY_RESULTS_KEY]),
    dispatchDays: countKeys(backup.keys[DISPATCH_RESULTS_KEY]),
    handDays: countKeys(backup.keys['trystero:daily-hearts:results']) + countKeys(backup.keys['trystero:daily-spades:results']),
  };
}

// ─── The code ───────────────────────────────────────────────────────────────
//
// The same JSON, deflated where the browser can (CompressionStream: Safari
// 16.4, Firefox 113, every current Chromium) and written in base64url, so it
// survives a text message or an email. `TRY1.` is deflated, `TRY0.` is not;
// a browser that cannot inflate a `TRY1.` code says so rather than guessing.

const toBase64Url = (bytes: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromBase64Url = (text: string): Uint8Array | null => {
  try {
    const s = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
};

async function pipe(bytes: Uint8Array, through: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(through);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** A backup as a code to copy. */
export async function backupToCode(backup: Backup): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(backup));
  if (typeof CompressionStream === 'function') {
    try {
      return `TRY1.${toBase64Url(await pipe(bytes, new CompressionStream('deflate-raw')))}`;
    } catch {
      /* fall through to the plain code */
    }
  }
  return `TRY0.${toBase64Url(bytes)}`;
}

/** Read a backup from what was pasted or picked: a code, or the file's JSON. */
export async function readBackup(text: string): Promise<Backup | BackupError> {
  const t = text.trim();
  if (t.length > MAX_BACKUP_BYTES) return 'too-large';
  if (t.startsWith('{')) return parseBackup(t);
  // A code may have been wrapped by a mail program: whitespace inside it is not part of it.
  const m = /^TRY([01])\.([A-Za-z0-9_\-\s]+)$/.exec(t);
  if (!m) return 'not-a-backup';
  const bytes = fromBase64Url(m[2]!.replace(/\s+/g, ''));
  if (bytes === null) return 'not-a-backup';
  let plain = bytes;
  if (m[1] === '1') {
    if (typeof DecompressionStream !== 'function') return 'not-a-backup';
    try {
      plain = await pipe(bytes, new DecompressionStream('deflate-raw'));
    } catch {
      return 'not-a-backup';
    }
    if (plain.length > MAX_BACKUP_BYTES) return 'too-large';
  }
  return parseBackup(new TextDecoder().decode(plain));
}

/** The file name a backup is saved under. */
export const backupFileName = (backup: Backup): string => `trystero-progress-${backup.saved.slice(0, 10)}.json`;

// ─── Asking the browser to keep it ──────────────────────────────────────────

export type Keeping = 'kept' | 'may-clear' | 'unknown';

interface StorageLike {
  readonly persisted?: () => Promise<boolean>;
  readonly persist?: () => Promise<boolean>;
}

const storageManager = (): StorageLike | null =>
  typeof navigator !== 'undefined' && navigator.storage !== undefined ? navigator.storage : null;

/** Has the browser promised not to clear this site's storage on its own? */
export async function keeping(manager: StorageLike | null = storageManager()): Promise<Keeping> {
  try {
    if (!manager?.persisted) return 'unknown';
    return (await manager.persisted()) ? 'kept' : 'may-clear';
  } catch {
    return 'unknown';
  }
}

/** Ask the browser to keep this site's storage (`navigator.storage.persist`). */
export async function askToKeep(manager: StorageLike | null = storageManager()): Promise<Keeping> {
  try {
    if (!manager?.persist) return 'unknown';
    return (await manager.persist()) ? 'kept' : 'may-clear';
  } catch {
    return 'unknown';
  }
}

/**
 * Ask without being asked, where asking is silent. Chromium and Safari decide
 * by their own measures (an installed app, a site visited often) and show
 * nothing; Firefox puts a permission prompt in front of the player, so there
 * the question waits for the button in Settings.
 */
export function askToKeepQuietly(userAgent: string = typeof navigator === 'undefined' ? '' : navigator.userAgent): void {
  if (/Firefox\//.test(userAgent)) return;
  void keeping().then((k) => (k === 'may-clear' ? askToKeep() : k));
}
