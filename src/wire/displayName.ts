// Display names on the wire (V3_RELEASE_READINESS R23). A `join` or `rejoin`
// may carry one; the server keeps it per player and projects it to every
// seat as `seatNames`, so a table of friends reads "Ada" and "Ben" instead of
// "Seat 2". The sanitizer runs on the server before a name is stored and in
// the UI before one is sent, so both sides agree on what a name can be: no
// control or format characters (a zero-width joiner is a fine way to look
// like someone else), runs of whitespace collapsed, trimmed, capped at
// MAX_IDENTITY_LENGTH. An empty result is "no name".

import { MAX_IDENTITY_LENGTH } from './types.js';

export function sanitizeDisplayName(raw: string | undefined | null): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  const cleaned = raw
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned === '') return undefined;
  return cleaned.length > MAX_IDENTITY_LENGTH ? cleaned.slice(0, MAX_IDENTITY_LENGTH).trim() : cleaned;
}
