# TRYSTERO

**A platform for trick-taking card games.**
Project document · v3.0 (May 2026)

> *"Look for the muted post horn."*

---

## 0. About this document

This is the living project document for Trystero. It serves three audiences:

- **The implementation team** building the TypeScript port and beyond ("the code boys"). For you, this doc is your single source of truth: design rationale, type system, test invariants, empirical baselines, what NOT to retry. Start with §1 (vision), §12 (onboarding), then §3 (architecture). Skim the rest before writing code.
- **Future contributors** joining the project after the port lands. For you, this doc explains why things are the way they are.
- **Project leadership** (Jeff). For you, this is the roadmap and the memory — everything we worked out together, in one place that won't disappear when the conversation ends.

The doc is meant to **grow**. Sections become outdated as Trystero evolves; that's expected. When something changes, update the relevant section and note it in the changelog at the bottom. The Decisions Log (§6) is append-only — past decisions are recorded permanently with their rationale, even when superseded, so we never re-litigate them by accident.

**Sibling documents in this drop:**
- `trystero.html` — the built v3.0 artifact (single-file React, ~333KB)
- `trystero.jsx` — the working source (~7,400 lines, well-commented)
- `README.md` — user-facing rules, feature list, ladder by game
- `trystero-design-document.md` — earlier architectural exploration (kept for reference)
- `tests/` — preserved regression test suite (six test files + build script)

The artifact validates everything in this document empirically. When in doubt, run the artifact.

---

## 1. Vision

Trystero is a platform for the entire family of **trick-taking card games**. Whist, Hearts, Spades, Oh Hell, Wizard, Pinochle, Euchre, 500, Bridge, Skat, Tarot/Tarock, Belote, Schafkopf, Klaberjass — and the obscure ones too. The named families alone span perhaps 80–120 distinct games in active or historical play across Europe, the Americas, and East Asia. Most share a common skeleton: deal cards, optionally bid, follow suit, win tricks, score the hand, repeat until target.

**The platform thesis**: that skeleton is so dominant that a well-factored engine can implement most of these games as *configuration*, not as new engines. Trystero's value as a platform is the seam — the line between "engine concerns" (what's the same across all games) and "rule concerns" (what differs). Get the seam right and adding the 87th game is a one-day exercise. Get it wrong and every new game is a full project.

We are not trying to be Bridge Base Online. We are not trying to win a championship for our bots. We are trying to build the cardroom: a single, beautifully-rendered, AI-opponent-rich, browser-playable, eventually-online-multiplayer venue for **the entire genre**. Sloppy Seconds (the indie game we started with) and Wizard (the modern entry) sit alongside Whist (the 18th-century classic). They share the same engine. They share the same bots. They share the same shop.

### The 100-games promise

100 is a North Star, not a release goal. v3.0 supports five games. Each new game tests the platform — when adding game N+1 surfaces an architectural strain, we generalize. The platform is *finished* when adding a new trick-taking game requires no engine changes, only configuration. We're not there yet (Wizard's special cards required `nextLeadSuit` and `IS_SPECIAL_CARD`; Spades will require partnership generalization). But every game we add either fits the existing seam or teaches us how to widen it.

Concretely, the 100-games target requires that all of these become **configurable**, not engine-coded:

- Deck composition (size, suits, ranks, specials)
- Player count (2, 3, 4, 5, 6, 7) and partnership structure (none, 2v2, 3v1, multi-team)
- Hand size (fixed, variable across hands, shrinking, growing)
- Phases (deal → meld? → bid? → exchange? → pass? → play → score)
- Trick rules (must-follow, must-beat, optional-follow, super-trumps)
- Trump rules (none, fixed-by-deal, fixed-by-bid, emergent-by-play, special-cards)
- Bidding (none, simple, modal, partnership-coordinated, declarer-determined)
- Scoring direction (high wins, low wins) and units (tricks, card-points, bid-payoff, composite)
- Special cards (wizards, jesters, jokers, marriages, melds)
- Target conditions (first to N, fixed number of hands, knockout)

A truly platform engine knows about *all* of these as dimensions. v3.0 knows about most of them but encodes only a subset in registry flags. §10 catalogs the gap.

### Design principles

1. **The registry is the seam.** Game-specific rules live in registry entries (`GAMES[gameMode]`); engine code is game-agnostic and consults the registry. When you find yourself writing `if (gameMode === 'wizard')` in engine code, that's a smell — promote it to a registry flag.
2. **Tests encode invariants, not implementations.** The smoke test confirms 30 game × bot combinations don't crash. It does NOT confirm the implementation; it confirms the *invariant* (the engine survives any legal sequence). Failed experiments are documented in §6 with the empirical evidence that killed them.
3. **Empirical baselines beat theoretical strength.** Bot ladders are validated by 1000-hand tournaments, not by analysis. The CRN-at-play-time experiment looked theoretically sound; empirically it regressed. Numbers settle disputes.
4. **Honest about uncertainty.** Where the seam strains, we say so. Where a decision was a guess, we say so. Where we don't know yet, we say so.
5. **Living code, living spec.** Both grow. Neither is sacred. But changes to either should respect the rationale captured in this document.

---

## 2. Current state (v3.0)

### Games shipped

| Game | Era | Key feature | handSize | hookRule | lowScore | specials |
|---|---|---|---|---|---|---|
| **Sloppy Seconds** | 1996 (Peter Schell / Cheapass) | Second-most points scores; emergent trump | 13 | — | — | — |
| **Whist** | 1742 | Classic plain-trick; trump from dealer flip | 13 | — | — | — |
| **Oh Hell** | 1930s | Exact-bid plain-trick with screw-the-dealer | 7 | ✓ | — | — |
| **Hearts** | 1850s | Inverse trick-taking; card-passing | 13 | — | ✓ | Q♠ = 13pt |
| **Wizard** | 1984 (Ken Fisher) | Oh Hell variant with always-win Wizards / always-lose Jesters | 7 | — | — | ✓ |

All five games are real (not toy implementations). All five have been played by humans. All five are validated by the empirical bot ladder in §9.

### Bots shipped

Six strategies, each with measurably-different play. Listed from least to most skilled overall:

| Strategy | Algorithm | Hearts win-rate vs Tact² | Wizard bid-hit |
|---|---|---|---|
| **Random** | Uniform-random over legal moves | ~25% | ~25% |
| **Saboteur** | Deliberately wrong play (inverse heuristic) | ~15% (Hearts), 0% wins (Wizard) | 0% |
| **Tactician** | Rule-based heuristic with table-memory consultation | ~24% | ~39% |
| **Specialist** | Tactician aliased outside Sloppy Seconds; SS-specific in SS | ~24% | ~39% |
| **Forecaster** | Flat Monte Carlo with biased rollout policy | ~24%¹ (Hearts), ~33% (Wizard) | ~47% (Wizard) |
| **Strategist** | Information-Set MCTS with UCB1, tree reuse across turns | ~27% (Hearts), ~46% (Wizard) | ~61% (Wizard) |

¹ Hearts numbers use v2.8 MC pass-evaluation; earlier v1 heuristic gave Forecaster 16%, Strategist 19%. The MC pass-eval is documented in §5.
² Tactician × 3 baseline. See §9 for full ladder.

Bots are differentiated by **epistemics** (what they know and how they reason), not stats. A Strategist is not a "stronger Tactician" — it sees a different problem (a tree of futures vs. a single rule-evaluation). That's why the personality layer (§5) has each bot speaking in a different voice: it reflects a real difference in how they think.

### Features shipped

- **Game-picker splash modal** with per-game intro pages and full-rules link
- **Tournament harness**: Run 10/50/200 with rendered hands, Run 1000 batched (~30× faster, no per-hand rendering)
- **Tournament summary modal**: cumulative stats across runs sharing the same seat strategies; per-hand histogram; champion determination game-aware
- **Bid visibility**: BidBadge component on every player panel (compact for W/E vertical seats, wide for N seat and seat 0); table-level bid-tension summary in TricksBoard
- **Bot reasoning peek**: Strategist's MCTS tree top-5 candidates visible in side panel (toggle in settings)
- **Bot speech**: per-strategy line buckets across 7 event types (play / pass / bid / trickWon / queenDrop / wizardPlay / jesterPlay), with personality-appropriate vocabulary
- **Settings**: rules tab (per-game), game tab (mode + target score + handFloor for SS), bots tab (strategy per seat with explanations), visual tab (reduced motion, show-all-hands, etc.); keyboard shortcuts (Esc, ?, ,)
- **Welcome modal** doubling as game picker: opens to the Trystero brand; five game tiles; per-game intro; Begin or Full Rules

### Files

```
/mnt/user-data/outputs/
├── trystero.html              # The built artifact (single file, ~333KB)
├── trystero.jsx               # Working source (~7,400 lines)
├── README.md                  # User-facing
├── trystero-design-document.md# Earlier architectural exploration
├── PROJECT.md                 # This document
└── tests/
    ├── smoke24.js             # 30 game × bot combination smoke test
    ├── test_wizard_edges.js   # 19 Wizard edge cases
    ├── test_scoring.js        # 22 scoring math tests across all games
    ├── test_wizard.js         # Wizard empirical ladder runner
    ├── test_hook_real.js      # Oh Hell hook rule arithmetic verification
    ├── test_phase15.js        # Cross-game state sanity (200 hands × 5 games)
    └── build.js               # JSX → HTML build script (referenced for porting)
```

---

## 3. Architectural principles

These are the load-bearing invariants. Change them only with empirical justification.

### 3.1 The registry is the seam

```js
const GAMES = {
  sloppySeconds: { /* registry entry */ },
  whist:         { /* registry entry */ },
  ohHell:        { /* registry entry */ },
  hearts:        { /* registry entry */ },
  wizard:        { /* registry entry */ },
};
```

Each entry encodes the game's identity. Engine functions (`pickCard`, `pickBid`, `applyMove`, `determineWinner`, etc.) consult the registry rather than branching on game name. **Game-specific code in engine functions is a smell** — promote it to a registry property.

This is the seam that lets us scale toward 100 games. Right now the registry has:

- Identity fields: `id`, `name`, `short`
- Scoring config: `defaultTargetScore`, `targetScorePresets`, `lowScoreWins`, `negativeScoresCanWin`, `negativeScoreShift`, `floorSupported`
- Phase config: `hasBiddingPhase`, `hasPassingPhase`, `hookRule`, `handSize`
- Visual config: `scoreboardKind`, `suitPulseEnabled`, `mctsRewardLabel`
- Functions: `computeHandScores`, `initialHandState`, `onCardPlayed`, `getLegalMoves?`, `firstLeader?`, `passDirection?`, `passChoose?`
- `bots: { strategyId → fn }` — per-game bot dispatch
- `rulesText` — user-facing rules description

Some flags are mandatory (`computeHandScores`, `handSize`), some optional (`getLegalMoves` defaults to "must follow suit if you can"). §4 catalogs all of them.

The seam **strains** in a few places today; §10 catalogs where.

### 3.2 Bot dispatch is registry-driven

```js
// Inside pickCard()
const gameRules = GAMES[gameMode] || GAMES.sloppySeconds;
const bots = gameRules.bots;
return (bots[strategyId] || bots.heuristic)(botIdx, gameState, gameMode);
```

Six lines. Game-specific bot logic lives in `bots[strategyId]` per game. Adding a new game adds a new bot map; adding a new bot strategy adds a new entry to each game's map. The engine doesn't grow.

Some bots are aliased across games — Wizard's Tactician calls `whistTacticianChoose` because the play logic is the same (trump-aware trick taking). Some are unique — Hearts has its own Tactician because the objective is inverted. This is fine and explicit in the registry.

### 3.3 The phase set is finite (today)

Trystero v3.0 understands five phases:

- **`bidding`** — Oh Hell, Wizard. Players bid in turn order; phase ends when all four have bid.
- **`passing`** — Hearts. All four players simultaneously pick 3 cards to pass; phase ends when all four commit.
- **`playing`** — All games. The trick-taking loop. Phase ends when hands are empty.
- **`gameover`** — Final summary screen; resets on "New Game".
- **(implicit `dealing`)** — Not a player-visible phase; `dealNewHand` runs synchronously between hands.

§10 catalogs which additional phases are needed for the 100-games target (notable absences: `meld`, `exchange`, `declare`).

### 3.4 Speech is pure data

```js
const BOT_LINES = {
  random: { play: [...], pass: [...], bid: [...], trickWon: [...], queenDrop: [...], wizardPlay: [...], jesterPlay: [...] },
  saboteur: { ... },
  // etc.
};
const SPEECH_FREQ = {
  random:     { play: 0.65, pass: 0.95, ... },
  // etc.
};

function pickBotSpeech(strategy, event, context = null) {
  const freq = SPEECH_FREQ[strategy]?.[event] ?? 0.3;
  if (Math.random() > freq) return null;
  const lines = BOT_LINES[strategy]?.[event];
  if (!lines || lines.length === 0) return null;
  return lines[Math.floor(Math.random() * lines.length)];
}
```

Adding new events: add an event key to BOT_LINES + SPEECH_FREQ. Adding new strategies: add a new top-level key. Pure data; no engine changes. The `context` param is reserved for future context-aware lines (e.g., "Bid 4. Confident.") — currently unused but the signature is ready.

### 3.5 MCTS and Monte Carlo coexist

The Forecaster runs flat Monte Carlo (~16-40 rollouts per candidate move). The Strategist runs Information-Set MCTS with UCB1 selection, expansion, simulation, backpropagation. Both have their place.

**Flat MC** is cheap, simple, and explains itself ("I sampled 32 futures; this card averaged the most tricks"). It's how Forecaster gets to ~25%+ in most games while staying interpretable.

**IS-MCTS** is more expensive (1000+ iterations) but learns from rollouts via the tree, allocates more compute to promising branches via UCB1, and adapts mid-game. It's how Strategist breaks 40%+ in most games. The tree is cached across turns within a hand for additional efficiency (`mctsTreeCache`).

The MCTS reward function is game-aware via two flags:
- `lowScoreWins` (Hearts): rewards are inverted — `scale - rawScore`
- `negativeScoreShift` (Wizard): rewards are shifted into `[0, scale]` — `raw + 70` for Wizard

UCB1's normalization assumes rewards in `[0, scale]`, where `scale = mctsRewardScale(gameMode)`. Violating that bound breaks exploration calibration (bug P2 found exactly this issue in Wizard pre-fix).

### 3.6 MC bid optimization

Forecaster and Strategist both run Monte Carlo bid optimization for Oh Hell and Wizard:

```js
// ohHellBidMonteCarlo / wizardBidMonteCarlo
for (sample = 1..N_SAMPLES) {
  determinize opponent hands
  play out the hand with Tactician policy at all seats
  record tricks-taken-by-me
}
for (candidateBid = 0..handSize) {
  if (candidateBid === forbiddenHookBid) continue;
  expectedPayoff = average(payoff(took, candidateBid) for took in samples)
  if (expectedPayoff > best) best = candidateBid
}
return best
```

Wizard uses a different payoff function (hit = +20+10×bid; miss = −10×|diff|) than Oh Hell (hit = bid×10+10; miss = 0). The structural shape is identical. This was one of the cleaner places the registry seam paid off — a different `payoff()` and we're done.

### 3.7 MC pass-evaluation (Hearts only, currently)

Forecaster and Strategist evaluate candidate 3-card pass sets by simulation:

```js
candidates = generateCandidates(myHand)  // ~9 cards, C(9,3) = 84 combos
for (each candidate set) {
  for (sample = 1..N_SAMPLES) {
    determinize opponent hands
    model opponents as passing strategically (v1 heuristic on their determinized hands)
    play out the hand with Tactician policy
    record my final score
  }
  expectedScore = average across samples
}
return argmin(expectedScore)
```

The **adversarial pass-modeling** is the key insight: opponents are simulated as passing their high spades and the queen TO me, not as passing randomly. So the deduction puzzle of high-level Hearts — "the A♠ that arrives in my hand is signal, not noise" — is finally engaged by the algorithm. This took Strategist from 19% wins in Hearts (v2.7) to 27% (v2.8).

**CRN note**: at pass-time we use Common Random Numbers (reuse the same determinizations across candidates). At play-time we tried this and it regressed (§6.1). The difference: at pass-time, downstream outcomes vary by *much more* than CRN variance reduction, so the reuse is appropriate. At play-time, variance was already low and CRN tightened it around a biased mean. Empirical, not theoretical, distinction.

### 3.8 Determinization is the bridge between perfect-info and imperfect-info reasoning

MCTS and most MC methods are designed for perfect-information games. Trick-taking is imperfect-info (you don't see opponent hands). **Determinization** is the standard adaptation: sample a plausible perfect-info world consistent with what you've observed, run MCTS/MC on that, repeat many times.

```js
function determinize(gameState, myIdx) {
  // All cards in the deck (game-mode aware: Wizard = 60 cards, others = 52)
  const all = makeDeck(gameState.gameMode);
  // Subtract: my hand, cards on the table, cards in won-piles
  const unknown = all minus known;
  // Per-player void inference from completed tricks
  const voids = computeVoids(state);
  // Deal unknown cards to opponents respecting void constraints
  return shuffleRespectingVoids(unknown, voids);
}
```

The void inference is what makes determinization smarter than uniform sampling — if Player 2 went off-suit on a hearts lead, they have no hearts. We honor that in subsequent determinizations.

§10 notes a sharper version: instead of uniform-random sampling within constraints, **weighted** by how plausible each opponent's hand is given their plays so far (Bayesian opponent modeling). Future work.

### 3.9 Performance characteristics

Single-file React artifact. No memoization (`useMemo`, `useCallback`, `React.memo` — none used). Every game state change re-renders the entire tree; React's reconciler skips the actual DOM diffing. This is fine for v3.0 — measured to be well under 16ms per state change on modern machines.

Hot paths:
- `pickBotSpeech`: called once per bot turn; trivial.
- `computeTableMemory`: called inside Tactician's per-decision path; ~20 µs.
- `wizardBidMonteCarlo` / `ohHellBidMonteCarlo`: 40 samples × ~50 µs each = ~2ms per bid.
- `whistForecasterChoose`: 16-32 samples × ~50µs each per candidate = ~20ms per turn.
- `ismctsChoose`: 1000 iterations × ~10µs = ~10-30ms per turn.

Run-1000 batched mode skips React entirely and runs `simulateOneHandPure` in a tight loop: ~20-40 hands/second for Strategist, ~1000+/second for Tactician. Documented in §9.

The TS port shouldn't need optimization for v3.0 functionality. If we add Skat or Bridge with their order-of-magnitude-deeper bidding trees, that's the time to consider memoization, web workers, or WASM rollouts.

---

## 4. The game rules registry

This is the central abstraction. Every game is a registry entry; the engine consults the registry for everything game-specific.

### 4.1 Required fields

| Field | Type | Purpose |
|---|---|---|
| `id` | `'sloppySeconds' \| 'whist' \| 'ohHell' \| 'hearts' \| 'wizard'` | Stable identifier; used as key in `GAMES` map. |
| `name` | `string` | Display name (e.g., `'Sloppy Seconds'`). |
| `short` | `string` | Short label for badges and compact UI (e.g., `'SS'`, `'Wiz'`). |
| `defaultTargetScore` | `number` | Initial target score for a new game. |
| `targetScorePresets` | `number[]` | UI presets in the settings modal. |
| `handSize` | `number` | Cards dealt per player per hand. Currently fixed per game. |
| `computeHandScores` | `(players, applyFloor, ctx) => { handScores, breakdown, raw, floored }` | Scoring function. Per-game. |
| `initialHandState` | `({ deck, hands, dealerIdx, handSize }) => { trump, breakStatus, bids?, ... }` | Game-specific initial state computed at deal. E.g., Hearts' "no trump", Whist's "dealer's last card is trump", Wizard's "flipped card or dealer's longest". |
| `onCardPlayed` | `({ trump, breakStatus, handNumber, plays, leadSuit, card }) => { trump, breakStatus, trumpJustSet? }` | Per-card-played hook. Sloppy Seconds uses this to track emergent trump; Hearts uses it for `heartsBroken`. |
| `bots` | `Record<BotStrategyId, BotFn>` | Per-strategy bot dispatch. |

### 4.2 Optional / conditional fields

| Field | Type | Purpose |
|---|---|---|
| `lowScoreWins` | `boolean` | Hearts: lowest cumulative score wins. Default false. |
| `negativeScoresCanWin` | `boolean` | Wizard: when all players miss and scores are negative, the least-bad miss still wins. Default false. |
| `negativeScoreShift` | `number` | Wizard: amount to add to raw rewards before MCTS uses them. Ensures `[0, scale]` for UCB1 normalization. |
| `floorSupported` | `boolean` | Sloppy Seconds only: enable hand-score flooring (e.g., 5 pt minimum). Hearts/OH/Whist/Wizard ignore this. |
| `scoreboardKind` | `'suits' \| 'bids' \| 'avoidance'` | Which sub-scoreboard to render. |
| `suitPulseEnabled` | `boolean` | Sloppy Seconds only: visual emphasis on emergent trump. |
| `hasEmergentTrump` | `boolean` | Sloppy Seconds only: trump is set mid-hand by play. |
| `hasBiddingPhase` | `boolean` | Oh Hell, Wizard: bidding phase before play. |
| `hasPassingPhase` | `boolean` | Hearts: card-passing phase before play. |
| `hookRule` | `boolean` | Oh Hell: dealer's last bid can't make sum = handSize. Wizard explicitly false. |
| `mctsRewardLabel` | `string` | UI label in Strategist reasoning panel. |
| `rulesText` | `string` | User-facing rules in Settings modal. |
| `getLegalMoves` | `(state, playerIdx) => Card[]` | Override default "must follow suit". Hearts adds lead-restriction; Wizard adds specials-always-legal. |
| `firstLeader` | `({hands, players, dealerIdx}) => number` | Override default "dealer + 1". Hearts uses 2♣ holder. |
| `passDirection` | `(handNumber) => 'left' \| 'right' \| 'across' \| 'none'` | Hearts: rotation through 4-hand cycle. |
| `passChoose` | `(strategyId, botIdx, gameState) => Card[3]` | Bot pass logic per strategy. |

### 4.3 Adding a new game today

To add a game to the v3.0 registry:

1. Add an entry to `GAMES` with required fields
2. Implement `computeHandScores` for that game's scoring rule
3. Implement `initialHandState` (deal-time setup)
4. Implement bot dispatch in `bots` (typically aliasing Whist's family if it's plain-trick trump)
5. Add UI cases where game-specific rendering is needed (per-hand summary, scoreboard variant)
6. Add a test or two

That's 100-300 lines for a simple game (e.g., Knockout Whist). 500-1000 for a game with new bidding (e.g., Spades with bag penalty). 1500+ for a game with new structural concepts (e.g., Pinochle with meld phase).

The 100-games target requires that step 5 (UI cases) and the "new structural concepts" part shrink. §10 details how.

---

## 5. The bot architecture

Six strategies, each with a measurably-different cognitive style. The differentiation is **epistemic** — they see different problems.

### 5.1 The strategies

**Random** — Uniform sample over legal moves. Useful as a floor reference and for tournament debugging. No memory, no planning.

**Saboteur** — Deliberately wrong. Picks moves that maximize "obviously bad" heuristics. Inverse of the Tactician's preferences. Useful as a floor reference for win-rate (you should beat Saboteur in any game; if you don't, the game is broken). Saboteur sits below random in Hearts (~15% vs random's 25%) because the deliberately-wrong play is *strictly worse* than random. In Wizard, Saboteur reliably scores below zero (extreme bids cost real points).

**Tactician** (also `heuristic`) — Rule-based, with memory consultation. Looks at the table: what cards have been played, what's left, where opponents are void, what trumps remain. Uses these to make decisions per a small ruleset per game (different rules for SS vs Whist vs Hearts). Beats Random by 10-15pp consistently.

**Specialist** (also `heuristic2`) — Sloppy Seconds: a unique strategy that commits to a single target suit early and plays around it. Outside SS: aliased to Tactician. Documented as such in the registry (`bots.heuristic2 = whistTacticianChoose`). This is a deliberate design choice — the "single-minded commitment" voice and identity work across all games, but the mechanical play only diverges in SS.

**Forecaster** (also `lookahead`) — Flat Monte Carlo. For each legal move, runs N rollouts (16-40 depending on cards-left) using the Tactician's policy at all seats. Picks the move with the best expected outcome. Strong in Sloppy Seconds (~17% wins vs 3 Tacticians), weaker in Whist (~8%) because the Whist rollout policy is itself an approximation of an aggressive trick-taker, and the average-case bias hurts. Hearts: ~24% with v2.8 MC pass-eval. Wizard: ~33% wins, ~47% bid-hit.

**Strategist** (also `ismcts`) — Information-Set MCTS. For each turn:
- Build a tree rooted at the current state
- Iterate 1000+ times: SELECT (UCB1 down the tree), EXPAND (when a leaf is reached), SIMULATE (random rollout to terminal), BACKPROPAGATE (update visit count + value sum)
- Pick the most-visited child of the root
- Cache the tree across turns within a hand (`mctsTreeCache`)

Strongest bot overall. Hearts: ~27% wins with v2.8 MC pass-eval (was 19% with v1 heuristic pass). Wizard: ~46% wins, ~61% bid-hit (vs Tactician's ~39% — that 22pp gap is the headline strategist payoff in Wizard). Oh Hell: ~44%. Sloppy Seconds: ~52%.

### 5.2 The personality layer

Each strategy speaks in a different voice. Lines are tagged by event type (`play`, `pass`, `bid`, `trickWon`, `queenDrop`, `wizardPlay`, `jesterPlay`) and selected at runtime by random frequency lookup.

- **Random** — Säure-energy German-accent fragments. "Ach! Ach!", "Mein Gott, sparkles." Plays the role of the unmoored gambler.
- **Saboteur** — Cold gloating menace. "Down with it.", "Stack the wreckage." Vibe/Werfner energy. Wants the damage.
- **Tactician** — Methodical, by-the-book, slightly pedantic. "Following lead.", "Sloughing high."
- **Specialist** — Single-minded commitment. "Committed.", "On-thesis."
- **Forecaster** — Probabilistic, sober statistician. "EV positive.", "Posterior confirmed.", "Wizard EV: locked."
- **Strategist** — Patient and deep. "Tree says hold.", "Branch resolved.", "A deterministic node." Yashmeen energy.

The voices reflect real cognitive differences. The Forecaster talks in distributions because that's literally what it's reasoning about. The Strategist talks in trees because that's literally what it's reasoning about. This is the thing that makes the system feel like a cardroom rather than four random functions.

For the TS port: BOT_LINES is pure data. Port it verbatim. The `context` parameter on `pickBotSpeech` is reserved for future use (e.g., "Bid four. Confident.") — decide whether to wire it or remove it.

### 5.3 Bot dispatch contract

```ts
type BotFn = (botIdx: number, gameState: GameState, gameMode?: GameMode) => Card;

// Each game's registry has:
type GameBots = {
  random:     BotFn;
  saboteur:   BotFn;
  heuristic:  BotFn;     // Tactician
  heuristic2: BotFn;     // Specialist (often = heuristic)
  lookahead:  BotFn;     // Forecaster
  ismcts:     BotFn;     // Strategist
};
```

The `gameMode` parameter is currently passed only to `ismcts` (because MCTS uses it to reach into `GAMES[gameMode]` for `applyMove` and reward functions). Others read from `gameState.gameMode` if needed.

**TS port note:** standardize on one convention. Either gameMode is *always* on the state object (preferred — single source of truth), or it's *always* a separate parameter (matches current `pickCard` signature). Mixing them as today is a TS-port-relevant code smell.

---

## 6. Decisions log

This section is **append-only**. Past decisions are kept here permanently, even if superseded, so we don't re-litigate them by accident. Each entry documents what was tried, what happened, and why we landed where we did.

### 6.1 Failed experiments — DO NOT retry without empirical justification

**FE-1: Common Random Numbers (CRN) at play-time** *(rejected v2.5)*

Hypothesis: when comparing candidate moves via MC rollout, reusing the same set of determinizations across candidates reduces variance and improves discrimination between similar candidates.

Implementation: at the top of the per-move loop, generate N determinizations once. For each candidate move, run rollouts on those same N worlds.

Result: empirically regressed Forecaster from ~17% wins (Sloppy Seconds vs 3 Tacticians) to ~14%.

Diagnosis: variance was reduced as expected, but reduced around a *biased mean*. The bias came from the rollout policy (Tactician at all seats) not the determinization. CRN locked in the bias.

Verdict: CRN at play-time is empirically harmful for our specific rollout policy. Could be reconsidered if rollout policy improves (e.g., higher-quality opponent models reduce the bias CRN was locking in). For now, **independent determinizations per candidate move**.

CRN at pass-time, by contrast, is *appropriate* (see §3.7). Different problem: pass candidates produce hands whose downstream outcomes vary by much more than play-time decisions. CRN's variance reduction wins.

---

**FE-2: Bid-aware play-time scoring** *(rejected v2.6)*

Hypothesis: in Oh Hell and Wizard, the Strategist should use a play-time reward function that knows about its own bid — rewards proportional to "did I hit?" rather than just "how many tricks did I get?".

Implementation: in `mctsReward`, for bidding games, compute the bid-payoff directly rather than the raw trick count.

Result: empirically broke the reward gradient. The Strategist would converge on bidding 0 and taking 0 tricks regardless of hand quality, because that was the locally-stable point with the new reward shape.

Diagnosis: in Oh Hell specifically, the +20 bid-hit-zero is the cheapest possible reward. With pure bid-hit-or-miss rewards, the search had no gradient toward "take more tricks" until it already had a winning configuration.

Verdict: bid-aware play-time reward is structurally tricky. The current approach — score by raw trick count, let the bid information enter only via the *bid optimization phase* — is empirically dominant. Reconsider only with a clean theoretical argument for why the gradient won't collapse.

---

**FE-3: Saboteur "keep high cards" inverse pass** *(rejected v2.8)*

Hypothesis: in Hearts, the Saboteur's "deliberately wrong" character should extend to passing — keep the high cards that the v1 heuristic dumps.

Implementation: inverted the v1 heuristic's selection: Saboteur picks the *lowest* 3 cards by danger-score, keeping high spades and high hearts.

Result: Saboteur's Hearts win-rate jumped from ~5% to ~24%. **Saboteur became accidentally good at shooting the moon.**

Diagnosis: Saboteur was holding A♠, K♠, Q♠, and high hearts. With these in hand and the inverse-of-shooting-the-moon strategy at play, Saboteur frequently shot the moon — taking all 26 points and dumping them on opponents. The "deliberately wrong" frame collapsed because in Hearts, taking points can be *correct* if you take them all.

Verdict: Saboteur reverted to v1 heuristic for Hearts passing. The personality layer has Saboteur saying "Gifts for the others. / Keep the dangerous ones." but mechanically they pass like Tactician. Documented in BOT_LINES and the code. This is OK — Saboteur's identity is "the floor", and the floor must be a *floor*, not a stealthy moonshooter.

**TS port note:** if you want to design a "true Saboteur" for Hearts, you need a model of moon-shooting that explicitly excludes that as a strategy. Not a near-term priority.

---

**FE-4: Audio system** *(deferred indefinitely, v0.3)*

Audio module skeleton exists in settings (master volume, etc.) but is commented out of the tab list. Decision was: ship without sound for v1; revisit when the platform feels mature.

The audio module's `masterVolume: 50` is still stored in settings state (dead data). Won't ship-block.

For the TS port: keep the audio settings shape, leave the implementation absent. Reactivate when we want sound.

### 6.2 Decisions that landed

**D-1: Five games, not three** *(v3.0)*

We could have shipped v3.0 with just Sloppy Seconds + Hearts + one bidding game. Adding Whist (trivial) and Wizard (substantial) was a test of the registry abstraction. Wizard required `nextLeadSuit`, `IS_SPECIAL_CARD`, wizard-aware `determineWinner` extensions, and a `wizardBidMonteCarlo` — all behind clean seams. The four existing games' tests passed unchanged.

That's the evidence that the registry seam holds. The next game (Spades, Pinochle, Euchre) is the next test. If adding the 6th game requires re-engineering, that tells us where the seam needs to widen.

**D-2: Bot personality layer as pure data** *(v2.8)*

The alternative was a "personality interface" with each strategy implementing voice methods. We chose pure data because:
- Lines are user-facing text and benefit from being editable without code changes
- The selection logic (frequency, event type, line bucket) is identical across strategies
- No personality-specific code paths means no per-strategy bugs

The trade-off: no context-aware lines (yet). The `context` parameter is reserved.

**D-3: MC pass-evaluation as adversarial** *(v2.8)*

When Forecaster/Strategist evaluate "what if I keep the Q♠?", the simulation models opponents as passing *strategically* (v1 heuristic on their determinized hands) rather than randomly. This means the algorithm correctly anticipates "one of the opponents is probably passing A♠/K♠ to me", which is the deduction puzzle of high-level Hearts.

Empirical lift: Strategist 19% → 27%, Forecaster 16% → 24%. The first time MC bots cleared the 25% random-line in Hearts.

**D-4: One artifact, one engine** *(v1.0 onward)*

Trystero is a single-file React artifact, not a stack with engine-as-library + UI-as-separate-app. This was the right call for v1-v3 because it kept feedback loops tight and architectural choices reversible. It's NOT the right call long-term. Stage 2 (the TS port) splits engine from UI; Stage 3 (multiplayer) adds the network layer; Stage 4+ assumes a real repo structure.

**D-5: gameMode persisted on game state** *(v3.0.x)*

Previously `gameMode` was derived from `settings.gameMode` and threaded as a separate parameter where needed. Result: bug B6 — three functions silently mis-routed in Wizard because `gameMode` wasn't on the state. Fix: include `gameMode` in `dealNewHand`'s output. The game state is now the authoritative source.

**TS port note:** make this a non-optional field on `GameState`. The TS compiler should refuse a state object without it.

**D-6: hookRule as a registry flag** *(v3.0.x)*

Previously `forbiddenHookBid` hardcoded Oh Hell's hook rule. Wizard needed it disabled, so we added a `hookRule: boolean` registry property. Now `forbiddenHookBid` consults `GAMES[gameMode].hookRule` and returns `null` when false. Bug-free for both games.

This is the canonical pattern for game-specific rule variation: registry flag + engine consults flag.

**D-7: `negativeScoreShift` for Wizard MCTS** *(v3.0.x)*

UCB1 normalization assumes rewards in `[0, scale]`. Wizard's raw rewards can be `[-70, +90]`. Solution: `negativeScoreShift: 70` shifts rewards into `[0, 160]` (with `scale = 160`). The Strategist's exploration/exploitation balance is now correctly calibrated.

Generalization: any game with negative-possible rewards should set this flag with the absolute value of the worst possible score.

### 6.3 Things still under deliberation (TS port should make a call)

**U-1: `gameMode` parameter convention**

Currently inconsistent: `pickCard(strategyId, botIdx, gameState, gameMode)` takes it as separate arg; `pickBid(strategyId, botIdx, gameState)` reads from `gameState.gameMode`. Pick one for the TS port.

Recommendation: state-only. Bug B6 happened because we missed threading it through; if it's always on state, that bug class disappears.

**U-2: Bot speech `context` parameter**

`pickBotSpeech(strategy, event, context = null)` accepts but ignores context. Either wire it (and let lines reference `context.bid` etc.) or remove it.

Recommendation: wire it. The "Bid four. Confident." class of lines is a clear win for the personality system.

**U-3: Tournament summary mid-tournament behavior**

Currently `Run 1000` runs in a tight loop with no per-hand UI. `Run 10/50/200` renders each hand with delays. The cutoff is arbitrary.

Recommendation: progressive disclosure — render the *first* hand of any tournament, then batch-skip the rest, then render the *last* hand. Gives the user a sense of the game without the time cost.

---

## 7. Type system (for the TS port)

These are starting-point proposals. The team has authority to iterate.

### 7.1 Card

```ts
type Suit = 'clubs' | 'diamonds' | 'hearts' | 'spades';
type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

interface StandardCard {
  suit: Suit;
  rank: Rank;
  id: string;  // e.g., 'spades-14' (deterministic from suit+rank)
}

interface WizardCard {
  suit: 'wizard';
  rank: 15;   // higher than any standard rank
  id: string; // e.g., 'wizard-1' (4 instances, indexed)
}

interface JesterCard {
  suit: 'jester';
  rank: 0;    // lower than any standard rank
  id: string; // e.g., 'jester-1' (4 instances, indexed)
}

type Card = StandardCard | WizardCard | JesterCard;

// Bug class B4 ("engine assumes standard suits") was a missing exhaustiveness
// check on this discriminated union. With TS, any switch on c.suit that doesn't
// handle 'wizard' / 'jester' is a compile error. Worth enforcing.
```

Future games may add more special suit kinds (jokers in some variants, marriages in Pinochle, melds in 500). Plan for extension.

### 7.2 GameMode and BotStrategyId

```ts
type GameMode =
  | 'sloppySeconds' | 'whist' | 'ohHell' | 'hearts' | 'wizard'
  // Future:
  // | 'spades' | 'euchre' | 'pinochle' | 'fiveHundred' | ...
  ;

type BotStrategyId =
  | 'random' | 'saboteur' | 'heuristic' | 'heuristic2' | 'lookahead' | 'ismcts'
  // Future:
  // | 'moonshooter' | 'partnershipMCTS' | ...
  ;

type SeatStrategy = BotStrategyId | 'human';
```

### 7.3 GameRules

Mandatory + optional fields. Use a discriminated union or separate optional fields based on phase capabilities.

```ts
interface GameRules {
  // === IDENTITY ===
  readonly id: GameMode;
  readonly name: string;
  readonly short: string;

  // === SCORING TARGETS ===
  readonly defaultTargetScore: number;
  readonly targetScorePresets: readonly number[];
  readonly handSize: number;

  // === SCORING SHAPE ===
  readonly lowScoreWins?: boolean;
  readonly negativeScoresCanWin?: boolean;
  readonly negativeScoreShift?: number;   // for MCTS normalization
  readonly floorSupported?: boolean;       // SS-only

  // === PHASE CAPABILITIES ===
  readonly hasBiddingPhase?: boolean;
  readonly hasPassingPhase?: boolean;
  readonly hasEmergentTrump?: boolean;     // SS-only
  readonly hookRule?: boolean;             // Oh Hell only (true); Wizard explicitly false

  // === UI HINTS ===
  readonly scoreboardKind: 'suits' | 'bids' | 'avoidance';
  readonly suitPulseEnabled?: boolean;     // SS-only emergent-trump emphasis
  readonly mctsRewardLabel?: string;
  readonly rulesText: string;

  // === ENGINE FUNCTIONS ===
  readonly computeHandScores: (
    players: readonly Player[],
    applyFloor: boolean,
    ctx?: { bids?: readonly number[] | null }
  ) => HandScoreResult;

  readonly initialHandState: (args: {
    deck: readonly Card[];
    hands: readonly (readonly Card[])[];
    dealerIdx: number;
    handSize: number;
  }) => {
    trump: { suit: Suit | null; ineligible: Suit | null; flippedCard?: Card };
    breakStatus: BreakStatus;
    bids?: (number | null)[];
  };

  readonly onCardPlayed: (args: {
    trump: TrumpState;
    breakStatus: BreakStatus;
    handNumber: number;
    plays: readonly Play[];
    leadSuit: Suit | 'wizard' | 'jester' | null;
    card: Card;
  }) => {
    trump: TrumpState;
    breakStatus: BreakStatus;
    trumpJustSet?: boolean;
  };

  // === OPTIONAL OVERRIDES ===
  readonly getLegalMoves?: (state: GameState, playerIdx: number) => readonly Card[];
  readonly firstLeader?: (args: {
    hands: readonly (readonly Card[])[];
    players?: readonly Player[];
    dealerIdx: number;
  }) => number;
  readonly passDirection?: (handNumber: number) => 'left' | 'right' | 'across' | 'none';
  readonly passChoose?: (
    strategyId: BotStrategyId,
    botIdx: number,
    gameState: GameState
  ) => readonly [Card, Card, Card];

  // === BOT DISPATCH ===
  readonly bots: Record<BotStrategyId, BotFn>;
}
```

### 7.4 GameState

```ts
interface GameState {
  gameMode: GameMode;       // load-bearing — bug B6 caught this missing
  phase: 'bidding' | 'passing' | 'playing' | 'gameover';
  handNumber: number;
  dealerIndex: number;
  currentPlayer: number;
  players: readonly [Player, Player, Player, Player];
  trick: { leadSuit: Suit | 'wizard' | 'jester' | null; plays: readonly Play[] };
  completedTricks: readonly CompletedTrick[];
  lastTrick: CompletedTrick | null;
  trump: TrumpState;
  breakStatus: BreakStatus;
  bids: readonly (number | null)[] | null;
  bidder: number | null;
  passDirection?: 'left' | 'right' | 'across' | 'none';
  passSelections?: readonly (readonly Card[] | null)[];
  showSummary: boolean;
  summaryData: HandSummaryData | null;
  message: string;
}

interface Player {
  name: string;
  hand: readonly Card[];
  wonCards: readonly Card[];
  gameScore: number;
}

interface Play {
  playerIdx: number;
  card: Card;
}

interface CompletedTrick {
  plays: readonly Play[];
  leadSuit: Suit | 'wizard' | 'jester';
  winnerIdx: number;
  winnerCard?: Card;
}

interface TrumpState {
  suit: Suit | null;
  ineligible: Suit | null;  // SS-only emergent-trump state
  flippedCard?: Card;
}

interface BreakStatus {
  heartsBroken?: boolean;        // Hearts
  firstBrokenAt?: 'sim' | number | null;   // SS
  secondBrokenAt?: 'sim' | number | null;  // SS
}
```

### 7.5 The structural cleanup the TS port should do

1. **Eliminate the `gameMode` dual-source ambiguity.** State-only. Bug class disappears.
2. **Enforce discriminated unions on Card.** Switches on `c.suit` become exhaustive at compile time. Bug class B4 disappears.
3. **Phase as discriminated union.** `state.phase` selects which other fields are populated (bidding has `bidder`, passing has `passSelections`, etc.). Eliminates a class of null checks.
4. **Bot dispatch with full type inference.** `bots[strategyId]` resolves to the correct `BotFn` at compile time.
5. **Registry as a frozen object.** `GAMES` is `Readonly<Record<GameMode, GameRules>>`. Adding a new game adds a key; missing one is a compile error in any switch over GameMode.

---

## 8. Test invariants

What must continue to pass through the TS port. Files preserved in `/tests/` of this drop.

### 8.1 The smoke suite (`smoke24.js` — actually 30 configs)

Runs every (gameMode × botStrategy) combination for 10 hands each. Verifies:
- The engine doesn't crash
- All hands produce a valid scores array (4 entries, all numbers)
- The game can complete a hand under any combination

5 games × 6 strategies = 30 configs. Run time: ~1 minute on a modern machine.

**Invariant:** every config produces 10 valid hands. Any failure is a crash bug.

### 8.2 Wizard edge cases (`test_wizard_edges.js`)

19 unit tests for Wizard-specific rules. Covers:
- Wizard beats trump ace (correctness)
- First Wizard among multiple wizards wins
- Jester-led tricks: lead "fixes" on next non-special card
- All-4-jester tricks: leader wins by default
- `getLegalMoves` always includes specials
- `getLegalMoves` returns full hand when lead is special
- `nextLeadSuit` doesn't change once lead is fixed
- `makeDeck('wizard')` returns 60 cards (52 + 4W + 4J)
- `makeDeck` for other modes returns 52

**Invariant:** all 19 pass after any change to Wizard rules.

### 8.3 Scoring math (`test_scoring.js`)

22 unit tests for hand scoring across all games. Covers:
- Wizard: bid hit → +20+10×bid (every value of bid)
- Wizard: miss → -10×|diff| (every magnitude)
- Wizard: bid 0 hit → 20
- Oh Hell: bid hit → bid×10+10
- Oh Hell: miss → 0
- Hearts: hearts + queen sums correctly
- Hearts: shoot the moon (one player takes all 26 → that player gets 0, others get 26)

**Invariant:** all 22 pass after any change to `computeHandScores*`.

### 8.4 Hook rule arithmetic (`test_hook_real.js`)

200 hands of Oh Hell with all-Tactician seats. Verifies sum of bids ≠ handSize (the hook rule). Also verifies `forbiddenHookBid` returns the correct forbidden value for Oh Hell and `null` for Wizard.

**Invariant:** 0 hook-rule violations in Oh Hell across 200 hands.

### 8.5 Cross-game sanity (`test_phase15.js`)

200 hands × 5 games. Verifies each game produces sensible aggregate stats (winner credit rate, average total scores). Catches gross regressions in any game.

### 8.6 Wizard empirical ladder (`test_wizard.js`)

Parameterizable: `node test_wizard.js <N> <test>` where `test ∈ { strategist_vs_3tactician, forecaster_vs_3tactician, tactician_vs_3random, saboteur_vs_3tactician }`. Validates the bot ladder.

**Invariant:** baseline numbers in §9 reproduce within ±3pp at N=1000.

### 8.7 Build script (`build.js`)

Wraps `trystero.jsx` in HTML with CDN scripts (React, Babel, Tailwind). Produces `trystero.html`. The TS port replaces this with a proper bundler, but the rendering equivalence should hold during the transition.

---

## 9. Empirical baselines

What the TS port should reproduce within sampling variance. All numbers from 1000-hand tournaments unless noted.

### 9.1 The ladder

| Game | Strategist | Forecaster | Tactician vs 3×Random | Saboteur vs 3×Tact |
|---|---|---|---|---|
| Sloppy Seconds | ~52% | ~17% | ~37% | <5% |
| Whist | ~29% | ~8% | ~37% | <5% |
| Oh Hell | ~44% | ~26% | ~32% | <5% |
| Hearts | ~27% (avg pts ~6.4) | ~24% | ~59% | ~15% |
| Wizard | ~46% (bid-hit 61%) | ~33% (bid-hit 47%) | ~36% (bid-hit 39%) | 0% (bid-hit 0%) |

The 25% line is the uniform-random expectation. Strategist clears it in all five games. Forecaster underperforms in SS/Whist (flat-MC with biased rollout policy), reaches the line in Hearts (post-v2.8), and exceeds it comfortably in Oh Hell and Wizard. Tactician/Specialist are broadly similar across games (memory adds 2-4pp). Saboteur is a reliable floor.

### 9.2 Performance characteristics

| Mode | Speed | Notes |
|---|---|---|
| Live play with bot speed "Normal" | 1 hand / ~30-60s | Includes animation delays |
| Run 10 (animated) | 1-2 minutes | Per-hand rendering |
| Run 1000 (batched) | ~30-50s for Strategist; ~5s for Tactician | Pure JS, no React state |

### 9.3 Specific empirical claims to validate post-port

1. **B6 fix preserved:** Wizard Strategist bid-hit is ~61%, not ~47%. The pre-B6 numbers measured Oh Hell bid logic running on Wizard; post-fix uses Wizard MC.
2. **MC pass-eval preserved:** Hearts Strategist is ~27%, not ~19%. The pass-eval is the difference.
3. **Hook rule enforced:** Oh Hell 200-hand runs show 0 hook-rule violations (sum of bids never equals handSize).
4. **All-negative Wizard wins credited:** ~0.18% of Wizard hands have a clear winner with all-negative scores. The `negativeScoresCanWin` flag handles this.

If any of these regresses after the port, that's a bug.

---

## 10. Evolving toward the 100-games platform

The current registry handles five games. The 100-games target requires the registry to handle dimensions it currently doesn't. This section catalogs both: the current strain points, and the games that test them.

### 10.1 Taxonomy of trick-taking games

Trick-taking games fall into families along several axes. The current Trystero registry handles some axes cleanly and others not at all.

**By scoring unit:**

- **Plain-trick** — score = number of tricks won (Whist, Oh Hell, Wizard, Spades, Hearts, Knockout Whist). Already handled.
- **Point-trick** — score = sum of point values on captured cards (Pinochle, Skat, Schafkopf, Sheepshead, Bezique, Klaberjass, Briscola, Tressette, Doppelkopf, German Whist for tens). **Not yet handled.** Requires per-card point values in the deck definition.
- **Bid-payoff** — score = function of bid hit/miss (Oh Hell, Wizard, 500). Already handled.
- **Composite** — score = meld + tricks + bid-payoff combined (Pinochle, 500, Bezique). **Not yet handled.** Requires multi-phase scoring with intermediate "meld score" persistence.

**By trick rule:**

- **Must-follow-suit** — most games. Already handled.
- **Must-follow-and-must-beat-if-possible** — Skat, Sheepshead, others. Requires augmented `getLegalMoves`. **Not handled.**
- **Optional-follow** — rare; some Tarock variants. **Not handled.**
- **Cannot-trump-when-can-follow** — Whist; specials always-legal. Currently handled implicitly.
- **Trump-from-bidder, others-can't-set** — Skat (declarer-chosen trump). **Partially handled** (registry supports fixed trump from deal, not from bid).

**By bidding mechanism:**

- **No bid** — Whist, Hearts. Handled.
- **Sequential single-value bid** — Oh Hell, Wizard. Handled.
- **Sequential bid with hook rule** — Oh Hell. Handled (registry flag).
- **Multi-round contract bid** — Bridge (1S, 2D, double, redouble). **Not handled.**
- **Modal bid** — Skat ("Diamonds", "Hearts", "Null", "Grand", with multipliers and overcalls). **Not handled.**
- **Partnership-coordinated bid** — Bridge, Spades. **Partially handled** (no partnership state).
- **Declarer-choose-trump** — 500, Spades, Bridge (trump from contract). **Partially handled.**

**By phase structure:**

- **Deal → Play → Score** — Whist. Handled.
- **Deal → Bid → Play → Score** — Oh Hell, Wizard. Handled.
- **Deal → Pass → Play → Score** — Hearts. Handled (passing is a real phase).
- **Deal → Bid → Exchange → Play → Score** — 500 (winner of bid swaps with the kitty). **Not handled.** Exchange isn't a registered phase.
- **Deal → Meld → Bid → Play → Score** — Pinochle, Bezique. **Not handled.** Meld isn't a registered phase.
- **Deal → Declare → Play → Score** — Tarock variants with announcements. **Not handled.**

**By player count and partnership:**

- **4 players, no partnership** — Hearts, Oh Hell, Wizard. Handled.
- **4 players, fixed 2v2 partnership** — Whist (traditional), Spades, Bridge, Euchre. **Not handled.** No partnership state.
- **4 players, 3v1 declarer** — Skat (3 active + 1 dealer who sits out), Schafkopf, Sheepshead. **Not handled.**
- **3 players** — Skat. **Not handled** (player count hardcoded to 4).
- **5+ players** — Spoil Five, some Pinochle variants. **Not handled.**
- **2 players** — Bezique, Klaberjass, Pinochle two-handed, Honeymoon Bridge. **Not handled.**

**By deck:**

- **Standard 52** — Whist, Hearts, Oh Hell, SS. Handled.
- **60-card with specials** — Wizard. Handled.
- **32-card (7-A)** — Euchre, Skat, Belote, Klaberjass. **Not handled.**
- **40-card (A, 2-7, J, Q, K)** — Briscola, Tressette. **Not handled.**
- **48-card double-deck** — Pinochle, 500. **Not handled.**
- **78-card with trumps suit** — Tarot/Tarock. **Not handled.**

### 10.2 Concrete next-game targets, by difficulty

**Easy adds** (fit current registry, ~half-day each):
- **Knockout Whist** — Whist variant; hand size shrinks 7→6→5→... over rounds. Need: variable handSize support.
- **Up-and-Down-the-River** — Oh Hell variant; same shrinking handSize then growing. Same as above.
- **Spite** — 3-player Hearts variant (loose, party-game level).
- **Pitch (4-point)** — bid-based plain-trick with cards-of-trump scoring. Like Oh Hell with a different payoff function.
- **German Whist** — 2-player Whist. Need: player count generalization.

**Medium adds** (require partnership or 32-card deck, ~1-2 days each):
- **Euchre** — 4p partnership, 32-card deck (9-A), 5-card hand. The Bowers (jacks of trump and same-color) are a special-cards problem similar to Wizard's wizards. Need: partnership state, alt deck, special-cards generalization.
- **500** — 4p, bidding selects trump, exchange phase with kitty, point-trick + bid-payoff scoring. Need: exchange phase, contract bidding.
- **Spades** — 4p partnership, exact bid + sandbag penalty (10-bag = -100 points). Need: partnership state, accumulated bag tracking across hands.
- **Klabbedeyash / Klaberjass** — 2p, 32-card, melds + point-trick. Need: meld phase.

**Hard adds** (substantial new phases or partnerships, 3-5 days each):
- **Pinochle (Auction Pinochle, 3p)** — 48-card double deck, meld + bid + trick combined. Need: meld phase, 3-player support, partnership variant (4p Pinochle).
- **Sheepshead** — 5p, point-trick, declarer-chooses-partner mid-hand (mistakenly-picked card identifies partner). Need: 5-player support, mid-hand partnership reveal.
- **Schafkopf** — 4p Bavarian, multiple modes (rufer, solo, wenz), complex bidding. Need: modal bidding, role-based partnerships.

**Expert adds** (essentially new engines; 1-3 weeks each):
- **Skat** — 3p (4th sits out), modal bidding (suit/null/grand with multipliers), declarer-vs-defenders, complex scoring with overbids and game-value calculation, schwarz/schneider modifiers. THE benchmark trick-taking AI problem.
- **Bridge** — 4p partnership, multi-round auction with doubles/redoubles, contract-determined declarer/dummy, complex scoring with vulnerability, game/slam bonuses. Massive bidding tree.
- **Tarock / Königrufen** — 78-card deck with a 4th "tarot" suit acting as permanent trumps, declarer-determined partnerships via "I call the King of X" announcements, complex announcement bidding (Trull, Pagát-Ultimo, Valat).

### 10.3 What needs to generalize

In order of urgency for the 100-games target:

**G-1: Player count generalization.** Currently hardcoded to 4. Add `playerCount` to registry; refactor seat indexing accordingly. Required for Skat (3), Bezique (2), Spoil Five (5), Pinochle 3p, etc.

**G-2: Partnership state.** Add `partnerships: number[][] | null` to registry/state. `null` for free-for-all; `[[0,2],[1,3]]` for standard 4p partnership. Scoring functions need partnership-aware summing. Bot dispatch needs partnership-aware play. Required for Spades, Bridge, Euchre, 500.

**G-3: Phase generalization.** Currently the engine knows about `bidding | passing | playing | gameover`. Add `meld`, `exchange`, `declare`, `announce` as registered phases. Each game's registry declares its phase sequence: `phases: ['deal', 'meld', 'bid', 'exchange', 'play', 'score']`. Engine walks the sequence and dispatches to per-phase handlers.

**G-4: Deck composition generalization.** Currently `makeDeck(gameMode)` switches on game. Replace with `makeDeck(deckConfig)` where `deckConfig = { suits, ranks, specials, copies }`. Standard deck = `{ suits: ['c','d','h','s'], ranks: [2..14], copies: 1 }`. Wizard = same plus `{ specials: [{ name: 'wizard', count: 4 }, { name: 'jester', count: 4 }] }`. Pinochle = `{ ranks: [9, 10, 11, 12, 13, 14], copies: 2 }`. Euchre = `{ ranks: [9..14], copies: 1 }`.

**G-5: Bidding mechanism generalization.** Replace the implicit "everyone bids one number in turn" with a `biddingProtocol` field that can encode:
- `'sequential'` (Oh Hell, Wizard)
- `'auction'` (Bridge, with passes and doubles)
- `'modal'` (Skat: choose game type + value + multipliers)
- `'partnership-coordinated'` (Bridge, Spades)
- `'declarer-determined'` (500)

**G-6: Trick-rule generalization.** Replace `getLegalMoves` with composable rule modules:
- `mustFollow` — current default
- `mustBeatIfPossible` — Skat
- `cannotTrumpWhenCanFollow` — Whist tradition
- `specialsAlwaysLegal` — Wizard
- `optionalFollow` — some Tarock variants

**G-7: Scoring composition.** Replace per-game `computeHandScores` with a composition of scoring modules:
- `trickCount` — Whist, Oh Hell base
- `cardPoints` — Pinochle, Skat (each card has point value)
- `bidPayoff` — Oh Hell, Wizard, Spades
- `meldScore` — Pinochle, Bezique
- `bonuses` — Spades (nil hit), Bridge (game/slam), Hearts (shoot the moon)
- `penalties` — Spades (sandbag), Bridge (penalty for going down doubled)

A game's scoring function would be `pipeline(trickCount, bidPayoff, sandbagPenalty)` rather than custom code.

**G-8: Multi-deck support.** Pinochle and 500 use double decks (each card has 2 copies). The card identity model needs to handle this: `id` becomes `${suit}-${rank}-${copyIdx}`. Affects determinization (a player can hold 2 of the same card).

### 10.4 The first three implementation targets after v3.0 / Stage 2 lands

Suggested ordering:

1. **Knockout Whist** — easy, validates `variableHandSize` generalization (G-1 partial).
2. **Spades** — medium, validates partnership state (G-2) and accumulated bag tracking. Highest user-recognition value of any addition.
3. **Euchre** — medium, validates alt-deck (G-4), bowers (special-cards generalization), partnership (G-2).

After these three, the platform has tested most of the dimensions and the path to the 100 is much clearer.

---

## 11. Stage roadmap

**Stage 1 — Single-file artifact (SHIPPED, v3.0).** Five games, six bots, full UI, MC pass-eval, MC bid-opt, IS-MCTS Strategist, registry abstraction, three rounds of bug-sweep hardening, empirical baselines published, regression test suite.

**Stage 2 — TypeScript repo (NEXT).** Real codebase, proper bundler, types, separate engine/UI modules. Persistence via localStorage (settings, in-progress games). Pass-and-play mode (hot-seat for 2-4 humans on the same device). The current 5 games preserved with identical behavior; tests ported as regression suite.

*Validation criterion:* the TS port reproduces the empirical baselines within ±3pp across all five games, and the regression test suite passes.

**Stage 3 — Online multiplayer.** Cloudflare Workers + Durable Objects (the user's stated platform). WebSocket-based, server-authoritative game state. Room codes, spectator mode, replay viewer. The bots can play on the server too (player drops out → bot fills in).

*Validation criterion:* two humans + two bots can play any of the five games to completion over the wire.

**Stage 4 — Partnership games + 6th-10th game.** Add the partnership data model. Ship Spades, Euchre. Validate the partnership generalization. Start the meld-phase generalization.

*Validation criterion:* Spades + Euchre work alongside the existing five games without engine-specific branches.

**Stage 5 — Modal bidding + composite scoring.** Add bidding-protocol abstraction. Ship Pinochle and/or 500. Validate composite scoring.

*Validation criterion:* a player who knows Pinochle can play a hand and the game scores correctly per the standard rules.

**Stage 6+ — Toward 100 games.** Each new game tests an architectural dimension or fits the existing seam. Most easy/medium adds in §10.2 require only configuration; expert adds (Skat, Bridge) are explicit features requiring new infrastructure.

There is no fixed timeline. The pace is set by what game we want to add next and how much it teaches us.

---

## 12. Onboarding (for the dev team)

### 12.1 Reading order

1. **§1 Vision** — five minutes. Get the framing.
2. **§2 Current state** — ten minutes. What v3.0 actually is.
3. **Open `trystero.html` in a browser. Play three hands of Hearts and three of Wizard.** Do not skip this. The artifact is the spec.
4. **§3 Architectural principles** — fifteen minutes. The load-bearing ideas.
5. **§4 Game rules registry** — ten minutes. The seam.
6. **§5 Bot architecture** — fifteen minutes. How the bots think.
7. **§6 Decisions log** — twenty minutes. Read every entry. This is the hard-won wisdom that won't be in the code.
8. **Skim §7 Type system, §8 Test invariants, §9 Empirical baselines.** Reference material; read deeply when you need them.
9. **§10 Evolving toward 100 games** — fifteen minutes. The vision becomes concrete.
10. **§11 Stage roadmap** — five minutes. What we're building, in what order.

Total: ~2 hours of reading. After this you should be able to make architectural decisions confidently.

### 12.2 First validation tasks

Before writing any TypeScript, validate the artifact end-to-end:

1. Open `trystero.html`. Confirm it loads, the splash modal appears, the five game tiles render.
2. Pick **Wizard**. Click Begin. Play a full hand. Verify:
   - Bid UI shows all bids 0..7 enabled (B6/Full-Rules fix)
   - When you play a Wizard card it's purple with a gold ★
   - When a Jester is led the next non-special card sets the lead suit
   - The trick winner banner is correct (try a 4-jester trick if you can — leader wins)
3. Pick **Hearts**. Play 3 hands. Verify:
   - Bots actually pass cards (not random)
   - The Strategist takes the queen of spades less often than the Tactician (this is the v2.8 MC pass-eval working)
4. Go to Settings → Bots tab. Set all seats to Strategist. Run 50. Verify:
   - The tournament summary modal appears at the end
   - Stats are populated for all four seats
   - Cumulative banner appears if you Run-Again
5. Run `node tests/smoke24.js` from the outputs directory. Should print `30/30 configs clean`.
6. Run `node tests/test_wizard_edges.js`. Should print `19/19 passed`.
7. Run `node tests/test_scoring.js`. Should print `22/22 passed`.

If all of the above pass, you have a clean baseline.

### 12.3 First port tasks (suggested order)

1. **Set up the TS project structure.** A monorepo with `engine/`, `ui/`, `tests/` is the natural division. The current artifact mashes them; that's a Stage 1 constraint, not a design preference.
2. **Port the type definitions** (§7). Start with `Card`, `Suit`, `Rank`, `GameMode`. Then `GameState`, `GameRules`. Get the discriminated unions right; they'll save you bug categories.
3. **Port the engine functions** in dependency order: `makeDeck`, `sortHand`, `getLegalMoves`, `nextLeadSuit`, `determineWinner`, `applyMove`, `dealNewHand`. Each gets unit tests as you go.
4. **Port the registry** with one game at a time, starting with Whist (simplest). Confirm `Whist Tactician vs 3×Random` produces ~37% win rate in 1000 hands. Then add Oh Hell, Hearts, Sloppy Seconds, Wizard in any order.
5. **Port the bots** in dependency order: Random, Saboteur, Tactician, Specialist, Forecaster, Strategist. Each gets its empirical baseline validated.
6. **Port the speech system** verbatim. `BOT_LINES` and `SPEECH_FREQ` are pure data; copy-paste is fine.
7. **Port the React UI.** This is where you have the most room for architectural choices. The current artifact is monolithic; the TS port should split components properly. Use shadcn/ui or your preferred component library; the existing styling is Tailwind so the conversion is light.
8. **Port the regression suite** (§8). Adapt the JS tests to TS + your test runner of choice (Vitest, Jest). All invariants should pass.

### 12.4 Validation gate

Before declaring Stage 2 done:

- All §8 regression tests pass in the TS port
- The empirical ladder (§9.1) reproduces within ±3pp at N=1000 for every game
- Pass-and-play mode works (set seat to "Human" on multiple seats, take turns)
- Settings persist across reloads
- The build artifact is competitive in size with v3.0 (currently ~333KB; aim for ~500KB max post-port — TS adds some overhead, but tree-shaking should compensate)

When all of these pass, Stage 2 is complete and Stage 3 (multiplayer) can begin.

### 12.5 Communication norms (suggested)

- **Decisions log** (§6) is append-only. When you make a substantial architectural decision, add an entry. Even decisions that don't change anything are worth recording — "we considered X, kept current approach because Y" prevents the next person from re-considering X cold.
- **Empirical claims need numbers.** "Strategist plays better in Wizard now" → "Strategist Wizard win-rate at N=1000 is 47.2%, was 44.8%, p < 0.05 by chi-squared". The 1000-hand baseline is cheap to run; use it.
- **Failed experiments are valuable.** When something doesn't work, write it up in §6.1 with the same care as a successful decision. The team-after-next will thank you.

---

## Appendix A — Game taxonomy reference

A catalog of trick-taking games organized for platform planning. Not exhaustive; representative.

### A.1 Plain-trick games (score = tricks won)

| Game | Era | Players | Deck | Bid | Partnership | Notes |
|---|---|---|---|---|---|---|
| Whist | 1742 | 4 | 52 | none | 2v2 trad. | Trump from dealer's last card |
| Bridge | 1880s | 4 | 52 | auction | 2v2 | Massive contract bidding |
| Spades | 1930s | 4 | 52 | exact + bag | 2v2 | Spades always trump; sandbag penalty |
| Hearts | 1850s | 4 | 52 | none | none | INVERSE: avoid points; shoot-the-moon |
| Oh Hell | 1930s | 4-7 | 52 | exact + hook | none | Trump from flip; hand shrinks |
| Wizard | 1984 | 3-6 | 60 | exact | none | Wizards + Jesters; like Oh Hell |
| Euchre | 1860s | 4 | 32 | declarer | 2v2 | Bowers (J of trump + same-color J) |
| 500 | 1900s | 4 | 43 | auction | 2v2 | Exchange with kitty |
| Knockout Whist | — | 2-7 | 52 | none | none | Hand shrinks, lose-when-empty |
| Spoil Five | 1700s | 5 | 52 | none | none | Irish; weird trump hierarchy |
| 25 (Twenty-five) | 1700s | 4-9 | 52 | none | varies | Irish; very weird |
| German Whist | — | 2 | 52 | none | none | 2-player Whist variant |
| Solo Whist | 1800s | 4 | 52 | declarer | varies | English; declarer + 1 alliance |

### A.2 Point-trick games (score = card-point values captured)

| Game | Era | Players | Deck | Notes |
|---|---|---|---|---|
| Pinochle (Auction) | 1860s | 3-4 | 48 (double) | Meld + tricks combined |
| Skat | 1810 | 3 | 32 | Modal bidding (suit/null/grand); declarer vs defenders |
| Schafkopf | 1810 | 4 | 32 | Bavarian; multiple game modes |
| Sheepshead | 1880s | 5 | 32 | American Schafkopf; partner-by-card |
| Klaberjass | 1800s | 2 | 32 | Belote ancestor; meld phase |
| Belote | 1920s | 2-4 | 32 | French national |
| Briscola | 1800s | 2-6 | 40 | Italian; very simple |
| Tressette | 1700s | 4 | 40 | Italian partnership |
| Bezique | 1800s | 2 | 64 (double) | Meld + tricks |
| Doppelkopf | 1900s | 4 | 48 (double) | German; very complex |
| Marjapussi | — | 4 | 36 | Finnish; melds |
| All Fours | 1670s | 2-4 | 52 | American; fragmented points |
| Pitch | 1880s | 4 | 52 | All-Fours descendant |

### A.3 Tarot / Tarock family

| Game | Region | Players | Deck | Notes |
|---|---|---|---|---|
| French Tarot | France | 4 | 78 | Tarot suit as permanent trumps |
| Königrufen | Austria | 4 | 54 | "Call the King" partnership |
| Italian Tarot variants | Italy | 2-4 | 78 | Many regional |
| Hungarian Tarokk | Hungary | 4 | 42 | Many announcements |
| Cego | Germany | 3-4 | 54 | Black Forest tradition |

### A.4 Two-player trick-taking

| Game | Notes |
|---|---|
| German Whist | Plain-trick |
| Bezique | Meld + trick |
| Klaberjass | Meld + trick |
| Honeymoon Bridge | Bridge for 2 |
| 66 / Schnapsen | Austrian point-trick |
| Briscola | Italian |
| Ecarté | French historical |

### A.5 Designer / modern

| Game | Designer | Era | Notes |
|---|---|---|---|
| Wizard | Ken Fisher | 1984 | Specials, exact bid |
| Sloppy Seconds | Peter Schell (Cheapass) | 1996 | Second-most-points; emergent trump |
| The Crew | Thomas Sing | 2019 | Cooperative trick-taking |
| Skull King | Brent Beck | 2013 | Wizard variant with pirates |
| Diamonds | Mark Rosewater | 2014 | Suit-bonus collection |
| Tichu | Urs Hostettler | 1991 | Partnership; combos |
| Hokm | — | — | Persian variant of Court Whist |
| Trex | — | — | Egyptian multi-game sequence |

---

## Appendix B — Glossary

**Bid** — A declaration of how many tricks (or what contract) the player expects to achieve. In Oh Hell/Wizard: an integer 0..handSize.

**Bidding phase** — The interval after deal and before play in which players declare bids. In our engine, `state.phase === 'bidding'`.

**Bot dispatch** — The mechanism by which a strategy ID resolves to a function for a given game. Currently `GAMES[gameMode].bots[strategyId]`.

**Break, broken** — In SS: when an off-suit card is played, the suit that was sloughed is "broken." Two distinct breaks set emergent trump. In Hearts: hearts can't be led until they've been "broken" by being played off-suit.

**CRN (Common Random Numbers)** — A variance-reduction technique where multiple candidate evaluations share the same random samples. Empirically helpful at pass-time, harmful at play-time. See §3.7, §6.1.

**Declarer** — In bidding games, the player who won the auction and plays toward the contract. Sometimes against partner; sometimes against all defenders.

**Determinization** — Sampling a plausible perfect-information world consistent with observed plays. Standard adaptation of MCTS/MC to imperfect-information games. See §3.8.

**Floor (score)** — Sloppy Seconds-specific: hand scores below a threshold are floored upward (configurable; default 5). Other games don't use this.

**Hook (rule)** — Oh Hell: the dealer's last bid cannot make the sum of all bids equal hand size. Forces at least one player to be over or under. Registry flag `hookRule`.

**IS-MCTS** — Information-Set Monte Carlo Tree Search. The standard MCTS algorithm adapted for imperfect-information games via determinization. Used by the Strategist.

**Lead suit** — The suit of the first card played in a trick. Other players must follow it if possible. In Wizard, a special-card lead doesn't fix the lead suit; the next non-special does.

**Meld** — In Pinochle/Bezique/etc., a combination of cards (e.g., marriage = K+Q of same suit) that scores additional points beyond trick-taking.

**MC (Monte Carlo)** — Sampling-based simulation. Forecaster uses flat MC (one rollout deep); Strategist uses MCTS (tree-based MC).

**Memory** — A bot's awareness of cards played, voids inferred, etc. `computeTableMemory(state)` returns the bot's view of public information.

**Moon (shoot the)** — Hearts: take ALL 26 points (every heart + Q♠) in a single hand. The taker's score becomes 0; every opponent's score becomes 26.

**Off-suit** — Playing a card whose suit is not the lead suit. Legal only when you have no cards of the lead suit (i.e., you're void).

**Plain-trick** — A trick-taking game where the score is the number of tricks won, not the point value of captured cards.

**Point-trick** — A trick-taking game where each card has a point value and the score is the sum of points on cards captured in won tricks.

**Pull** — The trick currently in progress; the in-flight set of plays.

**Registry (GAMES)** — The central abstraction; each game has an entry encoding its rules and bot dispatch.

**Saboteur** — A bot strategy that deliberately plays badly. Acts as the floor for the win-rate ladder.

**Slough** — Playing a low or unwanted card off-suit when you can't follow.

**Specials** — In Wizard, the four Wizards and four Jesters. Always legal to play; resolve via custom rules in `determineWinner`.

**Strategist** — Our IS-MCTS bot. The strongest strategy.

**Tactician** — Our rule-based memory-consulting bot. The default skilled play baseline.

**Target score** — The score at which the game ends. First to it wins (or, in Hearts, loses).

**Trump** — A suit (or special card) whose cards beat any card of any other suit. Set differently per game: Whist (dealer's last card), Oh Hell (flipped), Hearts (none), SS (emergent), Wizard (flipped, with Wizard-flip → dealer's longest).

**Void** — A player has no cards of a given suit. Inferred from off-suit plays; tracked in `computeTableMemory`.

---

## Appendix C — Changelog

Append entries here as the document evolves. Earlier entries are the substance of the conversational history that led to v3.0; later entries will be the TS-port-and-beyond record.

- **2026-05-12** — Initial PROJECT.md drop. Captures v3.0 state, three rounds of bug-sweep findings, type system proposals, 100-games taxonomy and architectural strain points. Test files preserved in `/tests/`.
- (next entries below as the team writes them)

---

*End of project document.*
