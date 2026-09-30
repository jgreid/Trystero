## What changed

<!-- What, and why. Link the plan item or issue. -->

## Tests

<!-- Which tests cover it; new ones by name. -->

## Checklist

- [ ] `npm run check` (typecheck, worker typecheck, lint, unit tests, build, bundle budgets)
- [ ] `npm run test:e2e` when the UI or the wire changed
- [ ] A `CHANGELOG.md` entry under **Unreleased**
- [ ] README / ROADMAP / the relevant STAGE or plan document still match the code
- [ ] The bench gate when `src/bots` or `src/games` changed: `npm run bench -- 500 --seeds=3 --strict --strategist=full`, or run the `bench-gate` workflow by hand
