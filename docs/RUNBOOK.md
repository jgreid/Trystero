# Trystero runbook

This is for the person running a deployment: the Cloudflare Worker, its
Durable Objects and the Pages UI. For the wire protocol and the Worker's
design, see [`STAGE3_PROTOCOL.md`](../STAGE3_PROTOCOL.md); the tester kit is
[`TESTING.md`](./TESTING.md).

## Before the first deploy

A new deployment (your own fork, your own Cloudflare account) needs this
one-time setup. Until `DEPLOY_ENABLED` is set (step 4) the Deploy workflow
skips every run; pull-request CI rehearses only the Worker bundle
(`wrangler deploy --dry-run` for both environments, without the `--var`s) and
the UI build under the bundle budgets.

Do these in order. Terms: **`<account>`** is the account's `workers.dev`
subdomain (Cloudflare dashboard → Workers & Pages → Overview → "Your
subdomain"; a fresh account chooses one there first). **`<project>`** is the
Pages project name; the hostname `pages project create` prints is the one to
use (it may carry a suffix). `CLOUDFLARE_ACCOUNT_ID` is on the dashboard's
Overview sidebar.

1. **Tooling, once.** `cd worker && npm ci && npx wrangler login`.
2. **The Pages project.** `npx wrangler pages project create <project>
   --production-branch main` (from `worker/`). Note the hostname it prints.
3. **An API token.** Dashboard → My Profile → API Tokens → Create Token →
   Custom, scopes *Workers Scripts: Edit*, *Cloudflare Pages: Edit*,
   *Account Settings: Read*, this account. Store it as the repository
   **secret** `CLOUDFLARE_API_TOKEN`; store the account id as the secret
   `CLOUDFLARE_ACCOUNT_ID`.
4. **Repository variables.** `PAGES_PROJECT` = `<project>`;
   `DEPLOY_ENABLED` = `true` (exactly that string; until it is set every run
   of the Deploy workflow skips, so set it **before** pushing the tag).
5. **GitHub environments** `production` and `staging`, each with the
   variables `VITE_LOBBY_URL` (that environment's Worker:
   `https://trystero.<account>.workers.dev` and
   `https://trystero-staging.<account>.workers.dev`) and `APP_ORIGIN` (that
   environment's UI origin, **exactly** as the browser sends it: scheme and
   host, no path, no trailing slash — `https://<project>.pages.dev` and
   `https://staging.<project>.pages.dev`). The origin check is an exact match,
   so a wrong value refuses every player with 403. A missing value fails the
   run with a message naming it. Optionally `REPORT_TO`, where **report a
   problem** sends a tester: unset or `host` copies the report for them to
   send to whoever invited them, an email address opens a pre-filled email to
   it, and `github` opens a GitHub issue (and shows the tester-guide link),
   which works only while the repository is public.
6. **Deploy.** The next push to `main` deploys staging. A `v*` tag (for this release, `v5.2.0`)
   deploys production: `git tag v5.2.0 && git push origin v5.2.0`. A tag
   pushed before step 4 was skipped; deploy it with Actions → Deploy → Run
   workflow → the tag, target `production`.
7. **The admin token, per environment, after that environment's first
   deploy** (the purge route does not exist without it):

   ```sh
   cd worker
   TOKEN=$(openssl rand -hex 32)      # keep it in your password manager
   printf '%s' "$TOKEN" | npx wrangler secret put ADMIN_TOKEN --env staging
   printf '%s' "$TOKEN" | npx wrangler secret put ADMIN_TOKEN            # production
   ```

   Without a terminal: dashboard → Workers & Pages → the Worker (`trystero`,
   then `trystero-staging`) → Settings → Variables and Secrets → Add →
   type **Secret**, name `ADMIN_TOKEN`, a long random value (a password
   manager's generator) → Deploy. Secrets survive later `wrangler deploy`s.

Then the checks, from any machine. `W` is the Worker, `UI` its
Pages origin; curl must be forced to HTTP/1.1 for the upgrade checks, because
over HTTP/2 it drops the `Upgrade` header and the Worker answers 426 instead:

```sh
W=https://trystero-staging.<account>.workers.dev      # or trystero.<account> for production
UI=https://staging.<project>.pages.dev                # or <project>.pages.dev
curl -s $W/healthz                                    # {"ok":true,"version":"5.2.0","sha":"<7 chars>","ts":…}
curl -si --http1.1 -H "Connection: Upgrade" -H "Upgrade: websocket" \
  -H "Sec-WebSocket-Version: 13" -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" \
  -H "Origin: https://evil.example" "$W/match/whist/anything/ws?playerId=p" | head -1   # HTTP 403: a foreign origin
curl -si --http1.1 -H "Connection: Upgrade" -H "Upgrade: websocket" \
  -H "Sec-WebSocket-Version: 13" -H "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==" \
  -H "Origin: $UI" "$W/match/whist/anything/ws?playerId=p" | head -1                   # HTTP 404: a room nobody issued
curl -s -H "Origin: $UI" "$W/api/lobby/create-match?game=hearts&bots=1"
#   {"matchId":"…","url":"wss://…/match/hearts/…/ws?bots=1","game":"hearts","bots":1}
npx wrangler tail --env staging                       # one JSON line per create-match and upgrade
```

`version` is the package version and `sha` the deployed commit's first seven
characters; Settings → Rules in the UI shows the same pair, and the two
should match. Open `$UI`, pick a game, **Play with friends** with 1 friend →
**create table** → the table waits with an invite; open the invite on a
phone and join from its card. Then fill the URL into `TESTING.md`, run its remote script with the
tail open and record each step in its table, and tally weekly
(below).

## Is it up, and which build is it?

```sh
curl -s https://<worker-host>/healthz
# {"ok":true,"version":"5.2.0","sha":"abc1234","ts":…}
```

`dev` / `unknown` means the Worker was deployed by hand without
`--var APP_VERSION:… --var GIT_SHA:…` (STAGE3_PROTOCOL "Deploying" has the
by-hand command with every `--var`; without `ALLOWED_ORIGINS` the Worker
refuses every origin).

## Watching the logs

```sh
cd worker
npx wrangler tail                    # production
npx wrangler tail --env staging      # staging
npx wrangler tail --search <matchId> # one room
npx wrangler tail --format json | jq -c '.logs[].message[0] | fromjson? | select(.evt=="upgrade")'
```

Every line is one JSON object with an `evt` field; the table of events is in
STAGE3_PROTOCOL ("Logs"). Rooms are named `gameId:matchId`; to get the
`matchId` from an invite, URL-decode its `ws=` value — the id is the segment
before `/ws`. Players appear as an 8-hex-digit `player` tag, never as their
id: the id is the player's only credential. Times are UTC, as in the
diagnostics block testers paste.

`wrangler tail` is live only. Workers Logs (`[observability]` in
`wrangler.toml`) keeps the same lines in the dashboard, searchable, for the
plan's retention window — a few days on the Free plan — so tally before the
week's lines age out, or save a tail to a file. A `socket-close` for a room
that has already released carries `room: null`, so a `--search <matchId>`
misses it.

## The weekly tally

One row per cycle in `TESTING.md` "For the host". The line behind each
column:

| Column | Count |
|---|---|
| created | `create-match` lines with `status: 200` (rooms, including never-joined ones and every "play again") |
| completed | `match-over` lines |
| abandoned | `abandon` lines with `over: true` |
| stand-ins | `stand-in` lines, one per (room, seat) per hand — a restore after an eviction logs the same stand-in again |
| reconnects | `rejoin` lines, plus `join` lines whose `player` tag already appeared in that room (a page reload joins again rather than rejoining) |
| groups, stalls, open P0/P1, crash reports | from the issues and the testers' tables, not the log |

## "A friend couldn't join"

Ask for the invite link (it holds the room URL) or the room's match id, then
look for their `upgrade` line (`wrangler tail --search <matchId>`) and read
its `status`:

1. **`403`: the origin is not allowed.** The line's `origin` is the page they
   opened. If it is the real UI, it is missing from `ALLOWED_ORIGINS`, which
   comes from the environment's `APP_ORIGIN` variable in GitHub (exact
   match: scheme and host). A preview deployment or `localhost` build is
   refused by design. A `room-refused` line with `reason: bot id` means the
   URL carried one of the room's own fill-bot ids. No `upgrade` line at all
   means their browser never reached the Worker: a wrong server address in
   Settings → Network, or a network that blocks WebSockets.
2. **`404`: the room does not exist.** With a `room-refused` line
   (`reason: not issued`), the URL was typed by hand or truncated when it
   was shared, or the room was purged after 24 h idle: create a new match.
   Without one, the game id in the URL is not a shipped game.
3. **`400`**: the `playerId` is missing or over 64 characters; **`426`**:
   no `Upgrade` header (a plain browser visit to the room URL, or curl over
   HTTP/2).
4. **`429`**: that IP opened more than 60 connections to that room in a
   minute, usually a reconnect loop or a script.
5. **`503`** with a `room-full` line: 32 player sockets (or, with
   `role: spectator`, 32 watchers) are already open. Watchers never use the
   players' allowance.
6. **`101` but no seat.** The upgrade worked; look at the room's next lines.
   A `join` with `seat: null` means the table was full: four seats bound
   (`seated: 4`). They can open the spectator link instead, or wait for a
   player to leave. A seated player who dropped keeps their seat, and their
   `rejoin` reclaims it from the same browser.

Also useful:
- `stand-in` / `stand-down`: a player went away for 90 s (or sent `leave`
  mid-match, which gets a stand-in at once) and a bot took the seat, then
  they came back.
- `stand-in-deferred`: a player went away for 90 s but nobody else is at the
  table (no other human connected, no spectator), so the table waits for
  them instead of having bots play it out; the takeover happens the moment
  someone arrives.
- `room-woken`: a hibernated room (quiet, sockets still open) came back into
  memory for the next message. Normal; `restored: false` means it had no
  record (only watchers).
- `socket-idle` and a close `1001 idle timeout`: a socket sent nothing, not
  even the 45 s keepalive, for 10 minutes (usually a phone that slept or
  lost its network without closing). The player's seat is away and their
  reconnect resumes it. Until that sweep, a phone that went silent without
  closing its connection still reads as connected to the others — which is
  why the tester kit asks how long AWAY took to appear.
- Close codes: `1000 match over` (a finished match releases the room a
  minute later) and `1000 room purged`; `1001 idle timeout`; `1003 decode
  failed: <code>` (a frame the schema rejects; for
  `wire-version-mismatch` an `error` frame goes first so the browser offers
  "reload" — a `decode-failed` line names the code); `1008 playerId
  mismatch` (a client sent another player's id; `player-mismatch` line),
  `1008 spectator socket cannot take a seat`, `1008 too many messages` (a
  40-message burst, then 20/s; a `rate-limited` line names it); `1009`: a
  frame over 64 KB; `1011 storage unavailable` (a record write failed and
  the room dropped itself so the clients reload the last good state; look
  for `persist-failed`), `1011` otherwise a server error (look for the
  `handle-threw` line with its `stateVersion`); `4000 superseded`: the same
  player opened the table in another tab, which took the seat.

## Purging a room

A room forgets itself 24 h after it was last used. To forget one now (a
stuck table, or a room URL that leaked), with `ADMIN_TOKEN` set as above:

```sh
curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" \
  "https://<worker-host>/admin/purge?game=<gameId>&match=<matchId>"
# 204: sockets closed with "room purged"; the record and the issued
# marker are deleted; the room URL now answers 404. (Purging a room that
# was never issued is also 204.)
```

Without `ADMIN_TOKEN` the route does not exist (`404`); a wrong token is
`401`, anything but POST `405`, a bad game or match id `400`, a failed
delete `500`. The purge shows in the tail as `purge` (the Worker, with the
status) and `room-purged` (`reason: admin`).

## Playtest feedback

Testers' **How was that hand? 👍 👎** (and their optional notes) are stored
by the Worker's `FeedbackLog` Durable Object. Reading them needs
`ADMIN_TOKEN` set as above (`npx wrangler secret put ADMIN_TOKEN`, per
environment); without it the read route does not exist, though testers can
still send.

- **In the browser:** open the UI with `?feedback`
  (e.g. `https://trystero.tearsinrain.ai/?feedback`), paste the token, **load**.
  It shows totals, thumbs and "liked" per game and per table make-up (which
  bots were playing), a beta game's questions with each answer counted
  (`src/ui/data/beta.ts`; an answer sent without a thumb is not a vote), and
  every note, newest first; **download CSV** for a
  spreadsheet; **clear all** after a round of testing (download first).
- **As one page of text:** on that page, **copy summary** puts the whole
  read on the clipboard (totals, a row per game and per build, every note
  with its table and score, thumbs-down first) to paste into a message or a
  document. The same page from a shell, with the token in the environment
  and never on the command line:

```sh
export TRYSTERO_ADMIN_TOKEN=…        # PowerShell: $env:TRYSTERO_ADMIN_TOKEN = "…"
npm run feedback -- --host=https://<worker-host>                       # prints the page
npm run feedback -- --host=https://<worker-host> --since=2026-12-10 --game=hearts --out=feedback.md
npm run feedback -- --host=https://<worker-host> --game=underTheRose   # a beta game: its questions, then its notes
```

  It leaves out the per-browser tester ids; a tester's name is there only if
  they set one, so read it before passing it on.
- **Raw, from a shell:**

```sh
curl -H "Authorization: Bearer $ADMIN_TOKEN" "https://<worker-host>/admin/feedback"            # JSON: summary + entries
curl -H "Authorization: Bearer $ADMIN_TOKEN" "https://<worker-host>/admin/feedback?format=csv&game=hearts"
curl -X DELETE -H "Authorization: Bearer $ADMIN_TOKEN" "https://<worker-host>/admin/feedback"  # clear
```

Each send logs a `feedback` line (game, kind, verdict, whether it had a
note, status); reads and clears log `feedback-admin`. The store holds 20,000
entries, then answers new ones `507` until it is cleared. A tester's id is a
random per-browser tag, and their name is there only if they set one.

## Error reports

When a page breaks (an uncaught error, an unhandled promise rejection, a
render that threw), the browser tells the Worker by itself: `POST
/api/errors`, stored by a second instance of the `FeedbackLog` Durable Object
(no new binding, no migration). A report carries the error message and the
top ten stack frames (addresses reduced to this site's file paths; a room's
address and a player id are scrubbed), the build, which part of the app was
up (local, remote, daily), the game, the browser's user-agent string and the
window size. It carries nothing that names a person, and the Worker stores
no IP. A page sends at most five, never the same break twice. Players turn
it off in Settings → Network → **Error reports**; a local build with no
lobby sends nothing.

- **In the browser:** the `?feedback` page lists them under the notes, one
  row per distinct break (same kind, message, first frame and build) with its
  count and first and last time; **clear error reports** empties them.
- **From a shell:**

```sh
curl -H "Authorization: Bearer $ADMIN_TOKEN" "https://<worker-host>/admin/errors"            # JSON: { total, groups }
curl -X DELETE -H "Authorization: Bearer $ADMIN_TOKEN" "https://<worker-host>/admin/errors"  # clear
```

A stack names minified chunks (`/assets/index-abc.js:1:2345`). To read one,
check out the tag the report's build names and run `npx vite build
--sourcemap --outDir /tmp/maps` with the deploy's `VITE_LOBBY_URL` and
`VITE_REPORT_TO`: the chunk names match, and any source-map tool turns the
line and column into a file and a line. The store keeps 500 distinct breaks;
past that a new one is refused (507) and the old ones still count. Each
report logs an `error-report` line (kind, build, where, status).

## Daily friends boards

Players of the daily Bridge board can start a **friends board** and share
its link (`?daily&friends=CODE`). Each board is one `DailyLeague` Durable
Object (migration `v3`, applied by the first deploy that has it; the
`DAILY_LEAGUE` binding is in both environments). Nothing needs a secret.

- A board keeps 35 days of results for at most 50 players; results older than
  that are pruned as new ones arrive. One result per player per day: the
  first, scored play (a second is `409`, which the page treats as done).
- Until a player has posted today's result, the board answers them with
  names only (who has played), never scores, and the weekly table leaves today
  out, so the board can't spoil the deal.
- Scores are computed in the browser and bounded by the Worker, not
  re-played: a board is for people who know each other.
- A Bridge result carries how the board was bid and played (`play`, a few
  hundred characters, `src/wire/handRecord.ts`), handed back with today's
  rows so a friend's play opens beside one's own. The Worker checks its shape
  and never plays it; the browser replays it against the day's deal and
  refuses one that does not fit. An app from before 5.1 sends none, and a
  Worker from before 5.1 drops it, so the app and the Worker deploy together.
- The tail shows `league-create` and `league-result` lines with the status.
  There is no admin read route.

## Claude at the table

Two player switches (Settings → Bots, both off) call Claude through the
Worker: **regulars who remember you** (`POST /api/regulars/match`, once a
finished match of Hearts or Spades) and **a Claude seat at Hearts**
(`POST /api/regulars/move`, once a card). Both routes answer `404` until the
deployment has a key, and the switches' requests then fall silent: the table
plays on with the bots.

- **The key is a Worker secret and nothing else.** `cd worker && npx wrangler
  secret put ANTHROPIC_API_KEY` (and `--env staging`). Never in `wrangler.toml`,
  a `VITE_` variable, a flag or a file. Give the key its own workspace in the
  Anthropic Console and set that workspace's monthly spend limit: it is the
  backstop if the meter below is ever wrong.
- **The daily ceiling.** `REGULARS_DAILY_USD` (a var; default 1) is the most
  the deployment spends in a UTC day. The `SpendMeter` Durable Object
  (migration `v4`, binding `SPEND_METER`) reserves each call's worst case
  before it is made and settles what was billed after; one address may use
  half a day. Past the ceiling the routes answer `204`.
- **Models.** `REGULARS_MODEL` (default `claude-opus-5-6`) writes the talk,
  `CLAUDE_SEAT_MODEL` (default `claude-haiku-5-5`) plays the seat. A model
  must have a price in `MODEL_PRICES` (`src/wire/regulars.ts`) or the route
  stays silent. Re-read the prices there when Anthropic changes them. A match's
  talk on Opus 5.6 is reserved at up to about 7 cents and expected to bill
  about 2 (an estimate until real calls have been made: read `micros` in the
  tail); the seat on Haiku 5.5 is a fraction of a cent a hand, and on Opus
  would be well over ten cents a hand, which is why it is not the default.
- **The tail** shows a `regulars` line a call: `kind`, `model`, `why`
  (`ok`, `ceiling`, `ceiling:client`, `no reply`, `api <status>`, `failed`)
  and `micros` (millionths of a dollar billed). Nothing a player sent is
  logged.
- **Choosing the model.** `ANTHROPIC_API_KEY=... npm run voices` on your own
  machine writes `voices/blind.md` (the same matches answered by each model,
  unnamed) and `voices/key.json`; `--dry` shows the prompt and the worst cost
  first. `voices/` is git-ignored.

## Bots and CPU

A table on the Worker seats the bot the same game seats for a player alone
(`botHints.recommended`, `src/server/serverBots.ts`): the Forecaster in every
game but Bridge, and at Bridge the Strategist, whose every card solves 20
imagined layouts with DDS (a WebAssembly module, `worker/src/dds.wasm`,
written from the `bridge-dds` package by `bin/extract-dds-wasm.mjs` before
every `wrangler dev` and `deploy`).

- **Cost.** A Forecaster decision plays a fixed number of sampled deals out:
  a median of 1–17 ms of CPU by game, 5–95 ms at the 95th percentile, and up
  to about 300 ms for a Ninety-Nine discard (measured on Node, 2026-12-11).
  A Bridge card takes 20–250 ms and a bot's final calls in the auction more
  (they are checked by simulation); a hand with three bots is a few seconds
  in all. Workers Paid allows 30 s per message and includes 30 million CPU-ms
  a month, several thousand hands. **Workers Free allows about 10 ms per
  invocation**, so on a Free account a room with bots is likely to be reset
  mid-hand with `Exceeded CPU Time Limits` in the dashboard (Workers & Pages
  → the Worker → Metrics → Errors): turn the search off there.
- **Is the Bridge search running?** Each live Bridge room logs `bot-engine`
  once. `"engine":"dds"` is right. `in-house` or `rules` (written as errors)
  mean the solver did not load and the bots are playing far below strength.
- **Turning it off.** `npx wrangler deploy … --var BOT_SEARCH:0` (or add the
  `--var` to the Deploy workflow's `wrangler deploy` line) seats the
  rule-based Tactician at every game, which costs nothing to speak of.
  Tables keep working; the bots are the weaker ones of 3.x, and at Bridge
  give away about six tricks a board instead of one
  (`bench/bridge-play-audit.ts`).

## Cutting a release

```sh
npm run bump -- minor        # or patch, major, or a version: 4.5.0
```

sets the version in every place that states it (both `package.json`s, both
lockfiles, the deploy commands in `STAGE3_PROTOCOL.md`, this file, the tester
kit, the roadmap's first line) and turns the changelog's **Unreleased** into
the dated release. It commits and tags nothing. Give the new changelog
section its one-line summary, run `npm run check` (its `version:check` step
fails when any of those places disagrees with `package.json`), merge, and
then push the tag, which is the production deploy:
`git tag v<version> && git push origin v<version>`. `--dry-run` lists what
would change.

## A custom domain

Both halves can move to a domain of your own; the `pages.dev` and
`workers.dev` addresses keep working beside it. The domain must be a zone on
the same Cloudflare account (bought through Cloudflare Registrar, or added
with its nameservers pointed at Cloudflare): a Worker's custom domain needs
that, and Pages is simplest with it. Below, `example.com` is the domain, the
UI goes to `play.example.com` and the Worker to `table.example.com`.

1. **The UI.** Dashboard → Workers & Pages → the Pages project → Custom
   domains → Set up a domain → `play.example.com` → Continue → Activate.
   Cloudflare adds the DNS record and the certificate; wait for **Active**.
2. **The Worker.** Dashboard → Workers & Pages → `trystero` → Settings →
   Domains & Routes → Add → Custom domain → `table.example.com`. (The
   hostname must not already have a CNAME record.) `curl -s
   https://table.example.com/healthz` answers as the `workers.dev` address
   does.
3. **Tell each side about the other.** GitHub → Settings → Environments →
   `production`: set `VITE_LOBBY_URL` to `https://table.example.com` and
   `APP_ORIGIN` to `https://play.example.com,https://<project>.pages.dev`
   (a comma-separated list is allowed, each entry exactly as the browser
   sends it; keeping the old origin lets the old address go on working).
4. **Redeploy production** (Actions → Deploy → Run workflow → the current
   tag, `production`), then run the checks under "Before the first deploy"
   with `W` and `UI` set to the new addresses.

The reference deployment did this on 2026-12-20: the UI is
`https://trystero.tearsinrain.ai`, the Worker `https://waste.tearsinrain.ai`,
and `https://trystero-ui.pages.dev` stays in `APP_ORIGIN`.

Staging can stay on its `pages.dev` / `workers.dev` addresses, or take
`staging.` names the same way (the Pages branch alias needs its CNAME target
changed to `staging.<project>.pages.dev`).

**What does not move by itself:** a player's settings, records, streaks and
bid card are kept in their browser under the address they played at, so at
the new address they start fresh, and their old address still has
everything. Move before inviting new players, or after a way to carry saved
progress across exists (`ROADMAP.md`). Invite links and friends-board links
already sent keep pointing at the old address, which keeps working.

## Rolling back

Redeploy an earlier tag: in the Deploy workflow's "Run workflow" dialog, pick
the tag and `production`. You can also run `npx wrangler rollback`
(`--env staging` for staging) in `worker/`, and use the Pages dashboard's
"Rollback" for the UI. Live rooms survive a Worker redeploy (each Durable
Object restores from its record on the next connection). Browsers running
another wire version than the Worker are told to reload on their next
handshake — so roll the UI and the Worker back together across a wire
version change.

A browser that has visited keeps the UI in a service worker (`sw.js`), so a
deploy or a rollback reaches an open page as "A new version of Trystero is
ready" with an **Update** button, not at once; a page left alone picks the
new version up the next time every tab of the site has been closed. The
reload a wire-version mismatch asks for takes the new version by itself.
To check what a browser is running: Settings → Rules → **copy diagnostics**
names the build.
