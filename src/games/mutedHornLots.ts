// The Muted Horn's campaign: the lots, in order.
//
// A lot is a set of orders, not a fixed deal (modules/mutedHorn.ts deals the
// orders from the spec). Forty-nine lots in seven circuits of seven; each
// circuit brings its own kinds of order and runs downhill. The first two also
// carry guest lots, an easy taste of later kinds (lots 3, 5, 9, 12, 13), so
// the early nights are not all letters. About half the lots
// change the postcard rule (`postcards`): what a postcard says, how many the
// table has, or whether there are any. `lettersAt`, `extrasAt` and `whistleAt`
// hold what a lot asks at a table of three or five where the measured clear
// rates (lab/muted-horn.md, "The second layout") asked for something other
// than at four: three is the easy size and carries more letters, five the
// hard one and carries fewer.
//
// No two lots of a circuit may come to the same orders at any table size.
// Marks that leave the letters one order are one order however written
// (`plainMarks` deals them in the plain form): with three letters, First and
// Last is No. 1, 2, 3; with two, a First, a Last and No. 1, 2 are all the same.
// So the lots of Postmarks carry three letters or more wherever two marked
// lots would otherwise meet (at five they carried two, and four of them were
// one lot), and its last lot is the chain itself, not a First and a Last.

import type { LotSpec } from '../modules/mutedHorn.js';

export const CIRCUIT_SIZE = 7;

export const CIRCUITS: readonly { readonly name: string; readonly teaches: string }[] = [
  { name: 'First round', teaches: 'Letters: win the trick that holds your card. And a first taste of what comes later: a card to throw away, a roll call, the whistle.' },
  { name: 'Postmarks', teaches: 'A stamped letter must be delivered First, Last, or in numbered order. Between them: a letter nobody has seen yet, an exact count, and a courier who wins nothing.' },
  { name: 'Lying low', teaches: 'One courier wins no tricks at all, or calls an exact count; or every courier must win one, or two must come out level.' },
  { name: 'Hand delivery', teaches: 'A named card must itself win a trick, or be thrown away, or travel tied to another; or a trick must go to an Ace or a 2.' },
  { name: 'Muted', teaches: 'Fewer postcards, letters dealt to couriers who did not choose them, and a letter nobody has seen yet.' },
  { name: 'The tail', teaches: 'Rules for the whole night: quiet Horns, no two tricks running, the first trick and the last.' },
  { name: 'Lot 49', teaches: 'Everything at once.' },
];

export const LOTS: readonly LotSpec[] = [
  // ── Circuit 1: First round ──
  { lot: 1, name: 'The short walk', letters: 1, text: 'One letter, one street. If this goes wrong, nobody will ever mention it again.' },
  { lot: 2, name: 'Two doors down', letters: 2, text: 'Two letters for the same block. The addressees have not spoken since the war, whichever war it was.' },
  { lot: 3, name: 'Return to sender', letters: 2, ranks: 'low', extras: ['deadDrop'], text: 'Two small parcels go out and one card comes back unopened. It must lose its way on a trick that belongs to someone else.' },
  { lot: 4, name: 'Registered mail', letters: 3, lettersAt: { 3: 4, 5: 2 }, ranks: 'high', text: 'Three fat envelopes marked valuable. Valuable things are easy to carry and hard to explain.' },
  { lot: 5, name: 'Payday', postcards: { says: 'card' }, letters: 2, lettersAt: { 3: 3, 5: 1 }, extras: ['rollCall'], text: 'Two pay envelopes, and the paymaster will not leave until every one of you has signed for something.' },
  { lot: 6, name: 'The night shift', letters: 2, lettersAt: { 3: 3 }, whistle: 6, whistleAt: { 3: 7, 5: 6 }, text: 'Two letters off the late truck, and the plant whistle goes when it goes, whether you are finished or not.' },
  { lot: 7, name: 'Inspection day', postcards: { shared: 3 }, letters: 3, lettersAt: { 3: 4, 5: 2 }, ranks: 'oneAce', text: 'A stack of letters, one of them nearly nothing, and a man in a grey coat outside counting bicycles.' },
  // ── Circuit 2: Postmarks ──
  { lot: 8, name: 'First class', letters: 2, lettersAt: { 3: 4 }, marks: ['first'], text: 'Somebody paid extra. Nobody knows who, and it is better not to find out by being late.' },
  { lot: 9, name: 'General delivery', postcards: { says: 'count' }, letters: 3, lettersAt: { 3: 4, 5: 2 }, extras: ['turnedUp'], text: 'One letter is held at the window for whoever asks first. The first card led in its suit turns out to be the one.' },
  { lot: 10, name: 'Last post', letters: 3, lettersAt: { 3: 5, 5: 2 }, marks: ['last'], extrasAt: { 5: ['deadDrop'] }, text: 'One letter must arrive after everything else is settled. It is an apology, and timing is most of an apology.' },
  { lot: 11, name: 'Carbon copies', postcards: { says: 'card' }, letters: 3, lettersAt: { 3: 5, 5: 2 }, marks: [1, 2], extrasAt: { 5: ['count'] }, text: 'The original has to land before its copy, or the copy becomes the original and the lawyers start again.' },
  { lot: 12, name: 'Piecework', letters: 2, lettersAt: { 3: 3, 5: 1 }, extras: ['count'], text: 'Paid by the pickup. One of you names a number at the gate, and the foreman has a pencil.' },
  { lot: 13, name: 'The decoy', letters: 1, lettersAt: { 3: 2 }, extras: ['lieLow'], text: 'One letter, and one of you walks the long way round with an empty bag. Whoever is watching should watch that one.' },
  { lot: 14, name: 'The chain letter', postcards: { shared: 2 }, letters: 3, lettersAt: { 3: 5, 5: 2 }, marks: [1, 2, 3], extrasAt: { 5: ['turnedUp'] }, text: 'Break the chain and seven years of bad luck go to the previous sender. He has had fourteen already.' },
  // ── Circuit 3: Lying low ──
  { lot: 15, name: 'Followed', letters: 2, extras: ['lieLow'], text: 'One of you was followed here. That one touches nothing tonight and looks bored doing it.' },
  { lot: 16, name: 'The quota', letters: 3, lettersAt: { 3: 4, 5: 2 }, extras: ['count'], text: 'The union allows exactly so many pickups a night. Name the number and hit it.' },
  { lot: 17, name: 'Sick leave', postcards: { says: 'count' }, letters: 3, lettersAt: { 3: 4, 5: 2 }, extras: ['lieLow'], text: 'Three letters and a courier with a note from a doctor nobody has met.' },
  { lot: 18, name: 'The quiet partner', letters: 2, lettersAt: { 5: 1 }, extras: ['count', 'lieLow'], text: 'One of you counts, one of you vanishes, and the mail still has to go.' },
  { lot: 19, name: 'Roll call', postcards: { says: 'card' }, letters: 3, lettersAt: { 3: 5, 5: 2 }, extras: ['rollCall', 'count'], extrasAt: { 5: ['rollCall'] }, text: 'The inspector reads every name off the sheet. Every name had better have signed for something, and one of you for an exact amount.' },
  { lot: 20, name: 'The lookout', postcards: { shared: 2 }, letters: 2, marks: ['first'], extras: ['lieLow'], text: 'Someone stands at the corner all night with clean hands. The First goes out before the corner gets cold.' },
  { lot: 21, name: 'Timesheets', letters: 2, lettersAt: { 3: 3 }, extras: ['splitShift'], text: 'Two of you signed for the same night’s work. The sheets had better match, and neither may be blank.' },
  // ── Circuit 4: Hand delivery ──
  { lot: 22, name: 'Small change', letters: 3, lettersAt: { 3: 6, 5: 2 }, extras: ['smallChange'], text: 'Somebody has to pay the toll with the smallest coin in the purse, and the toll-keeper has to take it.' },
  { lot: 23, name: 'By hand', postcards: { says: 'card' }, letters: 3, lettersAt: { 3: 6, 5: 2 }, extras: ['handDelivery'], text: 'The client will not use the box. The card goes across a table, face to face, and it has to look like it belongs there.' },
  { lot: 24, name: 'The hollow tree', letters: 4, lettersAt: { 3: 6, 5: 2 }, extras: ['deadDrop'], text: 'One card is not to be delivered at all. Leave it where it will be found, on a trick it has no business in.' },
  { lot: 25, name: 'Witnesses', letters: 2, lettersAt: { 3: 4 }, extras: ['handDelivery', 'handDelivery'], extrasAt: { 5: ['handDelivery'] }, text: 'Two signatures, two witnesses, and neither witness may be seen leaning on the other.' },
  { lot: 26, name: 'The notary', postcards: { says: 'count' }, letters: 3, lettersAt: { 3: 6, 5: 2 }, extras: ['handDelivery', 'deadDrop'], text: 'One document must be seen to arrive under its own power. Another must never be seen to arrive at all.' },
  { lot: 27, name: 'String and brown paper', letters: 2, lettersAt: { 3: 5 }, extras: ['bundle'], text: 'Two of tonight’s letters are tied together for one doorstep. Cut the string and neither of them arrives.' },
  { lot: 28, name: 'The collection plate', letters: 3, lettersAt: { 3: 4, 5: 2 }, extras: ['smallChange', 'lieLow'], text: 'Three letters, a very small offering, and one of you at the back of the church not singing.' },
  // ── Circuit 5: Muted ──
  { lot: 29, name: 'Wrong pigeonholes', letters: 3, lettersAt: { 3: 5, 5: 2 }, blind: true, text: 'The sorter was drunk. The letters are yours now, whoever you are.' },
  { lot: 30, name: 'Poste restante', postcards: { shared: 2 }, letters: 4, lettersAt: { 3: 6, 5: 3 }, extras: ['turnedUp'], extrasAt: { 3: ['turnedUp', 'turnedUp'] }, text: 'A letter is waiting at the counter under no name at all. The first card anyone leads in its suit turns out to be it.' },
  { lot: 31, name: 'One call', postcards: { shared: 1 }, letters: 4, lettersAt: { 3: 6, 5: 2 }, marks: ['last'], text: 'One postcard for the whole table, and the line may be tapped.' },
  { lot: 32, name: 'Radio silence', postcards: { none: true }, letters: 4, lettersAt: { 3: 6, 5: 3 }, extras: ['lieLow'], text: 'Nothing in writing tonight. Watch what the others play and believe it.' },
  { lot: 33, name: 'The blackout', postcards: { none: true }, letters: 4, lettersAt: { 3: 6, 5: 3 }, marks: [1, 2], text: 'The whole district is dark. The order of things still matters to someone.' },
  { lot: 34, name: 'Short of stamps', postcards: { shared: 2 }, letters: 5, lettersAt: { 3: 6, 5: 3 }, text: 'Two postcards between the lot of you. Decide who has something worth saying.' },
  { lot: 35, name: 'The mislaid sack', postcards: { shared: 2 }, letters: 4, lettersAt: { 3: 6, 5: 2 }, blind: true, text: 'A sack turned up behind the boiler. Nobody chose any of this.' },
  // ── Circuit 6: The tail ──
  { lot: 36, name: 'Shaken off', letters: 3, lettersAt: { 3: 5, 5: 2 }, extras: ['noRepeat'], text: 'Never the same face on two corners running. Hand it on and keep walking.' },
  { lot: 37, name: 'Front door', postcards: { says: 'count' }, letters: 4, lettersAt: { 3: 6, 5: 3 }, extras: ['firstTrick'], text: 'Someone has to walk in first as if they own the building, and it cannot be the Postmaster, whom the doorman knows.' },
  { lot: 38, name: 'Closing time', letters: 3, lettersAt: { 3: 4, 5: 2 }, marks: ['first'], extras: ['tail', 'lieLow'], text: 'First in, last out, and one of you never there at all.' },
  { lot: 39, name: 'Quiet horns', letters: 4, lettersAt: { 3: 6, 5: 3 }, extras: ['quietHorns'], text: 'The horns stay in their cases. Anything loud tonight and the neighbours write letters of their own.' },
  { lot: 40, name: 'Relay', postcards: { says: 'card' }, letters: 3, lettersAt: { 3: 4, 5: 2 }, extras: ['noRepeat', 'count'], extrasAt: { 3: ['noRepeat'] }, text: 'A relay: nobody runs two legs together. Drop the baton and the night is over.' },
  { lot: 41, name: 'The smallest horn', letters: 4, lettersAt: { 3: 6, 5: 3 }, extras: ['hornOne'], text: 'The least of the four has to carry a letter home, once, with the other three looking away.' },
  { lot: 42, name: 'The procession', postcards: { says: 'count' }, letters: 4, lettersAt: { 3: 6, 5: 2 }, marks: [1, 2], extras: ['quietHorns', 'handDelivery'], text: 'In order, in silence, and one item carried in on its own cushion.' },
  // ── Circuit 7: Lot 49 ──
  { lot: 43, name: 'The long round', postcards: { shared: 2 }, letters: 5, lettersAt: { 3: 6, 5: 3 }, marks: ['first', 'last'], extras: ['rollCall'], extrasAt: { 5: [] }, text: 'The first address is across the street, the last is across the river, and everybody walks some of it.' },
  { lot: 44, name: 'The night desk', postcards: { none: true }, letters: 3, lettersAt: { 3: 5, 5: 2 }, extras: ['splitShift', 'turnedUp'], text: 'No talk. Two of you split the night evenly, and one letter is not addressed until somebody asks for it.' },
  { lot: 45, name: 'Five addresses', letters: 5, lettersAt: { 3: 6, 5: 3 }, whistle: 6, whistleAt: { 3: 7, 5: 6 }, text: 'Five letters. No tricks to it, apart from all of them, and the whistle.' },
  { lot: 46, name: 'Lost property', postcards: { shared: 2 }, letters: 4, lettersAt: { 3: 5, 5: 3 }, blind: true, extras: ['lieLow'], text: 'Unclaimed for a year and a day, which makes it yours, and one of you is not here.' },
  { lot: 47, name: 'The ledger', postcards: { says: 'count' }, letters: 4, lettersAt: { 3: 6, 5: 2 }, marks: [1, 2, 3], extras: ['smallChange', 'deadDrop'], text: 'Entries in order, a column that must balance to the penny, and one page that was never in the book.' },
  { lot: 48, name: 'The estate', letters: 4, lettersAt: { 3: 5, 5: 3 }, marks: [1, 2, 3], extras: ['handDelivery', 'lieLow'], text: 'A will, three codicils in order, one bequest in person, and an heir who must not be seen to want anything.' },
  { lot: 49, name: 'Lot 49', letters: 3, marks: ['first', 'last'], extras: ['hornOne', 'lieLow'], text: 'The auctioneer clears his throat. Everything you have carried was on its way here.' },
];

export const LAST_LOT = LOTS.length;

/** The lot with this number; a number off either end is held to the nearest lot. */
export const lotAt = (n: number): LotSpec => LOTS[Math.min(LAST_LOT, Math.max(1, Math.floor(n))) - 1]!;
