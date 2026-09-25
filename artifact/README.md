# Trystero

> **Historical — the Stage 1 artifact (artifact v3.0).** This directory
> preserves the single-file React prototype that validated the architecture.
> The platform now lives at the repository root (TypeScript engine, Vite/React
> UI, wire protocol, Cloudflare Worker); see the root `README.md`,
> `CHANGELOG.md` and `ROADMAP.md` for the current state. Nothing here is built
> or tested by the root toolchain.

> *"It's the only thing they leave us, the right to imagine."*
> — Pynchon, *The Crying of Lot 49*

A web-based platform for trick-taking card games. **v3.0** ships **five games** on a unified rules registry: **Sloppy Seconds** (Cheapass Games, Peter Schell, 1996 — second-most points wins), **Whist** (the classic), **Oh Hell** (exact-bid trick-taking, full hook rule enforced), **Hearts** (avoid points; first to 100 *loses*, with full card-passing rotation), and **Wizard** (Ken Fisher, 1984 — Oh Hell with always-win Wizards and always-lose Jesters).

The project takes its name from Pynchon's underground postal network in *The Crying of Lot 49*. Bots are named for Pynchon characters (Oedipa, Pierce, Mucho, Slothrop, Yashmeen, et al., randomized each session). The post horn — W.A.S.T.E.'s muted horn — is the logo.

---

## What's new in v3.0

- **Wizard** — the fifth game. Ken Fisher's 1984 trick-taker, played with a 60-card deck (52 + 4 Wizards + 4 Jesters). Wizards always win the trick they're played in; Jesters always lose. Bid exact tricks per Oh Hell; hit = +20 + 10×bid, miss = −10 per trick off (no zero floor — misses cost real points). No hook rule
- **Empirical ladder** (1000 hands, Wizard, vs 3×Tactician — corrected post-B6 fix):
  - **Strategist: ~46% wins**, hits bid 61% of the time (vs Tactician's 39%)
  - **Forecaster: ~33% wins**, hits bid 47%
  - Saboteur: 0% bid-hits, −54.7 avg score (perfect floor — extreme bids cost real points in Wizard)
- **Game-picker splash** — v3.0's welcome modal opens to a Trystero-branded game picker: five buttons (each with name, tagline, era), two-stage flow with per-game intro. The platform is no longer "extra Sloppy Seconds" — Trystero is the cardroom; the games are the cards on offer
- **Registry abstraction validated under pressure** — Wizard's special cards (always-legal Wizards/Jesters, jester-led tricks fixing on the next non-special, first-wizard-wins resolution) required a `nextLeadSuit` helper applied at 5 lead-setting sites and a wizard-aware `determineWinner`. No game-specific branches in the engine; all four existing games unaffected. The seam holds
- **Hardening pass** (post-initial-playtest fixes, rolled into v3.0):
  - `lastBotReasoning` now clears on game-mode change (Strategist panel was showing stale reasoning when switching games)
  - `computeTableMemory` skips wizard/jester cards (was polluting `remainingBySuit['wizard']` and incorrectly marking players as void of lead-suit when they played a special off-suit; corrupted bot inference in Wizard)
  - `forbiddenHookBid` now consults the registry's `hookRule` flag (Oh Hell: true, Wizard: false; human bid UI was incorrectly disabling a legal Wizard bid)
  - `wizardPlay` and `jesterPlay` speech events added — playing a wizard or jester triggers a moment-appropriate line bucket per strategy
  - Wizard edge-case test suite added (19 cases, all passing): wizard-beats-trump, first-wizard-among-multiple wins, jester-led-tricks fix on next non-special, all-jester-tricks fall back to leader, etc.

- **Second-round bug sweep** (pre-TS-port hardening; rolled into v3.0):
  - **B6 (critical):** `gameMode` was never persisted on game state. `forbiddenHookBid` defaulted to Oh Hell rules in Wizard's human bid UI; `pickBid` ran `ohHellBidMonteCarlo` for Wizard instead of `wizardBidMonteCarlo`. **All previously-reported Wizard empirical numbers were measured with the wrong bid optimizer.** Fixed by adding `gameMode` to `dealNewHand`'s output and threading it through the simulator's `pickBid` call. Corrected Strategist bid-hit went from 47% → 61% — a real and large jump
  - **B16:** winner credit was rejected for all-negative Wizard hands (the `maxScore > 0` filter ate ~0.18% of valid wins where everyone missed but one was least-bad). Added `negativeScoresCanWin: true` registry flag for Wizard
  - **B7:** simulator's leadSuit setter wasn't using `nextLeadSuit` helper (worked by accident; now consistent)
  - **B3/B4:** bid tension `handSize` was off-by-one mid-trick (computed from `players[0].hand.length + tricks` which under-counts the brief window seat 0 has played but others haven't); now sourced from registry
  - **B1:** compact `BidBadge` had no color-blind fallback; added ✓ / ⊕ / ○ glyphs to compact variant
  - **B19 (defensive):** `simulateHandWithPolicy`'s SS-emergent-trump logic was gated only on `s.trump.suit === null`, which would have fired for Hearts if Hearts used a `firstBrokenAt: null` field. Saved by `undefined !== null`; now explicitly gated on `s.gameMode === 'sloppySeconds'`
  - **B20:** Wizards in the Strategist reasoning panel now render in gold (consistent with the card itself), jesters in dim

## What's new in v2.8

- **Monte Carlo pass-evaluation for Hearts** — Forecaster and Strategist now evaluate candidate pass-sets by simulating the resulting hand against modeled opponents, rather than dumping by the rigid v1 heuristic. Adversarial pass-modeling: opponents are assumed to pass strategically too (using the v1 heuristic on their determinized hands), so the Strategist correctly anticipates A♠/K♠/A♥ arriving — the deduction puzzle that makes Hearts deep at high level
- **Empirical lift** (1000 hands, Hearts, vs 3×Tactician):
  - **Strategist: 19% → 27.1% wins** (avg points 7.1 → 6.35)
  - **Forecaster: 16% → 23.7% wins** (avg points 7.2 → 6.25)
- **Pass-phase strategy dispatch** — `passChoose(strategyId, botIdx, gameState)` now parallels `pickBid`. Random gets a uniform pick; Saboteur, Tactician, Specialist keep the rule-based v1; Forecaster and Strategist get the MC pass-eval
- **Bot personality layer** — each strategy has a per-event voice template. Speech fires on **play**, **pass**, **bid** (Oh Hell), **trickWon**, and **queenDrop** (Hearts) — the Q♠ landing in a player's lap gets its own line bucket because the moment deserves a sharper reaction. Voices map to epistemic character (Random talks chaos, Tactician talks rules, Forecaster talks samples, Strategist talks trees) rather than to the randomized Pynchon names. Säure Bummer's "Ach! Ach!" is weighted ×4 in Random's play pool by special request
- **Per-event chattiness** — play events are throttled (Tactician 30%, Random 65%); pass/bid/trickWon/queenDrop fire near-always since they're rare moments. Toggle in Settings → Visual → "bot speech"

## What's in v2.7

A multigame trick-taking platform with shared engine, six bot strategies, deliberation transparency, and a tournament harness:

- **Four games** on a single GAMES registry — Sloppy Seconds, Whist, Oh Hell, Hearts — switchable mid-session
- **Six bot strategies** — Random, Saboteur (adversarial floor), Tactician (rule-based, memory-aware), Specialist (utility-targeting in SS), Forecaster (Monte Carlo lookahead), Strategist (Information-Set MCTS with tree reuse)
- **Memory module** — pure inference layer all bots can consult: card counting, per-opponent void inference, trump-remaining tracking, per-suit point pool. Determinizer and bots both use it
- **Bot reasoning peek** — toggle in settings to surface the Strategist's top-5 candidate moves with visit counts and mean rewards. The first time the bot's deliberation is legible to the player
- **Solo play vs. bots** in any seat configuration; **observation mode** when no human seat
- **Tournament mode** — Run 10/50/200 (animated, React-driven) and Run 1000 (fast batched) for stats collection
- **Mode-aware UI** — per-game scoreboards (including Hearts running points-this-hand with shoot-the-moon watch), mode-specific HandSummary modal, mode-aware Welcome modal
- **Bidding phase** for Oh Hell with bid prompt above the hand bar, **Monte Carlo bid optimization** for Forecaster and Strategist, and **hook-rule enforcement** (dealer's forbidden bid is grayed out for humans and skipped by bots)
- **Card-passing phase** for Hearts — left/right/across rotation, every 4th hand holds. Click-to-select 3 cards from your hand; bots pass strategically: Tactician/Specialist use the v1 heuristic (dump A♠/K♠/A♥, shorten short suits), **Forecaster and Strategist now use MC pass-evaluation with adversarial pass-modeling** (v2.8)
- **Hearts lifecycle** — 2♣ leads first trick (after pass), hearts-broken tracking and bottom-strip indicator, lead restriction, queen of spades penalty, shoot-the-moon detection (taking all 26 points → opponents get 26 each, you get 0)
- **Tournament Summary** — game-aware. For SS/Whist/OhHell shows "win share" (strict unique winner per hand). For Hearts shows "best of hand" + "worst of hand" — both with shared credit on ties — because Hearts hands tie at the lowest score ~40% of the time and a strict-only metric is misleading
- **N/S/E/W seat labels**, aspect-ratio-symmetric panels (380×130 / 130×380), mode-appropriate trump display
- **Themes** — Trystero Night (navy + gold) and Trystero Light (parchment)
- **Settings** — per-seat strategy, target score (registry-driven presets), hand floor (SS only), bot speed, theme, reduced motion, scoreboard toggle, bot reasoning toggle

Implementation: single-file React artifact (~6000 lines), rendered as standalone HTML via Tailwind/React/Babel CDNs. Theme system uses CSS custom properties bound inline on the App root.

## Architecture — the rules registry

**v2.7 is the version where the GAMES registry actually became an abstraction**, not just a config bag. Each game's entry now contains overridable functions, not just flags:

- **`getLegalMoves(state, playerIdx)`** — layered on top of standard suit-following. Hearts overrides this to enforce the 2♣ first-trick rule and the lead-restriction (no leading hearts before broken). SS/Whist/OhHell rely on the default.
- **`firstLeader({hands, players, dealerIdx})`** — Hearts returns whoever holds the 2♣; others default to dealer+1.
- **`bots: { random, saboteur, heuristic, heuristic2, lookahead, ismcts }`** — per-game map of strategyId → bot function. The engine no longer knows which game is which; it asks the registry. `pickCard` is now 6 lines (down from 50).
- **`passChoose(botIdx, state)`** — for games with a card-passing phase. Hearts has it; the engine calls `gameRules.passChoose` without knowing it's Hearts.
- **`lowScoreWins: true`** flag drives game-aware winner determination in both the live engine and the simulator, plus MCTS reward inversion (`scale - score` so UCB1 normalization keeps working).
- **`hasBiddingPhase` / `hasPassingPhase`** drive lifecycle phase resolution.
- **`computeHandScores`, `initialHandState`, `onCardPlayed`** — already abstracted in earlier versions.
- **`targetScorePresets`, `mctsRewardLabel`, `rulesText`, `passDirectionForHand`** — UI metadata.

What this means in practice: **the engine's game-mode branches dropped from 23 to 9** between v2.6.1 and v2.7. The remaining 9 are all surface UI variants (game-specific JSX in modals and scoreboards) — those would just relocate code into the registry without simplifying it.

Adding a fifth game (Spades, say) is now: write the registry entry, write the bots, write the scoring function. The engine doesn't change.

## Game Modes

### Sloppy Seconds (default)
Standard 52-card deck, 13 tricks, no bidding. **Trump emerges from play** — the second different suit to be broken becomes trump immediately. Scoring is per-suit: tricks-won points (J=1, Q=2, K=3, A=4) credit only the second-highest. Optional hand floor (5 pts min). First to 300.

### Whist
Classic Whist. Dealer flips their last card — its suit is trump for the hand. Score equals tricks won. First to 30 cumulative tricks.

### Oh Hell
7 cards each, top of undealt deck flips for trump. Each player bids exact tricks before play; **dealer bids last and can't make the bids total to hand size** (the hook). Hit your bid: `bid × 10 + 10`. Miss by even one: 0. First to 100.

### Hearts
13 cards each, no trump. Before each hand (except every 4th), all players simultaneously pass 3 cards in a rotating direction: hand 1 left, hand 2 right, hand 3 across, hand 4 hold. After passing, whoever has the 2♣ must lead it on the first trick. Each heart taken = 1 point, queen of spades = 13. Hearts can't be led until "broken" (played off-suit on a non-hearts trick). Shoot the moon: take ALL 26 points and opponents each get 26 instead. **First to 100 LOSES — lowest score wins.**

## Bot Strategies

| ID | Name | Notes |
|----|------|-------|
| `random` | Random | Uniformly random legal card. Baseline. |
| `saboteur` | Saboteur | Adversarial floor: picks the card Tactician would rate worst (or in Hearts: deliberately *takes* points). |
| `heuristic` | Tactician | Rule-based, memory-aware. Tracks running rank, voids, trumps remaining. Game-tuned per registry entry. |
| `heuristic2` | Specialist | SS: utility-targeting two-suit commitment. Whist/Oh Hell: same as Tactician (same play logic). Hearts: same as Tactician (the SS commitment concept doesn't translate). |
| `lookahead` | Forecaster | Monte Carlo. Determinizes opponents, samples 16–32 futures per candidate card, simulates rest of hand using Tactician policy, picks card with highest expected score. Uses MC bid optimization in Oh Hell. |
| `ismcts` | Strategist | Information-Set Monte Carlo Tree Search. Builds a tree of futures, uses UCB1 to focus attention on promising branches, accumulates evidence across iterations. Tree reuse across turns within a hand. |

### Empirical ladder (1000 hands per scenario, in-app fast simulator)

| Game | Strategist vs 3×Tactician | Forecaster vs 3×Tactician | Tactician vs 3×Random |
|------|---------------------------|---------------------------|------------------------|
| Sloppy Seconds | **~52%** | ~17% | ~37% |
| Whist | **~29%** | ~8% | ~37% |
| Oh Hell | **~44%** (with MC bidding) | ~26% (with MC bidding) | ~32% |
| Hearts (with passing) | **~27%** (avg pts ~6.4, MC pass-eval v2.8) | **~24%** (MC pass-eval v2.8) | ~59% |
| Wizard | **~46%** (bid-hit 61%, MC bid optimizer) | **~33%** (bid-hit 47%) | ~36% |

The 25% line is uniform-random expectation in a 4-seat game. Strategist clears it in all five games — Wizard is the largest gap (45.1% vs the 25% line) because the MC bid optimizer pays compound dividends in a game where bid accuracy is the dominant variable. Forecaster underperforms in SS/Whist (flat 1-ply Monte Carlo with biased rollout policy), is competitive in Oh Hell post-bid-optimization, clears 25% in Hearts (v2.8 MC pass-eval), and reaches 36% in Wizard. The Tactician/Specialist ladder is broadly similar across games (memory-awareness adds 2-4pp). Saboteur reliably scores below random in Hearts (~15.5% wins) and below zero in Wizard (0% wins; extreme bids cost real points) — working as designed: it's the floor.

## Architecture Roadmap

**Stage 1 (shipped, v3.0):** Single-file React artifact. **Five games** on a true rules registry. Six bots, memory module, bid optimization with hook rule (Oh Hell) and without (Wizard), IS-MCTS Strategist with tree reuse, reasoning peek, Hearts with card-passing (MC pass-evaluation for Forecaster/Strategist as of v2.8), Wizard with 60-card deck and special-card handling (v3.0), game-picker splash, per-strategy bot speech across play/pass/bid/trickWon/queenDrop events, game-aware tournament stats, mode-aware UI throughout.

**Stage 2 (next):** Real repo, TypeScript engine, pass-and-play and hot-seat for local multiplayer. Persistence via localStorage. Handoff to Claude Code. The single-file artifact has validated every architectural decision; porting is translation work, and the registry abstraction makes the port straightforward.

**Stage 3:** Online multiplayer via Cloudflare Workers + Durable Objects. WebSocket-based, server-authoritative game state, room codes.

**Stage 4:** Partnership games. Spades requires data-model generalization (partnerships, accumulated bag tracking). With the v3.0 registry seam now proven through five games — including Wizard's special-card rule extensions — adding a new non-partnership game is mostly a config-and-test job.

## Known Limitations (v3.0)

- **Mobile responsiveness is desktop-first.** Side bot panels (130px) + central trick area + N panel total ~640px+ horizontal. Mobile fallback exists but layout below ~1024px isn't fully optimized.
- **Whist/Oh Hell Specialist = Tactician.** The Specialist's two-suit commitment is a Sloppy Seconds concept and doesn't translate sensibly to other games. Their registry entries explicitly route both to the same Tactician function.
- **Forecaster underperforms Strategist** by ~3pp in Hearts (post-v2.8) and 20-30pp in SS/Whist/Oh Hell. The Hearts gap closed because MC pass-evaluation benefits Forecaster's flat-1-ply structure more than it benefits Strategist's tree (Strategist already had partial pass-aware deliberation through rollouts; Forecaster did not).
- **Hearts MC pass-evaluation is single-level adversarial.** Opponents are modeled as passing via the v1 heuristic, not recursively via MC. This is intentional — full recursion would explode runtime and the marginal lift is unclear. Could be revisited if a strong human reports the bots feel "predictable" in pass selection.
- **Run 1000 requires observation mode.** The button is disabled when seat S is human, since the fast batched simulator can't drive a human turn.
- **No persistence.** Settings reset on reload. Browser storage isn't available in this artifact context — will resolve in Stage 2.

## Files

- `trystero.html` — standalone, double-clickable. Tailwind/React/Babel CDNs. Single file, no external deps once loaded.
- `trystero.jsx` — source. ~6000 lines. Game registry at top (each entry self-contained with rules, bots, and UI metadata), bot AI functions below, then simulator and dealer logic, then App component and visual components.
- `trystero-design-document.md` — design doc covering the engine schema, module catalog, phase plan.

## Tips for new players

- **Want to see the Strategist think?** Settings → Visual → "show Strategist reasoning" → On. Now after every Strategist play, the top-right shows its top-5 considered moves with visit counts and reward estimates. The legend updates per game (Hearts shows "expected pts avoided / 26"; other games show "mean reward").
- **Sloppy Seconds is the deepest game.** The second-place rule trains a third reflex past "win tricks" and "avoid tricks" — *take some, but not too many, with one specific opponent in mind*.
- **Hearts pass strategy matters.** First three hands of a Hearts game each pass 3 cards — left, right, across in rotation. Tactician bots default to dumping A♠/K♠/A♥; Forecaster and Strategist (as of v2.8) consider candidate pass-sets by simulation, which makes their passes harder to read. Notice what arrives in your hand: if you receive the queen, you've been targeted; if you receive low cards, your opponent is trying to dump *their* dangers on you.
- **In Hearts, watch both bars in the Tournament Summary.** "Best of hand" shows who most often had the lowest score; "worst of hand" shows who most often got saddled with the queen or piles of hearts. They tell different stories.
- **Tournament Summary is gated to "stable strategies."** If you change bot configurations mid-run, the cumulative stats only count hands where all four seats matched the current configuration. Useful for actually-fair head-to-head comparisons.
- **Observation mode** (set seat S to anything other than Human) lets all four bots play themselves so you can watch a strategy ladder directly.

---

*Trystero is a side project by Jeff Reid (a.k.a. Laszlo Jamf), built with Claude.*
