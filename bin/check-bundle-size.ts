// Bundle size budget check.
//
// Run after `npm run ui:build`. Walks dist/assets/* and gzip-sizes each
// file, then compares against per-pattern budgets defined below. Exits
// non-zero on overshoot. Intended for CI to catch accidental bundle
// bloat (e.g. forgetting to lazy-load a new modal, importing zod into a
// hot path, pulling in a heavy dep).
//
// Budgets are in kilobytes (gzipped). They include a ~20% headroom over
// the current measured sizes so genuine growth has room before tripping
// the gate. When a budget trips, either:
//   - the change really needs the headroom → bump the budget here, or
//   - the new code shouldn't ship synchronously → lazy-import it.
//
// Usage:
//   npm run ui:build && tsx bin/check-bundle-size.ts
//   tsx bin/check-bundle-size.ts --json   # machine-readable output

import { gzipSync } from 'node:zlib';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

interface Budget {
  readonly pattern: RegExp;
  readonly maxKbGz: number;
  readonly description: string;
}

const DIST_DIR = 'dist/assets';

// Order matters: first pattern wins. Specific patterns before generic ones.
const BUDGETS: readonly Budget[] = [
  // React's runtime (react + react-dom + scheduler) is split into its own
  // chunk (vite.config.ts advancedChunks) so the main-chunk row gates only
  // OUR code. React 19's client runtime is ~66 KB gz (18's was ~42); the
  // budget leaves room for a minor React release, not another major.
  { pattern: /^vendor-react-.*\.js$/, maxKbGz: 75, description: 'React runtime (vendor)' },
  // Our code on the first-paint path: ~51 KB gz at the React 19 split (it was
  // ~110 KB with React inside, which is why the budget used to be 110). 64.6
  // before the daily streak on the home tile (2026-12-07), 65.3 after: 66.
  // ~60 KB once the hand summary became its own chunk (2026-12-07, below); the
  // budget stays at 66 for the games still to come.
  // 66.2 with each seat's calls on the table through an auction and the
  // standing bid in the goal bar (2026-12-10): 67.
  // 67.7 with tables of three to six (2026-12-11): the seat helpers, the
  // sized defs' rules and the far-side seats are all first-paint code: 68.5.
  // 2026-12-12: the Novice (bots/novice.ts) rides in the bot registry, which is first-paint code: 69.
  // The next thing to need room here should instead load the registry's lesser bots lazily.
  // 2026-12-13: a name's second dial (bots/temperament.ts `aim`, 40 bytes) tipped a chunk already at 68.98: 69.1.
  // The room to win back is the registry's lesser bots (Novice, Saboteur), which could load with their kits.
  // 2026-12-13: the game list steps its size down until the screen holds it (GameLibrary; first paint by nature): 69.2.
  // 2026-12-14: tempo, the third dial (bots/tempo.ts, read by the Forecaster's card search, which rides in the
  // registry): 69.14 -> 69.51, budget 69.6. The way back down is unchanged: load the registry's bots with their kits.
  // 2026-12-14: Rook, the twenty-first game: its def and rules module ride in the registry like every game's
  // (~0.6 KB), and its pack has its own face (colours in words, numbers, the bird: cardLabels.ts, PlayingCard):
  // 69.6 -> 70.6, budget 70.7.
  // 2026-12-14: Skat (its catalog entry, the goal line in card points, the declarer's game step in the engine,
  // hold labels and a pairless auction at the table): 69.51 -> 70.91, budget 71. Its picker, side board and
  // hand breakdown are lazy chunks, and the game's rules module is the shared `skat` chunk. The same day, the
  // challenge step (Kontra and Re) and a hand that ends on a lost trick (`settledInPlay`) in the engine, and the
  // goal line for announced games: 71.11. With Rook and Skat both in (Skat merged second): 71.25, budget 71.4.
  // 2026-12-14: The Muted Horn (a fifth suit, the briefing phase and the claim and signal moves in the wire schema and
  // the table's switches; its catalog entry): +0.8 KB.
  // The Muted Horn at the table (2026-12-14: the briefing phase in the app, the dock and the
  // remote table; the goal bar's words for a lot; the Horn card face; the stage a table has
  // reached, in the saved settings and on the intro): +1.8 KB. The
  // briefing panel, the orders and the longer words are lazy (CoopTable, coopWords).
  // With Rook, Skat and The Muted Horn all in (2026-12-14, the Horn merged third): 73.93, budget 74.1.
  // 4.4.0's play-through (2026-12-14): the Take back slip measures its own place, the friends' header on a phone,
  // Skat's discard line: +0.6 KB, 74.55.
  // 2026-12-15: The Muted Horn's six new orders (the goal bar's few words for each, data/coop.ts): 74.81 as deployed
  // (with VITE_LOBBY_URL and VITE_REPORT_TO set), 74.7 → 74.9.
  // 4.6: each game's intro copy (data/gameCopy.tsx) and the intro page left for a chunk of their own, fetched
  // once the home index is up: 74.80 → 65.43 (a plain build). The budget stays; the room is for what 4.6 adds to the first
  // paint (the error reporter, the offline worker's registration).
  // 2026-12-27: house rules at a friends' table (the rules a created table sends, the served match's option,
  // a "what's new" line): 74.80 → 74.86 here, 74.9 on CI's runner, which gzips a few hundredths larger. 74.9 → 75.
  { pattern: /^index-.*\.js$/, maxKbGz: 75, description: 'Main entry chunk (app code)' },
  // The hand summary and every game's score breakdown: first needed when a
  // hand ends, fetched while the first hand is played. ~6.2 KB gz when it was
  // split out of the main chunk (2026-12-07); it grows a little with each game.
  // 9.2 with the hand's picture (the trick ribbon, the race bars) and the
  // winner's suit shower (2026-12-10): 9.5. 10.1 with the trick race in place
  // of the ribbon (the data deep dive): 10.5. 10.6 with the one-page layout
  // (the race bars on one line a side, the header's story beside the heading,
  // a word under a figure): 11. It is drawn the moment the dialog opens, so
  // it is not a chunk of its own.
  // 11.26 with the match's end said from the player's chair (the record line,
  // the hands a match took, the chime) on 2026-12-12: 11.5.
  // 11.61 with Rook's breakdown and the bidder's "laid away" line (2026-12-14): 11.7.
  // 11.33 on main, 11.91 with Skat's hand story and the race in card points (2026-12-14; its breakdown
  // is a chunk of its own): 12. With the stories of an announced game lost: 12.01, budget 12.1.
  // A co-operative lot's summary (2026-12-14: its story, why it was lost, no seat columns), with Rook and Skat in: 12.55, budget 12.7.
  // 2026-12-27: the line naming a table's house rules: 12.64 → 12.70. 12.7 → 12.8.
  { pattern: /^HandSummaryModal-.*\.js$/, maxKbGz: 12.8, description: 'Hand summary + score breakdowns (lazy)' },
  // ~5.0 KB gz in CI; a deployed build inlines VITE_LOBBY_URL and keeps the
  // network tab's deployed branch, which put it 0.01 KB over a 5 KB budget and
  // failed the deploy of 2026-12-05. Budget what the deploy builds.
  { pattern: /^SettingsModal-.*\.js$/, maxKbGz: 6.2, description: 'Settings modal (lazy; 6 -> 6.2 for the two Claude switches, whose words are a chunk of their own)' },
  // The hand summary (the scores table, the hand story, the recap): ~6 KB gz
  // when it was split out of the main chunk (2026-12-07), which went from 66.1
  // to 60 KB. Loaded when the first hand ends.
  { pattern: /^HandSummaryModal-.*\.js$/, maxKbGz: 8, description: 'Hand summary (lazy)' },
  // History and sources for every game's Rules tab (data/gameSources.ts): prose,
  // ~5 KB gz when it was added (2026-12-07), 8.1 with Romanian Whist and
  // Contract Whist and the variants the canonical-rules review turned into
  // options; it grows by ~0.5 KB a game. Loaded when the Rules tab opens.
  // 9.8 with nineteen games, 10.6 with Pinochle: 10 → 12 (2026-12-09).
  // 11.3 with Rook, 12.63 with Rook and Skat (2026-12-14; Skat's entry is the longest, 1.3 KB): 12 → 13.
  // 13.24 with Under the Rose (2026-12-18, after trimming its entry): 13 → 13.5.
  { pattern: /^GameSourcesPanel-.*\.js$/, maxKbGz: 13.5, description: 'Rules tab history and sources (lazy)' },
  // 4.7 KB gz before the streak strip and friends-board wiring (2026-12-07), 6.6 after.
  { pattern: /^DailyApp-.*\.js$/, maxKbGz: 8, description: 'Daily Bridge board page (lazy)' },
  // 4.1 KB gz when it was added (2026-12-15), 0.3 of it the two years of recorded picks.
  { pattern: /^HornDailyApp-.*\.js$/, maxKbGz: 5, description: 'Daily dispatch page, The Muted Horn (lazy)' },
  // 4.1 KB gz when it was added (2026-12-18): one page for both games. 5.25 with its friends boards
  // (the board calls, the hand's words for a board's rows, the result card's columns): 5 → 6.
  { pattern: /^DailyHandApp-.*\.js$/, maxKbGz: 6, description: 'Daily hand page, Hearts and Spades (lazy)' },
  { pattern: /^DailyRoute-.*\.js$/, maxKbGz: 1.5, description: 'The door to the daily pages (lazy)' },
  // ~2.6 KB gz when it was added (2026-12-07); loaded only with a lobby Worker.
  { pattern: /^FriendsBoard-.*\.js$/, maxKbGz: 4, description: 'Daily friends boards (lazy)' },
  // 5.1: a friend's play of the daily board beside yours, fetched when a name on the board is first chosen (1.75).
  { pattern: /^HandCompare-.*\.js$/, maxKbGz: 2.5, description: 'Daily board post-mortem (lazy)' },
  { pattern: /^ReplayViewer-.*\.js$/, maxKbGz: 4, description: 'Replay viewer (lazy)' },
  { pattern: /^TournamentSummary-.*\.js$/, maxKbGz: 4, description: 'Tournament summary (lazy)' },
  // The Strategist's Bridge card play (PIMC + the double-dummy solver + the
  // lead/declarer heuristics), dynamically imported by bridgePlayLoader.ts:
  // ~4.3 KB gz when it was split out of the main chunk.
  { pattern: /^bridgePlay-.*\.js$/, maxKbGz: 6, description: 'Bridge card play + DD solver (lazy)' },
  // DDS, the WebAssembly double-dummy solver (npm bridge-dds, wasm inlined as
  // base64), split out by vite.config.ts and loaded with the Bridge card play:
  // ~176 KB gz when it was added (2026-12-05). Never on the first-paint path.
  { pattern: /^dds-.*\.js$/, maxKbGz: 185, description: 'DDS double-dummy solver, wasm (lazy)' },
  // The bot Web Worker (E9): the engine, every game and every bot, plus the
  // Bridge solver it loads on its own side. ~23 KB gz when it was added; it
  // loads on the first bot turn, off the first-paint path. Each new game's
  // bidder raised it (28 → 29 → 33 KB, 2026-12-05) until the game-specific bot
  // code moved into bot kits (bots/botKits.ts), loaded when a game that needs
  // one is played: ~24.3 KB gz after (30.8 before), budget back to 29. A game's
  // def, rules module and rules text still ride here, about 2 KB gz a game:
  // 27.6 with seventeen games, 29.8 with Pitch, budget 29 → 32 (2026-12-07).
  // Pinochle is the largest rules module yet (the auction, the meld table, the
  // exchange, the count, three house rules): 32.0 → 35.1, budget 32 → 36
  // (2026-12-09). Its rules text is ~0.9 KB of that; see the note below.
  // 36.1 with Oh Hell, Wizard and Hearts at three to six seats (2026-12-11): 37.
  // 36.9 on main, 38.2 with the planned moon, the shooter's defence and the
  // jack of diamonds (bots/moon.ts, bots/prize.ts, 2026-12-12): 37 → 39.
  // 2026-12-14: 38.95 on main, 39.25 with tempo (bots/tempo.ts): 39 → 39.3.
  // 39.3 on main, 40.3 with Rook (the def, its rules module and rules text): 39.3 → 40.5.
  // 39.25 on main, 43.36 with Skat (2026-12-14): the def and its rules text, the bidding by numbers, the
  // three rankings, the value table and scoring, Ramsch, and the declarer's step in the engine: 39.3 → 43.6.
  // With Kontra and Re and the early end (the same day): 43.64. With Rook and Skat both in: 44.64, budget 44.8.
  // 2026-12-14: The Muted Horn, the 23rd game: its def, the rules of its orders and 49 lots with their text ride in the
  // registry (about 6 KB; the lots' names and texts are a third of it and are read only by a screen), the engine's
  // briefing and determinize's postcard reading the rest. Its bot is a kit of its own. A game's text in the workers
  // is the cost to cut (ROADMAP, Platform). With Rook and Skat in: 51.70, budget 51.9.
  // 2026-12-15: six new kinds of order (dealing and judging them, the claim rules, the rules text): 53.40, budget 53.6.
  // 4.6: every game's rules text left `GameDef` for games/rulesText.ts, which no worker imports: 53.40 → 45.54.
  // The budget stays; that is the room the move was for.
  { pattern: /^bot\.worker-.*\.js$/, maxKbGz: 53.6, description: 'Bot Web Worker' },
  // The reference-table worker (Bridge's "other table" and field): the same
  // engine, games and bots as the bot worker, so it grows with it. ~25.7 KB gz
  // with the bot kits split out (31.7 before). 31.4 after the canonical-rules
  // review (2026-12-07: blind nil, misère and the named lead in the engine,
  // two more games), budget 30 → 33. Every game's player-facing rules text
  // rides along unused (~3 KB gz); moving it out of GameDef is the way back down.
  // 33.0 on main before Pitch, 35.2 with it, 37.5 with Bid Whist: budget
  // 33 → 40 (2026-12-07).
  // 37.7 on main before Pinochle, 40.9 with it: budget 40 → 43 (2026-12-09).
  // 42.9 on main, 44.1 with the same Hearts bot code (2026-12-12): 43 → 45.
  // 2026-12-14: 44.76 on main, 45.06 with tempo (bots/tempo.ts): 45 → 45.3.
  // 45.3 on main, 46.6 with Rook: 45.3 → 46.8.
  // 45.06 on main, 49.66 with Skat (2026-12-14, as the bot worker): 45.3 → 49.9.
  // With Kontra and Re (the defenders' model rides in the kit) and the early end: 50.17.
  // With Rook and Skat both in: 51.67, budget 51.9.
  // 2026-12-14: The Muted Horn and its 49 lots, as in the bot worker above: 59.73, budget 59.9.
  // 2026-12-15: The Muted Horn's six new orders, as in the bot worker above: 61.44, budget 61.6.
  // 4.6: the rules text out of `GameDef`, as in the bot worker: 61.44 → 53.56, budget unchanged.
  { pattern: /^reference\.worker-.*\.js$/, maxKbGz: 61.6, description: 'Reference-table Web Worker' },
  // A game's bot kit (bots/botKits.ts): Bridge's bidder ~4.1 KB gz, Five
  // Hundred's ~1.9, Ninety-Nine's bid-by-discard ~2.1 (2026-12-05). Each is
  // emitted once per bundle that runs bots (main thread and both workers).
  // Bridge's kit has its own line: since the slam pass (2026-12-06) the bidder
  // reads partner's hand from the call explanations (bridgeExplain.ts shownBy /
  // blackwoodTrump), so in the workers the explanations ride in the kit: ~14 KB
  // gz there, ~6.2 on the main thread (where the explanations are their own
  // chunk). Only a Bridge table loads it, next to the 176 KB DDS solver.
  // 2026-12-07: the Strategist's bidding simulation (bridgeSimulate.ts) and the
  // auction sampler it shares with the play (bridgeInference.ts) add ~2.4 KB.
  // 2026-12-13: replies to the opponents' bidding (free bids, negative doubles
  // to the three level, bids over interference with 1NT, the opener's calls
  // in competition) and their explanations add ~3.4 KB: 18 -> 22.
  // 2026-12-20: the explanations state the caller's style (every range the
  // persona dials move, the sacrifice) for styled seats at the player's own
  // table; 22.27 in the larger worker: 22 -> 22.4.
  { pattern: /^bridgeBidder-.*\.js$/, maxKbGz: 22.4, description: "Bridge's bot kit: bidder + explanations + simulation (lazy)" },
  { pattern: /^(fiveHundredBidder|bidByDiscard|pitchBot|bidWhistBot|pinochleBot|rookBot|skatBot)-.*\.js$/, maxKbGz: 6, description: "A game's bot kit (lazy)" },
  // The Muted Horn's kit holds the rules for every kind of order, the search and the open-hands solver the search
  // asks. 5.3 KB with eleven kinds of order; 6.23 with seventeen (2026-12-15).
  { pattern: /^mutedHornBot-.*\.js$/, maxKbGz: 6.4, description: "The Muted Horn's bot kit: rules, search and solver (lazy)" },
  // 8.0 KB before the clarity pass of 2026-12-08, 8.5 after (a larger type
  // scale, the hand sized to one row, the dock sticky at every width): 9.
  // 9.4 after the big-cards pass of 2026-12-09 (the hand full width, type
  // that scales with a large screen, a larger decision, wide dialogs): 9.5.
  // 9.7 with the one-screen table on an upright tablet and the larger phone
  // cards (2026-12-10): 10.
  // 10 → 10.5 (2026-12-10, the space pass): a phone and an upright tablet got
  // the one-screen layout a wide screen has, about 0.25 KB of rules.
  { pattern: /\.css$/, maxKbGz: 10.5, description: 'CSS bundle' },
  { pattern: /\.js$/, maxKbGz: 30, description: 'Other lazy chunks (catch-all)' },
];

interface FileReport {
  readonly file: string;
  readonly rawKb: number;
  readonly gzKb: number;
  readonly budgetKb: number | null;
  readonly description: string | null;
  readonly overBudget: boolean;
}

function findBudget(file: string): Budget | null {
  for (const b of BUDGETS) if (b.pattern.test(file)) return b;
  return null;
}

function kb(bytes: number): number {
  return Math.round((bytes / 1024) * 100) / 100;
}

function main(): void {
  const json = process.argv.includes('--json');
  let entries: readonly string[];
  try {
    entries = readdirSync(DIST_DIR).sort();
  } catch {
    console.error(`bundle-budget: ${DIST_DIR} not found — run 'npm run ui:build' first.`);
    process.exit(2);
  }

  const reports: FileReport[] = [];
  for (const file of entries) {
    const full = join(DIST_DIR, file);
    if (!statSync(full).isFile()) continue;
    const buf = readFileSync(full);
    const gz = gzipSync(buf);
    const budget = findBudget(file);
    reports.push({
      file,
      rawKb: kb(buf.byteLength),
      gzKb: kb(gz.byteLength),
      budgetKb: budget?.maxKbGz ?? null,
      description: budget?.description ?? null,
      overBudget: budget !== null && gz.byteLength > budget.maxKbGz * 1024,
    });
  }

  const overruns = reports.filter((r) => r.overBudget);

  if (json) {
    console.log(JSON.stringify({ reports, overruns: overruns.length }, null, 2));
    process.exit(overruns.length > 0 ? 1 : 0);
  }

  console.log('Bundle size budget check (gzipped)');
  console.log('─'.repeat(78));
  console.log('File                                       Raw KB   Gz KB   Budget   Status');
  console.log('─'.repeat(78));
  for (const r of reports) {
    const status = r.budgetKb === null
      ? '(no budget)'
      : r.overBudget
        ? `OVER by ${(r.gzKb - r.budgetKb).toFixed(2)}KB`
        : `ok (${((r.gzKb / r.budgetKb) * 100).toFixed(0)}%)`;
    const budget = r.budgetKb === null ? '   —  ' : `${r.budgetKb.toString().padStart(5)}KB`;
    console.log(
      `${r.file.padEnd(42)} ${r.rawKb.toFixed(2).padStart(7)}  ${r.gzKb
        .toFixed(2)
        .padStart(6)}   ${budget}   ${status}`,
    );
  }
  console.log('─'.repeat(78));
  if (overruns.length > 0) {
    console.error(`${overruns.length} file(s) over budget. See bin/check-bundle-size.ts.`);
    process.exit(1);
  }
  console.log(`All ${reports.length} files within budget.`);
}

main();
