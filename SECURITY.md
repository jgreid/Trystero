# Security

## Reporting a problem

Please do not open a public issue for a security problem. Report it
privately through GitHub's **Report a vulnerability** button on the
repository's Security tab (private vulnerability reporting), with:

- what you found and where (a file, a URL route, a wire message kind);
- how to reproduce it, and what an attacker gains;
- the build you saw it on: the version and short SHA from `/healthz`, or from
  **Copy diagnostics** in the app.

You should hear back within a week. Fixes ship in a tagged release, and the
CHANGELOG entry credits the reporter unless you would rather it did not.

## What is in scope

- The Cloudflare Worker and its Durable Object (`worker/`): origin checks,
  issued rooms, rate limits, message budgets, the admin purge route.
- The wire protocol and the server reducer (`src/wire/`, `src/server/`),
  above all anything that lets a client see another seat's hidden cards or
  act for another seat.
- The browser app (`src/ui/`): invite-link parsing, anything that reaches
  `new WebSocket` or storage.

The trust model the server enforces is in `STAGE3_PROTOCOL.md` ("Trust
model"); `docs/RUNBOOK.md` covers operating a deployment.

## Supported versions

Only the latest release, and `main`, get fixes.
