# Contributing

Bug reports, rule corrections and new games are all welcome. The fastest way
to report a bug is the app's own **report a problem** link (Settings → Rules),
which fills in the build, the game and the deal seed.

## Getting set up

```sh
npm install                    # Node 22.22.2 or newer
cd worker && npm install && cd ..   # once, for the Worker's typecheck
npm run dev                    # http://localhost:5173
npm run check                  # typecheck, lint, licences, the fast tests, build, bundle budgets (~1 min)
```

Run `npm test` as well when you touch the engine, a bot or a game: it adds the
slow project (smoke, bot strength, the solvers). `npm run test:e2e` runs the
Playwright specs against a production build.

## What a change needs

[`CLAUDE.md`](./CLAUDE.md) is the working guide, for people as much as for
coding agents. The short version:

- **The engine never branches on game identity.** A new rule is a module under
  `src/modules/`; a new game is a declarative `GameDef` under `src/games/`.
- **No `Math.random`** in the engine, games, bots or server. Everything takes
  a seeded `PRNG`, so every deal and every bench run can be replayed.
- **Hidden cards stay hidden.** Wire views are built field by field.
- **A claim about strength, balance or fun needs a measurement.** A bot change
  carries its `npm run arena` verdict; a rule change carries `npm run lab`
  before and after. Check `lab/bot-experiments.md` first: an idea recorded
  there as failed needs a new reason to be tried again.
- **Tests, a `CHANGELOG.md` entry under Unreleased, and documents that still
  match the code.** Do not skip or loosen a test to get green.

## Other people's work

Rules text is written in our own words and cites its sources
(`src/ui/data/gameSources.ts`); please do the same for a new game or variant.
The rules of a game are free to use, but a rulebook's wording, a published
game's artwork and its card names are not, and its name may be a trademark:

- Do not paste text from a rulebook, a website or a book; describe the rule
  yourself and link the source.
- A game with a living designer, a publisher or a trademarked name gets a
  line in [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) saying whose it
  is and that we are not affiliated.
- An image, a sound, a font or a new dependency is named in that file with its
  licence. `npm run provenance:check` (part of `npm run check`) fails when one
  is missing, or when a dependency's licence is one we cannot ship.
- Contributions are accepted under the repository's MIT licence; only send
  work you have the right to give.

## Adding a game

Read a small one first (`src/games/pitch.ts` and `src/modules/pitch.ts`), then
`npm run play -- new <game>` to sit at it in a terminal and `npm run lab --
<game>` to see whether skill shows, how much luck decides, and whether any seat
has an edge. A game should be fun before it is finished: play a few hands
yourself before tuning the numbers.

## Security

Please report a security problem privately: see [`SECURITY.md`](./SECURITY.md).

Never commit a secret (an API token, an `ADMIN_TOKEN`, a `.dev.vars` file):
deployment credentials live in GitHub and Cloudflare settings, not in the tree.
CI scans every commit with gitleaks; to catch one before it leaves your
machine, `pre-commit install` once per clone (`.pre-commit-config.yaml`).
