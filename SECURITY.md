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

## What guards the repository

- **Secrets.** GitHub secret scanning with push protection, and gitleaks over
  every commit on every pull request and push (the `screen` job in
  `.github/workflows/ci.yml`; rules and the allowlist in `.gitleaks.toml`).
  The only credentials the project has are the deploy workflow's Cloudflare
  token and account id (GitHub Actions secrets, read on a push to `main`, a
  `v*` tag or a manual run, never on a pull request) and each Worker's
  `ADMIN_TOKEN` (a Cloudflare secret).
- **Dependencies.** Dependabot opens weekly update pull requests
  (`.github/dependabot.yml`) and security updates; CI runs `npm audit` on
  both packages and `npm run provenance:check`, which refuses a dependency
  whose licence we cannot ship.
- **Code.** CodeQL analyses the TypeScript on every pull request and weekly
  (`.github/workflows/codeql.yml`). Workflows run with a read-only token
  unless a job asks for more, and none uses `pull_request_target`.

### If a secret is committed

Deleting it in a later commit does not help: the repository is public and the
history is kept. In this order:

1. **Revoke and replace it where it was issued** (Cloudflare dashboard → My
   Profile → API Tokens → Roll; for `ADMIN_TOKEN`, `npx wrangler secret put
   ADMIN_TOKEN` per environment), and update the GitHub Actions secret.
2. Check the provider's audit log for use you do not recognise.
3. Only then tidy the history if it is worth it; treat the old value as
   public for good either way.

## Supported versions

Only the latest release, and `main`, get fixes.
