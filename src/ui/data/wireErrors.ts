// What a player reads when the server says no (V3_HARDENING_PLAN E4).
//
// Wire error codes are for programs; the banner used to print them raw
// ("stale-state: client saw stateVersion=12, server is at 13"). Each code maps
// here to plain words and, where there is one, the thing to do about it. Codes
// the client answers by itself map to null and are never shown:
//   - `stale-state`: a move built on a push that was already superseded — the
//     next push re-enables the dock (and a Hearts pass is resubmitted, B8);
//   - `rejoin-failed` / `unknown-player`: the hook re-handshakes (B5);
//   - `out-of-order-seq`: a sequencing race the next move resolves.

import type { WireErrorCode } from '../../wire/types.js';

/** A follow-up the banner can offer as a button. */
export type WireErrorAction = 'reload' | 'spectate';

export interface WireErrorCopy {
  readonly text: string;
  readonly action?: WireErrorAction;
  /** The button's label, when there is an action. */
  readonly actionLabel?: string;
}

const COPY: Readonly<Record<WireErrorCode, WireErrorCopy | null>> = {
  'wire-version-mismatch': {
    text: 'A new version of Trystero is available.',
    action: 'reload',
    actionLabel: 'reload',
  },
  'table-full': {
    // A link opened in a messaging app's in-app browser and then in Safari
    // is two browsers, so two players (R19): the first one still holds the
    // seat, and going back to it is the way in.
    text: 'This table is full. If you already have a seat from another browser or app on this device, go back to that one.',
    action: 'spectate',
    actionLabel: 'watch instead',
  },
  'not-your-turn': { text: "It isn't your turn." },
  'illegal-move': { text: "That move isn't allowed here." },
  'match-not-started': { text: "The cards haven't been dealt yet." },
  'match-over': { text: 'This match is over.' },
  'spectate-failed': { text: "You have a seat at this table, so you can't also watch it." },
  'role-conflict': { text: "You're watching this table — leave it to take a seat." },
  'stale-state': null,
  'rejoin-failed': null,
  'unknown-player': null,
  'out-of-order-seq': null,
  'seating-closed': { text: 'The cards are dealt: seats are set for this match.' },
  'table-not-full': { text: 'There are still open chairs at this table.' },
  'take-back-unavailable': { text: "That can't be taken back now: someone has moved since, or the hand's take-backs are used." },
};

/** The copy for `code`, or null when the client handles it silently. Unknown codes read generically. */
export function describeWireError(code: string): WireErrorCopy | null {
  if (Object.hasOwn(COPY, code)) return COPY[code as WireErrorCode];
  return { text: 'The server refused that.' };
}
