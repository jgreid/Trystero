// The Muted Horn's campaign: the lots, in order.
//
// A lot is a set of orders, not a fixed deal (modules/mutedHorn.ts deals the
// orders from the spec). Circuits 1 to 3 are here; circuits 4 to 7 bring the
// order kinds that are still to be built (ROADMAP). About half the lots change
// the postcard rule (`postcards`): what a postcard says, how many the table
// has, or whether there are any. `lettersAt` holds the
// letters at a table of three or five where the Lab's clear rates
// (lab/muted-horn.md) asked for a different number than at four.

import type { LotSpec } from '../modules/mutedHorn.js';

export const CIRCUIT_SIZE = 7;

export const CIRCUITS: readonly { readonly name: string; readonly teaches: string }[] = [
  { name: 'First round', teaches: 'Letters: win the trick that holds your card.' },
  { name: 'Postmarks', teaches: 'A stamped letter must be delivered First, Last, or in numbered order.' },
  { name: 'Lying low', teaches: 'One courier wins no tricks at all, or calls an exact count.' },
];

export const LOTS: readonly LotSpec[] = [
  // ── Circuit 1: First round ──
  { lot: 1, name: 'The short walk', letters: 1, text: 'One letter, one street. If this goes wrong, nobody will ever mention it again.' },
  { lot: 2, name: 'Two doors down', letters: 2, text: 'Two letters for the same block. The addressees have not spoken since the war, whichever war it was.' },
  { lot: 3, name: 'Registered mail', letters: 3, ranks: 'high', text: 'Three fat envelopes marked valuable. Valuable things are easy to carry and hard to explain.' },
  { lot: 4, name: 'The lunch counter', postcards: { says: 'card' }, letters: 3, text: 'Three letters left under three coffee cups. The waitress has seen nothing for eleven years.' },
  { lot: 5, name: 'Small parcels', letters: 2, ranks: 'low', text: 'Two parcels so light they might be empty. Those are the ones people ask about.' },
  { lot: 6, name: 'The night shift', letters: 4, lettersAt: { 5: 3 }, text: 'The mail is stacked to the window, and the plant whistle goes at six whether you are finished or not.' },
  { lot: 7, name: 'Inspection day', postcards: { shared: 2 }, letters: 4, lettersAt: { 5: 3 }, ranks: 'oneAce', text: 'A stack of letters, one of them nearly nothing, and a man in a grey coat outside counting bicycles.' },
  // ── Circuit 2: Postmarks ──
  { lot: 8, name: 'First class', letters: 2, marks: ['first'], text: 'Somebody paid extra. Nobody knows who, and it is better not to find out by being late.' },
  { lot: 9, name: 'The interoffice run', postcards: { says: 'count' }, letters: 3, marks: ['first'], text: 'Nobody at the plant will admit there is a mailroom. The First has to be on the right desk before anyone asks who carried it.' },
  { lot: 10, name: 'Last post', letters: 3, marks: ['last'], text: 'One letter must arrive after everything else is settled. It is an apology, and timing is most of an apology.' },
  { lot: 11, name: 'Carbon copies', postcards: { says: 'card' }, letters: 3, marks: [1, 2], text: 'The original has to land before its copy, or the copy becomes the original and the lawyers start again.' },
  { lot: 12, name: 'Bookends', letters: 4, lettersAt: { 5: 3 }, marks: ['first', 'last'], text: 'The first letter opens a door and the last one closes it. What happens between is not our business.' },
  { lot: 13, name: 'The chain letter', postcards: { shared: 1 }, letters: 3, marks: [1, 2, 3], text: 'Break the chain and seven years of bad luck go to the previous sender. He has had fourteen already.' },
  { lot: 14, name: 'The audit', postcards: { says: 'count' }, letters: 4, lettersAt: { 5: 3 }, marks: [1, 2, 3, 'last'], text: 'Letters in strict order for a client who checks. The client always checks.' },
  // ── Circuit 3: Lying low ──
  { lot: 15, name: 'Followed', letters: 2, extras: ['lieLow'], text: 'One of you was followed here. That one touches nothing tonight and looks bored doing it.' },
  { lot: 16, name: 'Sick leave', postcards: { says: 'count' }, letters: 3, extras: ['lieLow'], text: 'Three letters and a courier with a note from a doctor nobody has met.' },
  { lot: 17, name: 'The quota', letters: 2, extras: ['count'], text: 'The union allows exactly so many pickups a night. Name the number and hit it.' },
  { lot: 18, name: 'The lookout', postcards: { shared: 2 }, letters: 3, marks: ['first'], extras: ['lieLow'], text: 'Someone stands at the corner all night with clean hands. The First goes out before the corner gets cold.' },
  { lot: 19, name: 'Timesheets', postcards: { none: true }, letters: 2, extras: ['count', 'count'], text: 'Two of you signed for an exact night’s work. Sign in haste, deliver at leisure.' },
  { lot: 20, name: 'The quiet partner', letters: 3, extras: ['count', 'lieLow'], text: 'One of you counts, one of you vanishes, and the mail still has to go.' },
  { lot: 21, name: 'Stakeout', postcards: { none: true }, letters: 4, lettersAt: { 5: 3 }, marks: ['last'], extras: ['lieLow'], text: 'Letters under a streetlight that someone is watching. The watcher’s favourite leaves last.' },
];

export const LAST_LOT = LOTS.length;

/** The lot with this number; a number off either end is held to the nearest lot. */
export const lotAt = (n: number): LotSpec => LOTS[Math.min(LAST_LOT, Math.max(1, Math.floor(n))) - 1]!;
