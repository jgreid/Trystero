## What changed

<!-- What, and why. Link the plan item or issue. -->

## Tests

<!-- Which tests cover it; new ones by name. -->

## Checklist

- [ ] `npm run check` (typecheck ×2, lint, `test:fast`, `ui:build`, bundle budgets; first run: `npm --prefix worker install`)
- [ ] `npm test` (adds the slow project) when the engine, the bots or a game changed
- [ ] `npm run ui:build && npm run test:e2e` when the UI or the wire changed
- [ ] A `CHANGELOG.md` entry under **Unreleased**
- [ ] README / ROADMAP still match the code; a new test file has a header comment saying what it covers
- [ ] A bot or rule change carries its evidence (`npm run arena` verdict / `npm run lab` before-after)
- [ ] The bench gate when `src/bots` or `src/games` changed: `npm run bench -- 500 --seeds=3 --strict --strategist=full`, or dispatch the **CI** workflow by hand (Actions → CI → Run workflow), which runs its `bench-gate` job
