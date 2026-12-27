# Privacy: what Trystero keeps, and where

In plain words, for players. This describes the reference deployment and the
code in this repository; someone who runs their own copy answers for theirs.
The short version is in the app under Settings → Save.

**No account, no advertising, no tracking.** There is nothing to sign up for,
no analytics script, no cookie that follows you, and nothing is sold or shared.

## What stays in your browser

Your settings, the match in progress, your records against the regulars, what
a regular remembers about you (if you turned that on), your
daily results and streaks, and your Bridge bid card are kept in this browser's
own storage and nowhere else. Clearing the browser's data for the site erases
them. Settings → Save writes them to a file or a code that you keep, so you
can move them to another device yourself; nobody else holds a copy.

## What reaches a server, and when

Playing alone against the bots sends nothing about your play anywhere, unless
you turn on one of the two Claude switches below. Both are off until you do.

- **A friends' table.** The name you type, your seat and the cards you play go
  to the table's server so the others can see them, and so do the house
  rules of the table you create. The table is forgotten
  when the match ends, and at the latest a day after everyone has left
  (`PURGE_AFTER_MS` in `worker/src/MatchRoom.ts`).
- **A daily friends board.** The name you gave, your result for the day and
  your streak are kept so the board can show them to the people who have its
  code. On the Bridge board the calls and cards you played go with the result,
  so a friend who has played the same deal can open your play beside theirs;
  nobody is sent them before playing it. Results older than 35 days are
  dropped, the plays with them (`KEEP_DAYS` in `src/wire/dailyLeague.ts`).
- **"How was that hand?"** If you tap a thumb, answer a beta game's question
  or write a note, it is stored
  with the game, the table's settings and the score, a random id this browser
  made up so two notes from one person can be read together, and the table
  name you chose if you set one. It is read by the person who runs the site,
  to make the games better. Do not put anything private in a note.
- **Error reports.** When the page breaks it says what broke: the error, the
  version, the game, the browser's name and the window's size. There is no
  name or id in it, and the server stores no address for it
  (`src/wire/errorReport.ts`). Settings → Network → Error reports turns it off.

- **Regulars who remember you** (Settings → Bots, off unless you turn it on).
  When a match of Hearts or Spades ends, the app sends that match's scores, a
  line about each hand (who took the queen of spades, what was bid and taken,
  a play of yours the cards show you could have made otherwise), your record
  against one regular and that regular's notes about you. Claude, an AI model
  made by Anthropic, writes the regular's closing line and rewrites the notes.
  The notes come back to this browser and are kept nowhere else: a seat's card
  shows them, and "Forget" removes a line or all of them. Your name is never
  sent (you are "You"), and the server stores nothing from the request.
- **A Claude seat at Hearts** (Settings → Bots, off unless you turn it on).
  Each time that seat plays, its own hand and the cards already played are
  sent so Claude can choose a card. Your hand is never sent.

## Others who see a request

Like any website, the companies that deliver it see the request your browser
makes, your network address included: Cloudflare hosts the pages and the
tables, and the typefaces load from Google Fonts. With a Claude switch on, the
facts listed above also pass to Anthropic, which answers them and keeps them
under its own API terms; no address or id of yours goes with them.

## Children

Trystero is a card table with no chat between strangers: a friends' table is
reached only by its invite link, and the only words that pass are the names
people type.

## Questions

Write to whoever invited you, or open an issue at
<https://github.com/jgreid/Trystero/issues>. A security problem goes through
`SECURITY.md` instead.
