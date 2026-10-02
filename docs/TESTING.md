# Testing Trystero — the tester kit

Thank you for playing. This page is everything a tester needs: where the game
is, what to expect, two scripts (a 20-minute solo pass and a 30-minute
four-device remote session) and how to report what you find. It is linked from
the app's welcome screen ("read the tester guide"), and `docs/RUNBOOK.md` is
its operator-side companion.

## Where

- **The public build** is the Cloudflare Pages site the deploy workflow
  publishes (`.github/workflows/deploy.yml`; the project name is the
  `PAGES_PROJECT` variable, the address is `https://<project>.pages.dev` unless
  a custom domain is attached). The host fills the address in here once the
  first tag has deployed: **URL: _(pending — V3_RELEASE_READINESS gate 3)_**.
- **An invite link** from a friend lands you straight at their table; you
  never need the address itself.
- **Local development**: `npm install && npm run dev`, then `http://localhost:5173`
  (`README.md` "Quick Start"; `QUICKSTART_WINDOWS.md` for Windows).

Any current browser works: Chrome, Safari, Firefox, Edge, on a laptop or a
phone. The layout has a phone mode below tablet width and when a phone is held
sideways.

## What to expect

- **Nine trick-taking games** (Sloppy Seconds, Whist, Oh Hell, Hearts, Wizard,
  Diminishing Whist, Spades, Bridge, Bridge IMPs, Euchre) against bots, with a rules
  page and a per-game intro. Settings (`,`) changes the game, the bots, the
  theme and the target score.
- **Play online with 1–3 friends** from any game's intro when the build knows
  its server. The host creates a table, the other seats are bots until friends
  arrive by the invite link, and a second, read-only **watch** link seats
  nobody.
- **The table keeps going.** A player whose connection drops is shown as
  *away*; after 90 s a stand-in bot plays their seat until they come back, and
  their return takes it over. A lone human whose friends have all gone is
  *not* played out by the bots: the table waits until someone is there.
- **Reconnecting is automatic.** A phone that slept, a laptop that changed
  Wi-Fi, a tab that was backgrounded: the banner says "Reconnecting…" and the
  same hand resumes. A table opened in a second tab on the same device stops
  the first with "This table is open in another tab" and a **take over here**
  button. A link to a table that no longer exists says so and offers a new
  table.
- **Your name.** Set it in Settings (`,`) → Network, beside **Play online**,
  or on the waiting panel of a table; the others see it instead of "Seat 2",
  and a change while seated shows at once.
- **Things that are not there yet** (so you need not report them): accounts
  or passwords (the invite link is the key to the table), chat and spectator
  counts. The full list is `ROADMAP.md`.

## Before you start

- One browser per person. An invite opened in a messaging app's built-in
  browser and then again in Safari is two players to the table; the first one
  holds the seat. Go back to it, or wait 90 s for the seat to free.
- Keep the tab open while you play; backgrounding it is fine (that is one of
  the things we are testing), closing it is "away".
- Note the time when something odd happens. The host can match a report to
  the server's log by the build, the room and the minute.

## The 20-minute local checklist

A manual pass over the surface no headless test covers. Solo, any device.

1. Cycle each game from the welcome modal, play one full hand each.
2. Hot-seat: Settings → Bots → swap **two** seats to `human` and confirm the
   hand-off curtain appears between turns.
3. Replay: finish a hand, click **Replay** on the summary modal, scrub
   through tricks.
4. Tournament: Settings → Bots → set all four seats to bots, then click
   **Run 50**. Confirm the cumulative stats modal opens.
5. Settings persistence: change theme to **light**, reload — theme stays.
6. Strategist reasoning: Settings → Bots → seat 0 = `strategist`, and on the
   same tab enable **Show bot reasoning**; watch the panel update per turn.
7. Speech bubbles: leave bot seats with default strategies, watch the
   per-personality lines fire across plays / passes / queens.
8. On a phone: no sideways scrolling anywhere; the fan stays in reach at the
   bottom; a fast double tap on a card plays it (and does not zoom).

## The 30-minute remote script (four devices, at least one phone)

The plan's beta script (`V3_HARDENING_PLAN.md` §8) with the three steps the
readiness review added (R1, R2, R4). Four people: **A** hosts on a laptop,
**B** is on a phone, **C** and **D** on anything. Run it against the deployed
build, with the host watching only the server log (`docs/RUNBOOK.md`).

| # | Step | Expected |
|---|---|---|
| 1 | A: pick Hearts → **Play online with 3 friends** → create table. | A is at a waiting table with three bot seats and an invite. |
| 2 | A shares the invite from the share sheet (phone) or the copy button. B, C, D open it. | Each lands in a seat as they arrive; the bots leave; the table deals when all four are in. |
| 3 | Play two hands. | Cards, passes and the hand summary reach everyone; the trick counter matches on every device. |
| 4 | B: airplane mode for two minutes, then back. | B's seat reads *away*, after 90 s a stand-in plays it; B's return takes the seat back in the same hand. |
| 5 | C: **leave table** for good. | C's seat is a stand-in on the next tick; play continues. |
| 6 | D opens the **watch** link in a second browser, backgrounds it for a minute, returns. | The spectator still sees the table, with no seat. |
| 7 | A: **end match**. | Everyone sees the match end as abandoned, with the scores so far. |
| 8 | A: **play again**. | A fresh table at a new address; the old address hosts a new match a minute later. |
| 9 | **R1** — B opens the invite a second time on the same phone (a second tab, or the messaging app's browser and then Safari). | The first tab stops with "This table is open in another tab or app on this device" and **take over here**; nothing reconnects on its own; **take over here** brings the seat to the new tab. |
| 10 | **R2** — B backgrounds the app for two minutes with the connection alive (no airplane mode), then returns. | Within about 10 s of returning the banner shows "Reconnecting…" or the table is already live; the seat was never stuck on a dead connection for the others. |
| 11 | **R4** — A plays solo against three bots and backgrounds the app for two minutes. | On return the match has *not* been played out: the table waited (nobody else was there). |

Record the outcome per step here, one row per run (date, build from Settings →
Rules, devices, pass/fail per step, and the issue number for any failure):

| Date | Build | Devices | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| _(pending)_ | | | | | | | | | | | | | | first run: gate 3, on the 3.0.0 release (the owner tagged before the beta) |

## How to report

1. **Settings (`,`) → Rules → report a problem** opens a GitHub issue with the
   bug-report template and the diagnostics block already filled in. Write what
   you did, what you expected and what you saw, then submit. The same link is
   under **connection details** on a remote table and on the crash screen.
2. If you would rather write it elsewhere first, **copy diagnostics** (same
   places) puts the block on your clipboard; paste it into the issue's
   Diagnostics section as is.
3. Without a GitHub account: send the diagnostics block and your notes to the
   host, who files it.

The diagnostics block names the build (version and commit), the game, the deal
seed, the phase, the room address and a short **player tag** — never your
player id, which is your only key to the seat. On a crash it also carries the
error and the top of the stack. Nothing is sent anywhere until you submit the
issue; the app has no analytics.

## For the host: cadence and exit criteria

Two-week cycles (V3_HARDENING_PLAN G4): triage Monday, fix, redeploy from a
tag Friday. Each week, tally the server log once by hand (G3, `docs/RUNBOOK.md`):
matches created, completed, abandoned, stand-ins, reconnects.

The testing cycle exits (V3_RELEASE_READINESS 4.4; `v3.0.0` was tagged ahead
of it, so what the cycle finds is 3.0.x) when all four hold from at least one
full cycle:

- [ ] ≥ 10 remote matches completed by ≥ 3 groups with zero stalls
- [ ] zero open P0 / P1 issues
- [ ] no crash-screen report in the last cycle
- [ ] the mobile Playwright project green for two weeks

| Cycle | Dates | Matches created / completed / abandoned | Stand-ins | Reconnects | Open P0/P1 | Crash reports | Mobile e2e |
|---|---|---|---|---|---|---|---|
| 1 | _(pending)_ | | | | | | |
