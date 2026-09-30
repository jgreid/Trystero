# Trystero runbook

This is for the person running a deployment: the Cloudflare Worker, its
Durable Objects and the Pages UI. For the wire protocol and the Worker's
design, see [`STAGE3_PROTOCOL.md`](../STAGE3_PROTOCOL.md); its "Deploying"
section covers the one-time setup.

## Before the first deploy (V3_RELEASE_READINESS gate 3)

The one-time setup is the four steps under "Deploying" in STAGE3_PROTOCOL
(the Pages project, the two secrets, `PAGES_PROJECT` + `DEPLOY_ENABLED`, the
`production` and `staging` environments with `VITE_LOBBY_URL` and
`APP_ORIGIN`), plus the admin token per environment, without which the purge
route below does not exist:

```sh
cd worker
npx wrangler secret put ADMIN_TOKEN --env staging
npx wrangler secret put ADMIN_TOKEN            # production
```

Everything the workflow does short of talking to Cloudflare was rehearsed on
2026-09-30 and is rehearsed by PR CI on every push: `wrangler deploy
--dry-run` for both environments with the workflow's `--var`s (the Durable
Object binding, `ALLOWED_ORIGINS`, `APP_VERSION`, `GIT_SHA`), and the UI
build with a `VITE_LOBBY_URL` baked in under the bundle budgets. Nothing on
the account side has run yet.

Once `DEPLOY_ENABLED` is set, the next push to `main` deploys staging.
Gate 3.2 is the following, from any machine (`W` is the staging Worker,
`UI` its Pages origin):

```sh
W=https://trystero-staging.<account>.workers.dev
UI=https://staging.<project>.pages.dev
curl -s $W/healthz                                   # version + sha of the push
curl -si -H "Origin: https://evil.example" -H "Upgrade: websocket" \
  "$W/match/whist/anything/ws?playerId=p" | head -1   # HTTP 403: a foreign origin
curl -si -H "Origin: $UI" -H "Upgrade: websocket" \
  "$W/match/whist/anything/ws?playerId=p" | head -1   # HTTP 404: a room nobody issued
curl -s -H "Origin: $UI" "$W/api/lobby/create-match?game=hearts&bots=1"
#   {"matchId":"…","url":"wss://…/match/hearts/…/ws?bots=1","game":"hearts","bots":1}
npx wrangler tail --env staging                      # one JSON line per create-match and upgrade
```

Open `$UI`, pick a game, **Play online with 1 friend** → the table waits with
an invite; open the invite on a phone. Then run the four-device script in
[`TESTING.md`](./TESTING.md) with the tail open and record each step in its
table (gate 3.3), tally the first week's lines once by hand (gate 3.4, the
tally table is in TESTING.md too), and tag:

```sh
git tag v3.0.0-beta.1 && git push origin v3.0.0-beta.1   # deploys production
```

## Is it up, and which build is it?

```sh
curl -s https://<worker-host>/healthz
# {"ok":true,"version":"3.0.0","sha":"abc1234","ts":…}
```

`version` and `sha` come from the deploy workflow. `dev` / `unknown` means
the Worker was deployed by hand without `--var APP_VERSION:… --var GIT_SHA:…`.
The UI's Welcome modal shows its own version, and the two should match.

## Watching the logs

```sh
cd worker
npx wrangler tail                    # production
npx wrangler tail --env staging      # staging
npx wrangler tail --search <matchId> # one room
npx wrangler tail --format json | jq 'select(.logs[0].message[0] | contains("\"evt\":\"upgrade\""))'
```

Every line is one JSON object with an `evt` field; the table of events is in
STAGE3_PROTOCOL ("Logs"). Rooms are named `gameId:matchId`, and the
`matchId` is the second-to-last segment of the invite's room URL. Players
appear as an 8-hex-digit `player` tag, never as their id: the id is the
player's only credential.

Workers Logs (`[observability]` in `wrangler.toml`) keeps the same lines,
searchable in the Cloudflare dashboard, when nobody was tailing at the time.

## "A friend couldn't join"

Ask for the invite link (it holds the room URL) or the room's match id, then
look for their `upgrade` line (`wrangler tail --search <matchId>`) and read
its `status`:

1. **`403`: the origin is not allowed.** The line's `origin` is the page they
   opened. If it is the real UI, it is missing from `ALLOWED_ORIGINS`, which
   comes from the environment's `APP_ORIGIN` variable in GitHub. A preview
   deployment or `localhost` build is refused by design. No `upgrade` line at
   all means their browser never reached the Worker: a wrong server address
   in Settings → Network, or a network that blocks WebSockets.
2. **`404`: the room does not exist.** There is a `room-refused` line with
   `reason: not issued`. Either the URL was typed by hand or truncated when
   it was shared, or the room was purged after 24 h idle. Create a new match.
3. **`101` but no seat.** The upgrade worked; look at the room's next lines.
   A `join` with `seat: null` means the table was full: four seats bound
   (`seated: 4`). They can open the spectator link instead, or wait for a
   player to leave. A seated player who dropped keeps their seat, and their
   `rejoin` reclaims it from the same browser. `429` on the upgrade means
   one IP opened more than 60 connections in a minute, usually a reconnect
   loop or a script. `503` with a `room-full` line means 32 player sockets
   (or, with `role: spectator`, 32 watchers) are already open. Watchers never
   use the players' allowance.

Also useful:
- `stand-in` / `stand-down`: a player went away for 90 s and a bot took the
  seat, then they came back.
- `stand-in-deferred`: a player went away for 90 s but nobody else is at the
  table (no other human connected, no spectator), so the table waits for
  them instead of having bots play it out; the takeover happens the moment
  someone arrives.
- `room-refused` with `reason: bot id`: an upgrade carried one of the room's
  own fill-bot ids (they are credentials for those seats and never leave the
  Worker); it was refused with 403.
- `room-woken`: a hibernated room (quiet, sockets still open) came back into
  memory for the next message. Normal; `restored: false` means it had no
  record (only watchers).
- `socket-idle` and a close `1001 idle timeout`: a socket sent nothing, not
  even the 45 s keepalive, for 10 minutes (usually a phone that slept or
  lost its network without closing). The player's seat is away and their
  reconnect resumes it.
- `socket-close` with code `1008`: a client sent another player's id.
- `1009`: a frame over 64 KB.
- `1008 too many messages`: a socket sent more than its budget (a 40-message
  burst, then 20/s); a `rate-limited` line names it.
- `1011 storage unavailable`: a record write failed and the room dropped
  itself so the clients reload the last good state; look for
  `persist-failed`.
- `1011`: a server error; look for the `handle-threw` line with its
  `stateVersion`.

## Purging a room

A room forgets itself 24 h after it was last used. To forget one now (a
stuck table, or a room URL that leaked), set an admin token once per
environment:

```sh
cd worker
npx wrangler secret put ADMIN_TOKEN                 # production
npx wrangler secret put ADMIN_TOKEN --env staging
```

and then:

```sh
curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" \
  "https://<worker-host>/admin/purge?game=<gameId>&match=<matchId>"
# 204: sockets closed with "room purged"; the record and the issued
# marker are deleted; the room URL now answers 404.
```

Without `ADMIN_TOKEN` the route does not exist (`404`). The purge shows in
the tail as `purge` (the Worker) and `room-purged` (`reason: admin`).

## Rolling back

Redeploy an earlier tag: in the Deploy workflow's "Run workflow" dialog, pick
the tag and `production`. You can also run `npx wrangler rollback` in
`worker/`, and use the Pages dashboard's "Rollback" for the UI. Live rooms
survive a Worker redeploy (each Durable Object restores from its record on
the next connection). Browsers still running an older wire version see a
version mismatch and are asked to reload.
