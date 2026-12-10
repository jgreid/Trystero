# Playtest Lab baselines

One JSON report per game from `npm run lab -- --write-baseline` (default
options: 60 matches, 240 hands per ladder bot, 120 deals × 4 replays; field
four Tacticians; ladder Random, Tactician, Forecaster). See `src/sim/lab.ts`
for what each number means, and the "Playtest Lab" section of README.md.

`npm run lab -- --check` re-runs the lab and fails when a metric moved by more
than three combined standard errors. Reports are pure functions of the code,
so an unchanged tree matches exactly; a change that is meant to move a metric
(a rule change, a stronger bot) re-records here and says why in the CHANGELOG.

First recorded 2026-12-04; `git log lab/baselines/<game>.json` says when and why
a game's report was last re-recorded.
