// The Muted Horn's campaign: the lots, in order.
//
// A lot is a set of orders, not a fixed deal (modules/mutedHorn.ts deals the
// orders from the spec). Forty-nine lots in seven circuits of seven; each
// circuit brings one idea and ends on a lot that tests it. About half the lots
// change the postcard rule (`postcards`): what a postcard says, how many the
// table has, or whether there are any. `lettersAt` holds the letters at a
// table of three or five where the measured clear rates (lab/muted-horn.md)
// asked for a different number than at four.

import type { LotSpec } from '../modules/mutedHorn.js';

export const CIRCUIT_SIZE = 7;

export const CIRCUITS: readonly { readonly name: string; readonly teaches: string }[] = [
  { name: 'First round', teaches: 'Letters: win the trick that holds your card.' },
  { name: 'Postmarks', teaches: 'A stamped letter must be delivered First, Last, or in numbered order.' },
  { name: 'Lying low', teaches: 'One courier wins no tricks at all, or calls an exact count.' },
  { name: 'Hand delivery', teaches: 'A named card must itself win a trick, or a trick must go to an Ace or a 2.' },
  { name: 'Muted', teaches: 'Fewer postcards, and letters dealt to couriers who did not choose them.' },
  { name: 'The tail', teaches: 'Rules for the whole night: quiet Horns, no two tricks running, the first trick and the last.' },
  { name: 'Lot 49', teaches: 'Everything at once.' },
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
  // ── Circuit 4: Hand delivery ──
  { lot: 22, name: 'By hand', letters: 2, lettersAt: { 3: 3 }, extras: ['handDelivery'], text: 'The client will not use the box. The card goes across a table, face to face, and it has to look like it belongs there.' },
  { lot: 23, name: 'The notary', letters: 3, lettersAt: { 3: 4, 5: 2 }, extras: ['handDelivery'], text: 'Three letters and one document that must be seen to arrive under its own power.' },
  { lot: 24, name: 'Small change', letters: 3, lettersAt: { 3: 4, 5: 2 }, extras: ['smallChange'], text: 'Somebody has to pay the toll with the smallest coin in the purse, and the toll-keeper has to take it.' },
  { lot: 25, name: 'The summons', letters: 3, lettersAt: { 3: 4, 5: 2 }, marks: ['first'], extras: ['handDelivery'], text: 'It does not count as served unless it is served properly, and the First cannot wait for the paperwork.' },
  { lot: 26, name: 'Witnesses', letters: 2, lettersAt: { 3: 3 }, extras: ['handDelivery', 'handDelivery'], text: 'Two signatures, two witnesses, and neither witness may be seen leaning on the other.' },
  { lot: 27, name: 'The collection plate', letters: 3, lettersAt: { 5: 2 }, extras: ['smallChange', 'lieLow'], text: 'Three letters, a very small offering, and one of you at the back of the church not singing.' },
  { lot: 28, name: 'Power of attorney', letters: 4, lettersAt: { 5: 3 }, extras: ['handDelivery', 'count'], text: 'Four letters, one instrument, and a clerk who bills by the exact trick.' },
  // ── Circuit 5: Muted ──
  { lot: 29, name: 'Short of stamps', postcards: { shared: 2 }, letters: 4, lettersAt: { 3: 5, 5: 3 }, text: 'Two postcards between the lot of you. Decide who has something worth saying.' },
  { lot: 30, name: 'Wrong pigeonholes', letters: 3, lettersAt: { 3: 4, 5: 2 }, blind: true, text: 'The sorter was drunk. The letters are yours now, whoever you are.' },
  { lot: 31, name: 'The smudge', postcards: { says: 'card' }, letters: 4, lettersAt: { 3: 5, 5: 3 }, text: 'The ink ran. You can see what was sent, not where it stands.' },
  { lot: 32, name: 'One call', postcards: { shared: 1 }, letters: 3, lettersAt: { 3: 4, 5: 2 }, marks: ['last'], text: 'One postcard for the whole table, and the line may be tapped.' },
  { lot: 33, name: 'The mislaid sack', postcards: { shared: 2 }, letters: 4, lettersAt: { 3: 5, 5: 3 }, blind: true, text: 'A sack turned up behind the boiler. Nobody chose any of this.' },
  { lot: 34, name: 'Radio silence', postcards: { none: true }, letters: 3, lettersAt: { 5: 2 }, extras: ['lieLow'], text: 'Nothing in writing tonight. Watch what the others play and believe it.' },
  { lot: 35, name: 'The blackout', postcards: { none: true }, letters: 4, lettersAt: { 3: 5, 5: 3 }, marks: [1, 2], text: 'The whole district is dark. The order of things still matters to someone.' },
  // ── Circuit 6: The tail ──
  { lot: 36, name: 'Quiet horns', letters: 3, lettersAt: { 3: 4, 5: 2 }, extras: ['quietHorns'], text: 'The horns stay in their cases. Anything loud tonight and the neighbours write letters of their own.' },
  { lot: 37, name: 'Front door', letters: 4, lettersAt: { 3: 5, 5: 3 }, extras: ['firstTrick'], text: 'Someone has to walk in first as if they own the building.' },
  { lot: 38, name: 'Shaken off', letters: 3, lettersAt: { 5: 2 }, extras: ['noRepeat'], text: 'Never the same face on two corners running. Hand it on and keep walking.' },
  { lot: 39, name: 'The smallest horn', letters: 4, lettersAt: { 3: 5, 5: 3 }, extras: ['hornOne'], text: 'The least of the four has to carry something home, once, with the other three looking away.' },
  { lot: 40, name: 'Closing time', letters: 3, lettersAt: { 5: 2 }, marks: ['first'], extras: ['tail', 'lieLow'], text: 'First in, last out, and one of you never there at all.' },
  { lot: 41, name: 'Relay', letters: 3, lettersAt: { 3: 4, 5: 2 }, extras: ['noRepeat', 'count'], extrasAt: { 3: ['noRepeat'] }, text: 'A relay: nobody runs two legs together. Drop the baton and the night is over.' },
  { lot: 42, name: 'The procession', letters: 4, lettersAt: { 5: 2 }, marks: [1, 2], extras: ['quietHorns', 'handDelivery'], text: 'In order, in silence, and one item carried in on its own cushion.' },
  // ── Circuit 7: Lot 49 ──
  { lot: 43, name: 'Five addresses', letters: 5, lettersAt: { 3: 6, 5: 3 }, text: 'Five letters. No tricks to it, apart from all of them.' },
  { lot: 44, name: 'Lost property', postcards: { shared: 2 }, letters: 4, lettersAt: { 5: 3 }, blind: true, extras: ['lieLow'], text: 'Unclaimed for a year and a day, which makes it yours, and one of you is not here.' },
  { lot: 45, name: 'The long round', letters: 5, lettersAt: { 3: 6, 5: 3 }, marks: ['first', 'last'], text: 'The first address is across the street and the last is across the river.' },
  { lot: 46, name: 'The ledger', letters: 4, lettersAt: { 3: 5, 5: 2 }, marks: [1, 2, 3], extras: ['smallChange'], text: 'Entries in order and a column that must balance to the penny.' },
  { lot: 47, name: 'The last tail', postcards: { none: true }, letters: 5, lettersAt: { 5: 3 }, extras: ['noRepeat'], text: 'Five letters, no talk, and every corner covered.' },
  { lot: 48, name: 'The estate', letters: 5, lettersAt: { 5: 3 }, marks: [1, 2, 3], extras: ['handDelivery', 'lieLow'], text: 'A will, three codicils in order, one bequest in person, and an heir who must not be seen to want anything.' },
  { lot: 49, name: 'Lot 49', postcards: { shared: 2 }, letters: 5, lettersAt: { 5: 3 }, marks: ['first', 'last'], extras: ['hornOne', 'lieLow'], text: 'The auctioneer clears his throat. Everything you have carried was on its way here.' },
];

export const LAST_LOT = LOTS.length;

/** The lot with this number; a number off either end is held to the nearest lot. */
export const lotAt = (n: number): LotSpec => LOTS[Math.min(LAST_LOT, Math.max(1, Math.floor(n))) - 1]!;
