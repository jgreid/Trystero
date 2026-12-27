# Testing Trystero — the tester kit

Thank you for playing. This page is everything a tester needs: where the game
is, what to expect, two scripts (a solo pass and a four-device remote session)
and how to report what you find. It is linked from the app's welcome screen
("read the tester guide"); `docs/RUNBOOK.md` is the host's companion.

**Host:** Jeff, whoever sent you the link. The public site's **report a
problem** copies a report with the diagnostics in it: paste it into a message
to him.

## Where

- **URL:** <https://trystero.tearsinrain.ai/> (production, deployed by hand
  from Actions → Deploy; `https://staging.trystero-ui.pages.dev` follows
  `main`). The older `https://trystero-ui.pages.dev/` still works, but each
  address keeps its own saved progress: carry yours across with Settings →
  Save.
  Use only those addresses: a preview address or a `localhost` build cannot join
  the public tables.
- **An invite link** from a friend lands you at their table; you never need
  the address itself.
- **Developers**: `npm install && npm run dev`, then `http://localhost:5173`
  (`README.md` "Quick start"; `docs/QUICKSTART_WINDOWS.md` for Windows). Online
  play from a local build needs a server address in Settings → Network.

**Browsers.** Chromium, Firefox and WebKit (Safari's engine) are tested
automatically on a Linux machine: desktop on all three, and a phone layout
with iPhone metrics on Chromium and WebKit. That is Safari's engine, not
Safari on a phone, so reports from a real **iPhone or iPad**, Android Chrome,
Safari on a Mac, and a messaging app's built-in browser are the most valuable. Write the browser and OS version in every
report. The layout switches to phone mode below tablet width; a phone held
sideways has a one-screen table of its own.

## What to expect

- **Twenty-four trick-taking games** (Sloppy Seconds, Whist, Cutthroat Whist, Oh
  Hell, Hearts, Maxwell's Demon, Diminishing Whist, Spades, Bridge, Duplicate Bridge (IMPs),
  Euchre, Knockout Whist, Ninety-Nine, Black Maria and Skat for three players, Five
  Hundred, Romanian Whist, Contract Whist, Pitch, Bid Whist, Pinochle, Rook, Under the Rose, and The Muted Horn, where three to five play on one side) against bots, with a rules page and a per-game intro. The welcome screen opens on nine of them; **The back room** on the same screen holds fourteen more, and Duplicate Bridge is a choice on Bridge's own page. Settings (the **settings** button, or
  `,` on a keyboard) changes the game, the bots, the theme and the target
  score; **change game** in the header, or `?`, reopens the welcome screen.
- **Play with friends** (one to three; up to five at a table of six), from a game's intro, beside **Play the bots**.
  Choose how many friends are coming and your name, then **create table**;
  bots take the remaining seats for the whole match. The waiting room has one
  **send the invite** button and the table's chairs, yours at the bottom.
  Until the cards are out anyone can change chairs: **Be partners** on an
  opponent's chair in a partnership game, **Sit here** elsewhere. When two or
  more people are at a full table the cards wait for anyone to press **Deal
  the cards**; with chairs still open, **Deal now** seats bots in them. A friend
  who opens the invite sees who invited them and is asked their name before
  taking the seat. A read-only **watch** link seats nobody; it is under
  "more: the links themselves" in the waiting room, before the deal.
- **The table keeps going.** A player whose connection drops is shown as
  *away*; 90 s later a stand-in bot plays their seat until they come back,
  and their return takes it over. A lone human whose friends have all gone is
  *not* played out by the bots: the table waits until someone is there.
- **Reconnecting is automatic.** A phone that slept, a laptop that changed
  Wi-Fi, a tab that was backgrounded: the banner says "Reconnecting…
  (attempt n)" and the same hand resumes. How fast the *others* see you as
  away depends on whether your phone closed the connection or just went
  silent; that is one of the things we are measuring (remote script, step 5).
- **One seat, one browser.** The invite opened in a second tab of the same
  browser stops the first tab with "This table is open in another tab or app
  on this device." and a **take over here** button. The invite opened in a
  *different* browser or app (a messaging app's browser, then Safari) is a
  second player: it reads "This table is full" and the seat stays with the
  first browser. Go back to it.
- **A table that is gone.** A link to a table that no longer exists reads
  "This table isn't reachable. It may have ended, or the address may be
  wrong." after a few seconds; **Start a new table** returns you to the
  welcome screen, where you can create one.
- **Your name.** Set it in the **Play with friends** box (host), on the
  invite's join card (friend), in Settings → Network → **Your name**, or with
  **change your name** in the waiting room (before the deal). The others see it instead of
  "Seat 2".
- **Not there yet** (so you need not report it): accounts or passwords (the
  invite link is the key to the table), chat, spectator counts.

## Before you start

- One browser per person. Open invites in the browser you will keep using.
- Keep the tab open while you play; backgrounding it is fine (that is one of
  the things we are testing). Closing it is "away": after 90 s a bot plays
  your seat until you come back.
- Note the time when something odd happens. The host matches a report to the
  server's log by the build, the table and the minute, so **copy diagnostics
  at the moment of the problem** (it timestamps itself).
- To start clean: **leave table** (under **session ▾** on a phone), then
  clear the site's data in your browser. Everything the app keeps is in the
  browser's local storage: your settings, the saved local match, and one
  player key per table. Two players on one machine need a private window or a
  second browser.
- Replaying a local deal: `?seed=N` on the address gives the deal with that
  seed without touching your saved match; the seed is in Settings → Rules →
  **copy diagnostics** (local play only).

## The local checklist (about 40 minutes, solo, any device)

A manual pass over the surface no headless test covers. Pass = the expected
result on your device without a reload; anything else = fail, with an issue
number.

| # | Step | Expected |
|---|---|---|
| 1 | From the welcome screen play one full hand in at least three games (every game if you have time); **change game** reopens the picker. | Every game deals, plays to the hand summary, and **Continue** deals the next hand. |
| 2 | Hot-seat: Settings → Bots → set **North** to Human (South already is). | A "pass the device" screen appears whenever the turn passes between the two humans. |
| 3 | Finish a hand, then **Replay hand** on the summary (local play only). | The replay scrubber steps through every trick (prev / slider / next). |
| 4 | Settings → Bots → all four seats bots; **run 50** in the Observation panel beside the table. | The Tournament summary opens when the 50 hands finish. |
| 5 | Settings → Visual → theme **light**; reload. | The theme stays light. |
| 6 | Settings → Bots → South = `strategist`; open **Advanced: for testing** and turn **Show bot reasoning** on. | The reasoning panel updates each turn. |
| 7 | Hearts, **Show speech bubbles** on (Settings → Bots). | Bot lines fire on plays, the pass and the Q♠. |
| 8 | Keyboard only: Tab to the hand, Enter or Space to play; a screen reader on if you have one; Settings → Visual → reduced motion. | A whole hand is playable without a mouse; tricks are announced; nothing animates with reduced motion on. |
| 9 | On a phone, portrait and sideways. | No sideways scrolling anywhere; held sideways the whole table is one screen (the header's buttons beside the goal line, the hand in one row) and nothing scrolls; the fan stays in reach; one tap plays a card and a quick second tap never zooms the page. |
| 10 | Mid-match: Settings → Save → **Save a file** (or **Copy a code**). Then open the site in a private window or on another device, start any game, and in Settings → Save **Choose a file** (or paste the code and **Read the code**) → **Restore it**. | The page says what the save holds, reloads, and the first device's match, settings and records are there. On an iPhone, say where the saved file went and whether you could find it again. |
| 11 | With the site open once, turn on airplane mode and reload the page (or open it from the Home Screen). Pick a game and play a hand. | The site opens, the type looks as it did, the bots play and the hand finishes. After a new version is deployed, an open page shows "A new version of Trystero is ready" with **Update**; taking it reloads into the same match. |

| Date | Build | Device / browser | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| _(pending)_ | | | | | | | | | | | | | | |

## The remote script (four devices, about 30 minutes)

Four people on the published address, with the host watching only the server
log (`docs/RUNBOOK.md` "Watching the logs"). **A** hosts on a laptop and
stays seated throughout (only a seated player can start the next match);
**B** is on an iPhone (steps 5–7 need a phone); **C** and **D** on anything,
and D also has a second browser or a private window for the watch link.
Steps 5–7 test a sleeping phone, a silent connection and a second tab; step
12 tests a player left alone.

| # | Step | Expected |
|---|---|---|
| 1 | A: Hearts intro → **Play with friends** → press **3**, type a name → **create table**. A presses **send the invite**, and copies the **Spectator link** from "more: the links themselves" now (it disappears once cards are dealt). | A waits in a room that reads "Waiting for 3 friends to join", with A's name and three open seats. |
| 2 | B, C, D open the invite. | Each sees "A invited you to Hearts", types a name and presses **join the table**; A's seat list fills with their names; the table deals when the fourth sits. |
| 3 | D opens the Spectator link in a different browser or a private window. | D watches the table with no seat. |
| 4 | Play two hands. | Cards, passes and the hand summary reach everyone; the trick counter matches on every device. |
| 5 | B: airplane mode for two minutes, then back. | B: the banner reads "Reconnecting… (attempt n)", then the same hand is live again. Others: B's seat chip turns AWAY, then BOT 90 s later, and back to B on return. **Record how long AWAY took to appear** after airplane mode went on (it may be slow: a phone that goes silent without closing the connection is noticed late by the server). |
| 6 | B: background the app for two minutes with the connection alive (no airplane mode), then return. | B: within about 10 s the banner shows "Reconnecting…" or the table is already live. Others: note whether the table waited on B's turn, and for how long. |
| 7 | B: open the invite in a **second tab of the same browser**. | The first tab reads "This table is open in another tab or app on this device." with **take over here**, and nothing reconnects on its own; **take over here** moves the seat back to the first tab, and the second tab shows the same notice. |
| 8 | C: **leave table** (under **session ▾** on a phone). | Within a second or two C's seat chip reads BOT and play continues. C is back in local play. |
| 9 | D's watch window: background it for a minute, return. | Still watching, no seat. |
| 10 | A: **end match** → **yes, end it**. | A reads "You ended the match."; B and D read "Match ended early by A's name"; the scores so far stay on the board. |
| 11 | A: **play again**. B and D open A's new invite; C rejoins with it too. After at least a minute, someone opens the **old** invite. | A new table at a new address, dealt when all four are in. The old address offers a fresh waiting table. |
| 12 | A, alone: Settings → Network → Bot seats **3** → **create Hearts match** → **go to the table**; make sure no watch link is open; then turn Wi-Fi off (or close the tab) for two minutes and come back. | On return the bots have *not* played the match out: play stopped at A's turn. The server log shows `stand-in-deferred`. |

Record one row per run: the date, the build (the "Trystero 5.2.1 (abc1234)"
line at the foot of Settings → Rules), each device with browser and OS
version, pass/fail per step, and the issue number for any failure.

| Date | Build | Devices | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | AWAY delay (step 5) | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| _(pending)_ | | | | | | | | | | | | | | | | first run on a public deploy |

## How was that hand?

After each hand (and at the end of a match) the summary asks **How was that
hand? 👍 👎**. Tap one; it is sent straight away, with the game, the bots at
the table and the score. If you like, add a line about why (what made it fun,
what fell flat) and press **send**. It is optional and never holds up the
next hand, but it is the most useful thing you can give: it tells us which
games are actually fun, which the bots alone cannot. Bugs still go through
"report a problem" below.

## Beta games

A game marked **beta** on the home screen (Under the Rose is the first) is
playable but its rules are still being tuned, and it asks for more than a
thumb: after each hand its summary puts **one question**, with two or three
answers to tap, about the thing we are least sure of (could you read the
others' bids, was your call a read or a guess, did the hidden card matter),
and one at the end of the match (would you play it again). One tap answers
it; a line of your own after it is worth ten taps. The questions change as
the rules do. They live in `src/ui/data/beta.ts`, one entry a game.

A note to send with the link:

> Under the Rose is a new card game of ours, in beta at
> https://trystero.tearsinrain.ai (pick it on the first screen). Every hand
> is face up but for one card each, every bid is a secret, and you win by
> catching someone's bid out. A match with the bots takes about ten minutes;
> "Play with friends" seats the four of us at one table. After each hand it
> asks one question: please answer it, and say in the box under it anything
> you would change. Tell me whether catching a bluff felt good, and whether
> you ever felt like bluffing.

**Trying a test rule together.** A rule on trial is a house rule: turn it on
in Settings → Game (Under the Rose: "A made bid is worth 5", "A right call
pays double") and then create the table with "Play with friends". The table
plays the rules of whoever created it; the friends box names them before the
table is made, and everyone sees "House rules: …" while the table waits and
beside the scores during play. Answers to the beta questions are tagged with
the rules that were on.

## How to report

1. **Settings → Rules → report a problem** opens a new GitHub issue (sign in
   first) with the report's sections and the diagnostics already filled in.
   Write what you did, what you expected and what you saw, name your device
   and browser, then submit. The same link is under **connection details** on
   a remote table and on the crash screen.
2. If you would rather write it elsewhere first, **copy diagnostics** (same
   places) puts the block on your clipboard; paste it into the issue's
   Diagnostics section as is.
3. Without a GitHub account: send the diagnostics block and your notes to the
   host.

The diagnostics block always names the build (version and commit), your
browser, screen size and the time (UTC). Local play adds the game, the deal
seed, the phase and the scores. A remote table adds the table's address, your
seat and a short **player tag** — never your player key, which is your only
key to the seat. A crash adds the error and the top of the stack. The link
hands the block to GitHub's new-issue form and nothing else leaves your
browser; the app has no analytics. (The 👍 👎 above is the one thing the
app sends on its own, and only when you tap it.)

## For the host

**Order of events.** Merge the release → finish the one-time Cloudflare
setup (`docs/RUNBOOK.md` "Before the first deploy") → `git tag v5.2.1 &&
git push origin v5.2.1` (deploys production) → the runbook's smoke checks →
fill in the URL above → run the remote script once → two-week cycles until
the exit criteria hold. Fixes found during testing ship as patch tags (`v3.1.x`).

**Severity.** Set a label when you triage; testers' issues may arrive with
only the `bug` label.

- **P0** — a table cannot continue or is lost, a crash screen, a player's
  key or cards exposed. Fix before anything else; redeploy when fixed.
- **P1** — a step of either script fails, a score is wrong, a reconnect
  needs a reload. Fix within the cycle.
- **P2** — cosmetic, wording, a layout nit. Batch for the next tag.

**Cadence.** Two-week cycles: the host triages every Monday, fixes land on
`main` during the week (staging deploys on every push), and a `v3.1.x` tag
on Friday redeploys production. Run the remote script at least once per cycle
and before each tag, one row per run in the table above. Tally the server log
weekly (`docs/RUNBOOK.md` "The weekly tally" names the log line for each
column).

**Stall** means a seat the table is waiting on for more than two minutes
while that player is connected, or any table that cannot continue without a
reload. **Crash report** means an issue whose title starts with "Crash".

**Exit.** Testing ends, and the cycle is closed, when all four hold over one
full two-week cycle:

- [ ] ≥ 10 remote matches completed (played to the end, not ended early) by
  ≥ 3 groups with zero stalls
- [ ] zero open P0 / P1 issues
- [ ] no crash report in the cycle
- [ ] the `mobile` rows of the nightly **e2e repeat** workflow show zero
  failures for 14 consecutive nights (its job summary, or no `mobile` row in
  the "Nightly e2e flake report" issue)

| Cycle | Dates | Matches created / completed / abandoned | Groups | Stand-ins | Reconnects | Stalls | Open P0/P1 | Crash reports | Mobile e2e (nights green) |
|---|---|---|---|---|---|---|---|---|---|
| 1 | _(pending)_ | | | | | | | | |
