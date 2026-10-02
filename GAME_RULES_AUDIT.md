# Game-Rules Audit — all nine games

*2026-07-16 · branch `claude/game-rules-review-8ixgxb` · baseline `37a841f` (v2.3.0)*

> **Historical (2.4.0).** An audit of the nine games at v2.3.0; Euchre (3.0.0)
> postdates it and has not been audited this way. Two follow-ups later
> changed: note 34 (the Spades bag reward, charged since 3.0.0) and the
> pass-log wire variant (`ownPass`, 3.0.0).

A full audit of every game rule on the platform: each claim in the nine games'
`rulesText`, the `gameCatalog` intro copy, and the README checked against the
engine (`src/core`, `src/games`, `src/modules`), the UI gating (`src/ui`), and
the wire/server enforcement (`src/wire`, `src/server`, `worker/`), and — where
the docs are silent — against the canonical real-world rules of each game.

**Method.** Twelve parallel per-surface audits (one per game plus engine-core,
rule-modules, scoring, UI-parity, wire/server, and docs-parity sweeps), each
combining line-by-line code reading with live repro scripts driven through
`applyMove`. Every suspected discrepancy was then independently verified by
three adversarial passes (code-trace refutation, rules-premise check, and
runtime reproduction) and kept only if at least two confirmed it. A
completeness critic then audited three under-covered areas (bot move legality,
search-bot rule-model fidelity, resume/replay/hot-seat continuity).

**Baseline:** `npm run typecheck` clean; `npm test` 653/653 across 62 files.

---

## Verdict

**The rules of play are correctly implemented and enforced in all nine games.**
616 individual rules were positively verified (deal composition, turn order,
legal-move gating, trick resolution, phase flow, scoring arithmetic, match
termination — per game and per layer). The engine is the single source of
truth everywhere: UI card gating, the in-process server, and the wire path all
route through `def.legalMoves`/`applyMove`, so no layer can accept a move the
rules forbid, and full-match wire-parity repros found zero divergence between
client-side and server-side legal sets and zero hidden-hand leakage.

**No critical findings.** The 35 confirmed findings (2 major, 10 minor,
10 doc-mismatch, 13 notes) cluster at the periphery: stale documentation,
score *display* (never score computation), hot-seat information hygiene,
the tournament harness's simplified match structure, and bot world-model
fidelity. None of them make a hand deal, play, or score incorrectly.

### Update — follow-up fixes applied

A first remediation pass landed the two majors and the whole doc-mismatch
batch (12 findings). Code fixes:

- **Major 1** — `initialViewerSeat()` extracted to `data/handoff.ts` (unit-
  tested) and used for the mount viewer, so hot-seat never starts on a bot's
  seat and its hand is never shown before the first handoff.
- **Major 2** — the hand-summary modal now renders a `finalizeHand`-projected
  match (`App.tsx`), so it shows post-hand totals, the Spades sandbag penalty
  landing, and the correct game-over heading/label in a single Continue.

Doc corrections (code was right; the copy now matches): Hearts "broken"
definition (13), Bridge auction-end / pass-out (14), Spades nil-vs-contract
(15), Wizard jester-led (16) and Wizard-flip trump (17), UI README Spades
pass phase (18), `dealHand` first-dealer comment (19), GAME_IMPROVEMENTS IMP
scale (20), determinize failure-counter comment (21), ReplayViewer header
(22).

A second pass then took the score-*display* minor group (3 findings):

- **Spades made/set label** (5) — `SpadesBreakdown` now reads the engine's
  nil-aware `teamMade` flag instead of recomputing `teamTricks >= teamBid`
  over total tricks, so a set-with-failed-nil hand is no longer labeled
  "made".
- **SuitPulse denominator** (6) — the per-suit total is derived from
  `POINTS_PER_RANK` (ace = 1), giving 91 instead of the hard-coded 104, so
  the bar can fill and the `/N` readout is accurate.
- **MatchBadge hand number** (7) — the badge takes the live
  `HandState.handNumber` (1-based, current hand) instead of
  `MatchState.handNumber` (completed hands), fixing the one-behind display in
  local and remote play.

A third pass took the engine/driver correctness group (3 findings):

- **Spades tournament partnership tie** (3) — the Spades `GameDef` now
  declares `partnerships: [[0,2],[1,3]]`, so the tournament harness's
  `winnersOf()` credits both partners on a team win instead of the
  free-for-all branch reporting every hand as a tie.
- **Non-integer bids** (4) — `applyBid` now rejects a non-integer/NaN bid
  (`Number.isInteger`), so in-process callers are guarded like the wire
  schema already was; a fractional bid can no longer dodge the hook rule or
  sit un-hittable.
- **Bot bid-fallback harmonization** (9) — a shared `fallbackBid(hookForbidden)`
  helper (0, or 1 when the hook forbids 0) now backs all three drivers
  (simulator, LocalClient, useMatch), replacing LocalClient's wedging bare-0
  default and useMatch's uncaught throw.

A fourth pass took the remaining driver/continuity robustness group (3 findings):

- **Illegal bot move no longer wedges the match** (8) — a new
  `src/core/botMove.ts` provides `fallbackMove` (a guaranteed-legal move per
  phase) plus `legalizeBotMove` / `applyBotMoveWithFallback`. The two real
  drivers now re-validate a bot's candidate and substitute a legal fallback:
  `useMatch` applies it locally, `LocalClient` swaps it before sending over the
  wire. Validating a seat's OWN move on the reconstructed view is exact
  (own-move legality never depends on opponents' hidden cards), so there are no
  false positives. No shipped bot triggers this; it's a robustness guard, and it
  warns when it fires.
- **Deeper corrupt-save validation** (11) — `isValidHandShape` now validates the
  phase's discriminated-union *shape* (a `playing` phase must carry a `trick`, a
  `scoring` phase a `result`, an `auction` its `calls`, …) plus the seat-indexing
  and tuple fields (`dealer`, `wonCards`, `trump`, `breakStatus`, `bids`) that a
  resume reads. This rejects shape-valid-but-crashing blobs into the documented
  fresh-deal fallback instead of an ErrorBoundary. It stays purely structural —
  every check holds for any engine-produced state, so a healthy save is never
  rejected — and deliberately does not attempt full rule-consistency (that would
  risk false-rejecting good saves).
- **Replay deal-splice fixed** (12) — `useReplayRecorder` now resets the
  snapshot stack on a redeal that lands on the *same* hand number (Restart during
  hand 1, or switching games at hand 1), detected via a monotonic
  `progressOrdinal` that strictly increases through a single deal and drops on a
  fresh one. A partial deal can no longer be spliced onto the next.

A fifth pass took all 13 notes (23–35) plus a dedicated cross-file
consistency sweep (rules are stated in each game's `rulesText`, the
`gameCatalog` concepts/intro — both surfaced by the Settings *Rules* tab —
plus README/CHANGELOG/GAME_IMPROVEMENTS and code comments).

Player-facing copy made precise: Hearts' all-hearts lead exception (23, in
`rulesText` + the catalog concept); Wizard's first-Wizard-wins, led-Wizard-
frees-follow, and all-Jesters-to-the-leader rules (24, 25, in `rulesText` +
concept); Sloppy Seconds' aces-count-1, distinct-value second-place tie, and
always-on 5-point floor (30, in `rulesText`); Spades' sandbag penalty and
nil-contract exclusion added to the catalog (previously code/`rulesText` only);
and the Bridge four-opening-passes pass-out added to the catalog.

Code comments documenting deliberate behavior: DeclarerPeek as a non-canonical,
local-only, information-inert kibitzer view (26); Bridge board-1 dealer = South,
a cosmetic offset from the official chart that doesn't affect scoring (27);
`matchWinners` ties → all-tied seats co-win, no play-on (28); the SS floor is
always-on, not "Optional" (29); the tournament harness plays every hand as hand
#1, so dealer is always seat 0 / Hearts always passes left / Diminishing Whist
is always 7-card (31); full completed-trick history is public by design —
perfect recall (32); Hearts simultaneous passing is serialized by exact
optimistic concurrency (33); per-hand `terminalReward` doesn't model the Spades
sandbag penalty, so search bots value each bag at +1 (34; superseded in 3.0.0: Spades' reward charges 10 per bag); and a
"Show all hands" warning now appears in Settings when it's enabled alongside
more than one human seat, since it defeats hot-seat handoff concealment (35).

Cross-file conflicts fixed beyond the 13: the `bridgeImps` header still said
"the standard table" (whole-IMP) though the code and `rulesText` use the
continuous tenth-IMP scale; the shared Bridge header's "passed-out board scores
0" was true only for base Bridge (the IMP variant scores against par); and the
Wizard trump-flip comment's "Dealer picks trump" overstated an automatic
heuristic (Wizard has no pick move; Euchre's `trumpCall` and `TrumpPicker` came in 3.0.0).

Deliberately left: the Wizard tagline/intro ("Wizards win, Jesters lose") stays
evocative onboarding copy — the reference surfaces (`rulesText` + concepts) now
carry the exact rules, per the catalog's own "short, evocative" contract. The
artifact v3.0 README in `artifact/` (which describes the old discard-only "broken"
rule) is left untouched as a historical snapshot. A few consistent-but-redundant
prose copies (e.g. the Hearts passing schedule stated in header + `rulesText` +
catalog) were noted as drift risks but not restructured.

A sixth pass closed the last open finding, 10 (determinize forgetting the
perspective's own passed cards):

- **Pass-memory** (10) — the engine now stamps `HandState.passLog` at the pass
  swap (`performPassSwap`): per seat, the cards it passed and the recipient (a
  new `PassRecord`). `determinize` reads only the *perspective's own* entry and
  seats its still-unplayed passed cards with that known recipient — dropping them
  from the unknown pool and pre-seating them like the flipped trump card — so MC
  bots (Forecaster/Strategist) no longer scatter their own passed cards across
  all three opponents. A played passed card is already in `known` via
  `wonCards`/the trick, so only outstanding cards are constrained; the deal stays
  conservation-clean.

  On the privacy concern that made this a deferred item: `passLog` is
  **server-authoritative / local only**. The wire projection and reconstruction
  build views field-by-field (no spread), so it is never projected — no client
  ever learns another seat's pass, and a determinizing bot reads only its own
  entry. Remote-bot play (`LocalClient`) therefore keeps today's behavior with
  zero new leak surface; the fidelity gain lands in local play, where the MC bots
  actually run against humans. A wire-carried variant (so remote bots also get
  the constraint) remains an optional future follow-up. *(Shipped in 3.0.0 as
  `PlayerView.ownPass`: the viewer's own pass is projected; other seats' never.)*

**All 35 findings from this audit (13 of them notes) are now resolved.**

### Confirmed correct — highlights per game

- **Hearts** — pass rotation left/right/across/hold with hold every 4th hand;
  exactly-3 pass validation (membership, uniqueness, commit-once); 2♣ holder
  recomputed *after* the swap and forced to lead the 2♣; no points on trick
  one incl. off-suit discards, with the all-points exception (Q♠ playable);
  hearts unleadable until broken with the hearts-only exception; Q♠ = 13,
  hearts 1 each, hand invariant 26; moon = shooter 0 / others +26; first to
  100 loses, lowest wins. `heartsBroken` survives the wire and reloads.
- **Spades** — fixed partnerships with identical dual-write to both partners;
  bids 0–13, no hook; nil ±100 judged independently, nil tricks excluded from
  the contract but counted as bags; 10×bid + 1/bag; sandbags −100 per 10
  accumulated bags on the `finalizeMatch` aux seam (exact-10, over-10, and
  multi-crossing all correct, applied before the winner check, carried over
  the wire and persistence); spades unleadable until broken with the
  spades-only exception; first team to 500.
- **Bridge (both variants)** — auction legality exhaustively verified
  (insufficient bids, double/redouble side and state rules, 3-passes-after-a-
  bid vs 4-opening-passes pass-out); declarer = first of the winning side to
  name the final strain; opening lead left of declarer; dummy exposed to all
  only after the opening lead, declarer controls the dummy in local, remote,
  and bot play while the dummy's own player is locked out; **contract scoring
  verified against an independently coded official duplicate table across all
  2,940 level×strain×doubling×vul×tricks combinations — zero mismatches**;
  canonical 16-board vulnerability cycle; IMP table matches WBF Law 78 at all
  24 boundaries, continuous tenth-IMP scale consistent with it.
- **Wizard** — 60-card deck; documented 7-card variant; trump flip incl.
  jester→no-trump; specials always legal; first Wizard wins; jester-led suit
  fixed by the first subsequent real card; led Wizard frees the whole trick;
  all-jester trick to the leader; 20+10×bid / −10 per trick off, no floor.
- **Oh Hell** — 7-card hands, flipped-card trump excluded from all hands;
  dealer bids last; hook rule computed for the dealer, enforced in engine,
  greyed out in `BidPicker`, and re-validated server-side; hit = bid×10+10,
  miss = 0.
- **Whist / Diminishing Whist** — dealer's last-dealt card is trump (and stays
  in hand, publicly flipped); 7→1 hand-size cycle repeating at 7, 1-card hand
  completes and scores; 1 point per trick; targets 30 / 14.
- **Sloppy Seconds** — faithful port of the artifact v3.0 spec: first break marks the
  suit ineligible, second distinct break sets trump immediately (mid-trick,
  applying to the current trick); per-suit second-place scoring with distinct-
  value ties; ace ranks 14 for tricks but scores 1; 5-point floor as the last
  stage with raw preserved.
- **Cross-cutting** — deal integrity (no duplicate/lost cards, all games incl.
  60-card Wizard and variable hand sizes); dealer rotation; correct first
  leader per game; winner leads next; `def.scoring` applied exactly once per
  hand; win orientation (Hearts lowest-wins, all others highest) matches every
  game's docs; forged card suits/ranks canonicalized by id at `applyPlay`, so
  a hostile client cannot corrupt lead-suit or trick resolution.

---

## Confirmed findings

Every finding below survived 3-lens adversarial verification (0 of 35 were
refuted). None affects engine rule enforcement or score computation.

### Major — play-experience defects

1. **Hot-seat: a bot's hand renders face-up before the first handoff**
   (`src/ui/App.tsx:238`). In multi-human hot-seat with a bot on seat 0,
   `viewerSeat` initializes to 0 and is never re-pinned during bot turns, so
   the bot's full hand is shown in the `HandFan` (table drawn from the bot's
   perspective) from mount until the first human turn's `HandoffOverlay` is
   accepted — on fresh load and on resume.
2. **Hand-summary modal renders from a stale `MatchState`**
   (`src/ui/App.tsx:672`). `finalizeHand` only runs when *Continue* is
   clicked, so the summary's match row excludes the hand just scored, the
   Spades bag readout shows the pre-hand accumulator (a −100 sandbag penalty
   never visibly lands anywhere), and at match end the modal first offers
   "Next Hand" because `match.winners` is still null. Engine scores are
   correct; only this modal's snapshot is stale.

### Minor — edge cases and layer inconsistencies

3. **Spades tournament winners always tie** (`src/games/spades.ts:76`): the
   def never declares `partnerships`, so `winnersOf()` takes the
   free-for-all branch where partners (equal by dual-write) always share top
   score — contradicting `tournament.ts`'s own comment that Spades/Bridge "no
   longer report every hand as a tie".
4. **Non-integer bids accepted in-process** (`src/core/engine.ts:138`):
   only the wire schema enforces `int`; a fractional/NaN bid from a local
   caller or bot sidesteps the hook-rule equality check and can never score.
5. **Spades hand-summary "MADE/SET" label ignores the nil rule**
   (`src/ui/components/HandSummaryModal/SpadesBreakdown.tsx:39`): recomputes
   made as `teamTricks >= teamBid` including the nil bidder's tricks instead
   of reading the breakdown's `teamMade`, so set-with-failed-nil shows "made".
6. **SuitPulse denominator wrong for SS** (`src/ui/components/scoreboards.tsx:19`):
   `TOTAL_PER_SUIT = 104` assumes ace = 14 points, but ace scores 1 (true
   total 91) — the bar starts ~87% full and the `/104` readout overstates.
7. **MatchBadge shows the completed-hand count** (`src/ui/components/MatchBadge.tsx:29`):
   reads `match.handNumber`, which is 0 during hand 1 — the badge is one
   behind all match, local and remote.
8. **A bot emitting an illegal move wedges the match silently**
   (`src/server/LocalClient.ts:100`; same in `useMatch`): no driver
   re-validates or substitutes a legal fallback. (No shipped bot currently
   does — all bot bid paths were verified hook-safe — this is robustness.)
9. **Drivers disagree on the missing-`chooseBid` fallback**
   (`src/server/LocalClient.ts:166`): LocalClient bids 0 ignoring the hook
   rule (wedging the dealer turn when 0 is forbidden); `simulator.ts` is
   hook-aware (0→1); `useMatch` throws uncaught inside `setTimeout`.
10. **Determinize forgets the perspective's own passed cards**
    (`src/modules/determinize.ts:68`): `performPassSwap` keeps no record of
    who passed what, so MC bots randomize their *own* passed cards across all
    three opponents — an information-set error (a real player knows exactly
    which 3 cards sit with the recipient until played).
11. **Corrupt-save validation is shallow** (`src/ui/data/persistence.ts:200`):
    `isValidHandShape` checks phase kind + array-ness only, so shape-valid but
    rule-inconsistent blobs resume into crashes (ErrorBoundary, not the
    documented fresh-deal fallback), hangs, or a silently disabled hook rule.
12. **Replay can splice two deals together** (`src/ui/hooks/useReplayRecorder.ts:26`):
    the recorder only resets when `handNumber` *changes*, so a redeal landing
    on the same hand number (Restart during hand 1; switching games at hand 1)
    scrubs a rule-impossible mixed sequence.

### Doc-mismatches — the code is right, the copy is stale
*(one exception: #17, where the docs promise an interaction the code lacks)*

13. **Hearts "broken" definition** (`src/ui/data/gameCatalog.tsx:131`): intro
    copy still says broken = "played off-suit on a non-hearts trick" (artifact v3.0
    discard-only rule); the engine deliberately breaks on *any* heart played
    (CHANGELOG-documented fix), including a heart led via the all-hearts
    exception.
14. **Bridge auction end** (`src/games/bridge.ts:123` rulesText + catalog):
    "ends after three consecutive passes" omits that with no bid it takes
    FOUR passes, and base-Bridge rulesText never says a passed-out board
    scores 0-0 and advances.
15. **Spades nil vs contract** (`src/games/spades.ts:142` rulesText):
    "made = 10 × teamBid + extras" / "Team bid = sum of partner bids" implies
    all team tricks count; scoring (correctly, per the 2.0.0 fix) excludes a
    nil bidder's tricks from the contract — stated only in README/comments.
16. **Wizard jester-led copy** (`src/ui/data/gameCatalog.tsx:167`): "the next
    non-Jester sets the lead" — code (defensibly) uses the next non-*special*:
    after jester→wizard, a later real card still fixes the suit.
17. **Wizard "Wizard flipped → dealer picks"** (`src/games/wizard.ts:88`):
    rulesText promises a dealer choice; no pick move or UI exists — the
    engine silently auto-selects the dealer's longest non-special suit
    (artifact v3.0-parity behavior, but the doc oversells it as a decision).
18. **UI README claims a Spades pass phase** (`src/ui/README.md:29`):
    describes PassPicker as "Hearts/Spades" — Spades has no passing phase.
19. **`dealHand` comment claims artifact v3.0 parity for the fixed seat-0 first dealer**
    (`src/core/engine.ts:54`): artifact v3.0 randomized the first dealer; the comment
    mis-documents a real (harmless, but positional) deviation.
20. **GAME_IMPROVEMENTS.md still describes whole-IMP conversion**
    (`GAME_IMPROVEMENTS.md:26`): the implementation (and in-app rulesText,
    corrected in 2.2.0) uses the continuous tenth-IMP scale.
21. **Determinize failure-counter contract comment is wrong on both halves**
    (`src/modules/determinize.ts:47`): non-zero counts arise from the greedy
    dealer's documented incompleteness, and no smoke-suite check exists.
22. **Replay header overpromises** (`src/ui/components/ReplayViewer.tsx:1`):
    bids, Hearts passes, and auction calls are recorded as snapshots but
    render as empty-felt frames; the exposed dummy is never shown.

### Notes — correct/deliberate behavior that is undocumented

23. Hearts: the all-hearts exception to "can't lead hearts until broken" is
    implemented (and canonical) but the rulesText parenthetical only covers
    the first-trick clause (`src/games/hearts.ts:97`).
24. Wizard: "Jesters always lose" is contradicted by the (canonical,
    implemented) all-jester-trick-to-the-leader rule — only code comments say
    so (`src/games/wizard.ts:88`).
25. Wizard: a led Wizard freeing the whole trick from follow-suit is
    implemented but never stated in player-facing copy (`src/modules/legalMoves.ts:53`).
26. Bridge: a human dummy is shown the *bot declarer's* hand (DeclarerPeek
    kibitzer view) — information-inert but non-canonical, local-only, and
    undocumented (`src/ui/components/DeclarerPeek.tsx:18`).
27. Bridge: board 1's dealer is seat 0 = South; the official duplicate chart
    starts at North (cosmetic mapping offset) (`src/core/engine.ts:54`).
28. Spades: if both teams cross the target tied, all four seats co-win rather
    than playing on (engine-generic tie handling, undocumented) (`src/core/engine.ts:597`).
29. Sloppy Seconds: the 5-point floor is hardwired always-on, though the artifact v3.0
    spec made it a toggle and the file header still calls it "Optional"
    (`src/games/sloppySeconds.ts:61`).
30. Sloppy Seconds: the Rules tab omits the floor, the A=1 point rule, and
    tie handling that the artifact v3.0 deep-dive documented (`RulesTab.tsx:19`).
31. Tournament harness plays every hand as hand #1 of a fresh match — dealer
    always seat 0 (persistent positional bias in stats), Hearts always passes
    left, Diminishing Whist only ever plays 7-card hands
    (`src/ui/data/tournament.ts:121`).
32. Full completed-trick history is visible to everyone in every game
    (perfect recall of quitted tricks) — a fine variant, but stated nowhere
    (`src/wire/view.ts:56`).
33. Hearts passing is by-rule simultaneous, but exact-version optimistic
    concurrency serializes concurrent pass commits (client resubmits;
    correctness unaffected) (`src/server/InProcessServer.ts:421`).
34. Search bots don't see the sandbag penalty: `terminalReward` reads hand
    scores only, so bags are valued at a flat +1 (`src/bots/reward.ts:14`).
35. "Show all hands (debug)" stays active in multi-human hot-seat, silently
    defeating handoff concealment, with no warning copy
    (`src/ui/components/Table.tsx:83`).

---

## Coverage

| Audit surface | Rules verified | Findings |
|---|---:|---:|
| Hearts | 35 | 2 |
| Spades | 36 | 3 |
| Bridge mechanics (auction/dummy/play) | 36 | 2 |
| Bridge + IMPs scoring/vulnerability | 40 | 2 |
| Wizard | 31 | 3 |
| Oh Hell + Diminishing Whist | 37 | 0 |
| Whist + Sloppy Seconds | 36 | 3 |
| Engine core (deal/turn/phase/match) | 43 | 3 |
| Rule modules (trickWinner/legalMoves) | 35 | 0 |
| Scoring pipelines | 34 | 2 |
| UI enforcement parity | 49 | 4 |
| Wire/server enforcement | 37 | 2 |
| Docs parity sweep | 67 | 5 |
| Bot move legality | 28 | 2 |
| Search-bot rule-model fidelity | 41 | 3 |
| Resume/replay/hot-seat continuity | 31 | 5 |
| **Total** | **616** | **35** (after dedup) |

*Findings column = deduplicated findings primarily attributed to that surface;
several were independently found by multiple surfaces.*
