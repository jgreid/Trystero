# Privacy: what Trystero keeps, and where

In plain words, for players. This describes the reference deployment and the
code in this repository; someone who runs their own copy answers for theirs.
The short version is in the app under Settings → Save.

**No account, no advertising, no tracking.** There is nothing to sign up for,
no analytics script, no cookie that follows you, and nothing is sold or shared.

## What stays in your browser

Your settings, the match in progress, your records against the regulars, your
daily results and streaks, and your Bridge bid card are kept in this browser's
own storage and nowhere else. Clearing the browser's data for the site erases
them. Settings → Save writes them to a file or a code that you keep, so you
can move them to another device yourself; nobody else holds a copy.

## What reaches a server, and when

Playing alone against the bots sends nothing about your play anywhere.

- **A friends' table.** The name you type, your seat and the cards you play go
  to the table's server so the others can see them. The table is forgotten
  when the match ends, and at the latest a day after everyone has left
  (`PURGE_AFTER_MS` in `worker/src/MatchRoom.ts`).
- **A daily friends board.** The name you gave, your result for the day and
  your streak are kept so the board can show them to the people who have its
  code. Results older than 35 days are dropped (`KEEP_DAYS` in
  `src/wire/dailyLeague.ts`).
- **"How was that hand?"** If you tap a thumb or write a note, it is stored
  with the game, the table's settings and the score, a random id this browser
  made up so two notes from one person can be read together, and the table
  name you chose if you set one. It is read by the person who runs the site,
  to make the games better. Do not put anything private in a note.
- **Error reports.** When the page breaks it says what broke: the error, the
  version, the game, the browser's name and the window's size. There is no
  name or id in it, and the server stores no address for it
  (`src/wire/errorReport.ts`). Settings → Network → Error reports turns it off.

## Others who see a request

Like any website, the companies that deliver it see the request your browser
makes, your network address included: Cloudflare hosts the pages and the
tables, and the typefaces load from Google Fonts.

## Children

Trystero is a card table with no chat between strangers: a friends' table is
reached only by its invite link, and the only words that pass are the names
people type.

## Questions

Write to whoever invited you, or open an issue at
<https://github.com/jgreid/Trystero/issues>. A security problem goes through
`SECURITY.md` instead.
