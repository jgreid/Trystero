import React, { useState, useEffect, useRef } from 'react';

// =====================================================
// TRYSTERO  ·  v3.0  ·  Five games on a true rules registry.
//                       Sloppy Seconds · Whist · Oh Hell · Hearts · Wizard
//                       Game-picker splash. Six bots. MC pass-eval.
//                       Per-strategy speech. Speech on play/pass/bid/trickWon/queenDrop.
// =====================================================

const SUITS = ['clubs', 'diamonds', 'hearts', 'spades'];
const SUIT_SYM = { hearts: '♥', diamonds: '♦', clubs: '♣', spades: '♠', wizard: '★', jester: '✦' };
const SUIT_NAME = { hearts: 'Hearts', diamonds: 'Diamonds', clubs: 'Clubs', spades: 'Spades', wizard: 'Wizard', jester: 'Jester' };
const IS_RED = { hearts: true, diamonds: true, clubs: false, spades: false, wizard: false, jester: false };

// Wizards always beat everything; Jesters always lose. Used to identify the
// special cards added in Wizard's 60-card deck (4 wizards + 4 jesters).
const IS_SPECIAL_CARD = (card) => card.suit === 'wizard' || card.suit === 'jester';

const POINTS = (rank) => (rank === 14 ? 1 : rank);
// Rank label. Optional `suit` argument lets the renderer abbreviate wizards
// and jesters (W / J) — they don't have meaningful ranks in their own right.
const RANK_LABEL = (rank, suit) => {
  if (suit === 'wizard') return 'W';
  if (suit === 'jester') return 'J';
  return ({ 14: 'A', 13: 'K', 12: 'Q', 11: 'J' }[rank] || String(rank));
};

// Pynchon's Lot 49 — Oedipa Maas, Pierce Inverarity, Mucho Maas
// Curated pool of Pynchon character names — single-word, fits in bot panel,
// dialed for memorable / fun / weird. Drawn from V., Lot 49, Gravity's Rainbow,
// Vineland, Mason & Dixon, Against the Day, Inherent Vice, Bleeding Edge.
const PYNCHON_NAMES = [
  'Slothrop', 'Pirate', 'Geli', 'Säure', 'Profane', 'Genghis', 'Yashmeen',
  'Fleetwood', 'Cyprian', 'Sportello', 'Bigfoot', 'Tchitcherine', 'Pökler',
  'Pudding', 'Bodine', 'Fallopian', 'Driblette', 'Cherrycoke', 'Maxine',
  'Mondaugen', 'Wolfmann', 'Harlingen', 'Sphere', 'Stencil', 'Sortilège',
  'Padzhitnoff', 'Werfner', 'Scarsdale', 'Frenesi', 'Prairie', 'Stray',
  'Merle', 'Counterfly', 'Noseworth', 'Blundell', 'Suckling', 'Marvy',
  'Mexico', 'Katje', 'Halfcourt', 'Vibe', 'Ölsch', 'Bummer', 'Etzel',
];

// Pick 4 distinct random names (one per seat; seat 0 only uses its name when bot)
function pickRandomBotNames() {
  const pool = [...PYNCHON_NAMES];
  const picked = [];
  for (let i = 0; i < 4; i++) {
    const idx = Math.floor(Math.random() * pool.length);
    picked.push(pool.splice(idx, 1)[0]);
  }
  return picked;
}

const BOT_NAMES = pickRandomBotNames();

const GAME_TARGET = 300;
const HAND_FLOOR = 5;
const BOT_SPEED_MS = { fast: 400, normal: 850, slow: 1500 };

// ----- DECK & PLAY -----
// Standard 52-card deck; for Wizard, adds 4 Wizards (rank 15) and 4 Jesters
// (rank 0). Their suits ('wizard' / 'jester') flag them throughout the engine.
function makeDeck(gameMode) {
  const d = [];
  for (const suit of SUITS) for (let r = 2; r <= 14; r++) d.push({ suit, rank: r, id: `${suit}-${r}` });
  if (gameMode === 'wizard') {
    for (let i = 1; i <= 4; i++) d.push({ suit: 'wizard', rank: 15, id: `wizard-${i}` });
    for (let i = 1; i <= 4; i++) d.push({ suit: 'jester', rank: 0,  id: `jester-${i}` });
  }
  return d;
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function sortHand(hand) {
  // Sort order: jesters first (lowest), then standard suits (clubs, diamonds,
  // hearts, spades), then wizards last (highest).
  const SUIT_ORDER = { jester: -1, clubs: 0, diamonds: 1, hearts: 2, spades: 3, wizard: 4 };
  return [...hand].sort((a, b) => {
    const sa = SUIT_ORDER[a.suit] ?? 99;
    const sb = SUIT_ORDER[b.suit] ?? 99;
    if (sa !== sb) return sa - sb;
    return a.rank - b.rank;
  });
}

// ----- TRICK RESOLUTION -----
// Sloppy Seconds rules:
//   1. The highest card of the LED suit takes the trick
//   2. UNLESS at least one TRUMP was played — then highest trump wins
//   3. Aces rank highest for taking tricks (rank=14)
//
// Cards that are neither lead nor trump cannot win the trick.
// The first card played always sets the lead suit.
//
// Returns the PLAYER INDEX of the winning play (NOT the plays-array index).
//
// Wizard rules (applied first, no effect in other games since no special cards):
//   • First Wizard played beats everything else in the trick.
//   • If a Jester was led, the effective lead suit is the suit of the first
//     non-special card played; if all four are jesters, the leader wins.

function determineWinner(plays, leadSuit, trumpSuit) {
  // Step 0 (Wizard only): the first Wizard played wins outright.
  const firstWizard = plays.find(p => p.card.suit === 'wizard');
  if (firstWizard) return firstWizard.playerIdx;

  // Effective lead suit: if a special (wizard/jester) was led, use the first
  // non-special card's suit instead. In non-Wizard games this never differs
  // from `leadSuit` since no specials exist.
  let effectiveLead = leadSuit;
  if (effectiveLead === 'wizard' || effectiveLead === 'jester') {
    const firstNonSpecial = plays.find(p => !IS_SPECIAL_CARD(p.card));
    effectiveLead = firstNonSpecial ? firstNonSpecial.card.suit : null;
  }

  // Step 1: if trump is set and any trumps were played, highest trump wins.
  if (trumpSuit) {
    const trumps = plays.filter(p => p.card.suit === trumpSuit);
    if (trumps.length > 0) {
      return trumps.reduce((best, t) => t.card.rank > best.card.rank ? t : best).playerIdx;
    }
  }

  // Step 2: highest card of effective lead suit wins.
  if (effectiveLead) {
    const ofLead = plays.filter(p => p.card.suit === effectiveLead);
    if (ofLead.length > 0) {
      return ofLead.reduce((best, t) => t.card.rank > best.card.rank ? t : best).playerIdx;
    }
  }

  // All jesters (Wizard edge case): leader wins by default.
  return plays[0].playerIdx;
}

function explainTrickWinner(plays, leadSuit, trumpSuit) {
  // Returns { reason, label } for display.
  // Wizard precedence: a Wizard played beats everything else.
  const firstWizard = plays.find(p => p.card.suit === 'wizard');
  if (firstWizard) {
    const wizardCount = plays.filter(p => p.card.suit === 'wizard').length;
    return { reason: 'wizard', label: wizardCount === 1 ? 'wizard' : 'first wizard' };
  }
  if (trumpSuit) {
    const trumps = plays.filter(p => p.card.suit === trumpSuit);
    if (trumps.length > 0) {
      return { reason: 'trump', label: trumps.length === 1 ? 'only trump' : 'highest trump' };
    }
  }
  // Resolve effective lead (wizard/jester leads aren't suit-fixing).
  let effectiveLead = leadSuit;
  if (effectiveLead === 'wizard' || effectiveLead === 'jester') {
    const firstNonSpecial = plays.find(p => !IS_SPECIAL_CARD(p.card));
    effectiveLead = firstNonSpecial ? firstNonSpecial.card.suit : null;
  }
  if (effectiveLead) {
    const ofLead = plays.filter(p => p.card.suit === effectiveLead);
    if (ofLead.length > 0) {
      const suitWord = SUIT_NAME[effectiveLead].toLowerCase().slice(0, -1);
      return { reason: 'lead', label: ofLead.length === 1 ? `only ${suitWord}` : `highest ${suitWord}` };
    }
  }
  // Edge: all four cards were jesters. Leader wins by default.
  return { reason: 'lead', label: 'all jesters — lead wins' };
}

function getLegalMoves(hand, leadSuit) {
  // Special-led (Wizard rules): wizards and jesters don't constrain following
  // suit. Either there's no real lead yet, or the lead hasn't "fixed" via a
  // non-special card — anything's legal.
  if (!leadSuit || leadSuit === 'wizard' || leadSuit === 'jester') return hand;
  const f = hand.filter(c => c.suit === leadSuit);
  // In Wizard, specials are ALWAYS legal — even when you have followers — so
  // append them. For non-Wizard games no specials exist, so this is a no-op.
  const specials = hand.filter(c => IS_SPECIAL_CARD(c));
  if (f.length > 0) return [...f, ...specials];
  return hand;
}

// Resolve the effective lead suit after a card is played.
//   • Normal games: leadSuit fixes on the first card (unchanged behavior).
//   • Wizard: leadSuit may stay 'wizard' or 'jester' until a non-special card
//     "fixes" it. Subsequent plays must follow the fixed suit.
function nextLeadSuit(currentLeadSuit, card) {
  if (currentLeadSuit && currentLeadSuit !== 'wizard' && currentLeadSuit !== 'jester') {
    return currentLeadSuit; // already fixed to a real suit; stable
  }
  // currentLeadSuit is null, 'wizard', or 'jester' — all replaceable.
  if (IS_SPECIAL_CARD(card)) return currentLeadSuit || card.suit; // still special
  return card.suit; // non-special card fixes the lead
}

// Unified game-aware legal-moves function. Replaces three near-identical
// implementations (one for the human player UI, one for the rule-based bots,
// one for the IS-MCTS state machine). Each game's registry entry can override
// the default `getLegalMoves(state, playerIdx)` to layer in restrictions like
// Hearts' lead-restriction and 2♣ first-trick rule.
//
// `state` must include: players[], trick { leadSuit, plays }, completedTricks,
// breakStatus, gameMode (if the caller hasn't already routed through GAMES).
function getLegalMovesFor(state, playerIdx, gameMode) {
  const gameRules = GAMES[gameMode] || GAMES.sloppySeconds;
  if (gameRules.getLegalMoves) {
    return gameRules.getLegalMoves(state, playerIdx);
  }
  // Default: standard suit-following only.
  return getLegalMoves(state.players[playerIdx].hand, state.trick.leadSuit);
}

// Determine who leads the first trick of a hand. SS/Whist/OhHell: dealer+1.
// Hearts: holder of the 2♣ (which after a pass might be anyone). Registry
// entries can override `firstLeader({hands, players, dealerIdx})` to encode
// game-specific rules. Caller supplies whichever form they have on hand.
function firstLeaderFor(gameMode, { hands, players, dealerIdx }) {
  const gameRules = GAMES[gameMode] || GAMES.sloppySeconds;
  if (gameRules.firstLeader) {
    return gameRules.firstLeader({ hands, players, dealerIdx });
  }
  return (dealerIdx + 1) % 4;
}


// =====================================================
// TABLE MEMORY — shared "what has been seen" inference layer
// =====================================================
//
// computeTableMemory(state) returns a structured snapshot of public information
// derivable from the hand history. This is the "general layer" all bots can
// consult to make informed decisions: card counting, void inference, trump
// tracking, per-suit point pool tracking.
//
// Pure function — no state synchronization. Callable lazily by any bot.
// Cheap (O(handSize × 4) per call) — bots can call it freely.
//
// Returned shape (extensible — fields added here are immediately available to
// all bots and to the Forecaster's determinizer):
//
//   {
//     remainingBySuit: { clubs, diamonds, hearts, spades }  // count of unplayed cards
//     remainingPointsBySuit: { ... }                         // sum of card.rank, unplayed
//     trumpRemaining: int                                    // 0 if no trump set yet
//     voids: [{clubs, diamonds, hearts, spades}, ...]        // [4] per-player void inference
//     tricksWon: [int, int, int, int]                        // tricks taken so far
//     leadCount: [int, int, int, int]                        // times each player has led
//   }
//
// Void inference rule: if player P played a card not of leadSuit when leadSuit
// was led, P is permanently void in leadSuit for the rest of the hand. This is
// the strongest inference standard trick-taking rules permit.
function computeTableMemory(state) {
  const completedTricks = state.completedTricks || [];
  const trickPlays = state.trick?.plays || [];
  const trickLead = state.trick?.leadSuit || null;
  const trumpSuit = state.trump?.suit || null;

  // Initialize per-suit counts (full deck)
  const remainingBySuit = { clubs: 13, diamonds: 13, hearts: 13, spades: 13 };
  const FULL_SUIT_POINTS = 2+3+4+5+6+7+8+9+10+11+12+13+14; // = 104
  const remainingPointsBySuit = {
    clubs: FULL_SUIT_POINTS, diamonds: FULL_SUIT_POINTS,
    hearts: FULL_SUIT_POINTS, spades: FULL_SUIT_POINTS,
  };
  const voids = [
    { clubs: false, diamonds: false, hearts: false, spades: false },
    { clubs: false, diamonds: false, hearts: false, spades: false },
    { clubs: false, diamonds: false, hearts: false, spades: false },
    { clubs: false, diamonds: false, hearts: false, spades: false },
  ];
  const tricksWon = [0, 0, 0, 0];
  const leadCount = [0, 0, 0, 0];

  // Walk completed tricks
  for (const t of completedTricks) {
    if (t.winnerIdx !== undefined) tricksWon[t.winnerIdx]++;
    if (t.plays && t.plays.length > 0) leadCount[t.plays[0].playerIdx]++;
    const lead = t.leadSuit;
    for (const play of (t.plays || [])) {
      // Skip special cards (Wizard mode): they don't belong to a standard suit
      // for counting purposes, and playing one off-suit is always legal — so
      // it tells us nothing about voids.
      if (IS_SPECIAL_CARD(play.card)) continue;
      remainingBySuit[play.card.suit]--;
      remainingPointsBySuit[play.card.suit] -= play.card.rank;
      // Void inference: failed to follow the lead suit.
      // In Wizard, the lead itself may be 'wizard' or 'jester' until it "fixes"
      // on the first non-special — but t.leadSuit on a completed trick is
      // already the original raw lead. We only infer voids from real-suit leads.
      if (lead && lead !== 'wizard' && lead !== 'jester' && play.card.suit !== lead) {
        voids[play.playerIdx][lead] = true;
      }
    }
  }

  // Walk in-progress trick
  for (const play of trickPlays) {
    if (IS_SPECIAL_CARD(play.card)) continue;
    remainingBySuit[play.card.suit]--;
    remainingPointsBySuit[play.card.suit] -= play.card.rank;
    if (trickLead && trickLead !== 'wizard' && trickLead !== 'jester'
        && play.card.suit !== trickLead) {
      voids[play.playerIdx][trickLead] = true;
    }
  }

  const trumpRemaining = trumpSuit ? remainingBySuit[trumpSuit] : 0;

  return {
    remainingBySuit,
    remainingPointsBySuit,
    trumpRemaining,
    trumpSuit,
    voids,
    tricksWon,
    leadCount,
  };
}

// ----- SCORING -----
function pointsInSuit(wonCards, suit) {
  return wonCards.filter(c => c.suit === suit).reduce((s, c) => s + POINTS(c.rank), 0);
}

function computeHandScoresSS(players, applyFloor = true) {
  const handScores = players.map(() => 0);
  const breakdown = players.map(() => ({}));
  for (const suit of SUITS) {
    const scores = players.map((p, i) => ({ idx: i, score: pointsInSuit(p.wonCards, suit) }));
    const unique = [...new Set(scores.map(s => s.score))].sort((a, b) => b - a);
    const second = unique[1];
    if (second !== undefined) {
      scores.forEach(s => {
        if (s.score === second) {
          handScores[s.idx] += s.score;
          breakdown[s.idx][suit] = s.score;
        }
      });
    }
  }
  const finalScores = applyFloor
    ? handScores.map(s => (s > 0 && s < HAND_FLOOR ? HAND_FLOOR : s))
    : [...handScores];
  const flooredFlags = applyFloor
    ? handScores.map(s => s > 0 && s < HAND_FLOOR)
    : handScores.map(() => false);
  return { handScores: finalScores, breakdown, raw: handScores, floored: flooredFlags };
}

// Whist scoring: tricks won this hand (4 cards = 1 trick).
// No suit-points concept; no floor; breakdown is empty per player.
function computeHandScoresWhist(players) {
  const handScores = players.map(p => Math.floor(p.wonCards.length / 4));
  return {
    handScores,
    breakdown: players.map(() => ({})),
    raw: [...handScores],
    floored: players.map(() => false),
  };
}

// Oh Hell: each player bid an exact-tricks count. Hit exactly = bid*10 + 10; miss = 0.
function computeHandScoresOhHell(players, _applyFloor, gameContext) {
  const bids = gameContext?.bids || [0, 0, 0, 0];
  const tricks = players.map(p => Math.floor(p.wonCards.length / 4));
  const handScores = players.map((_, i) =>
    tricks[i] === bids[i] ? bids[i] * 10 + 10 : 0
  );
  return {
    handScores,
    breakdown: players.map((_, i) => ({ bid: bids[i], tricks: tricks[i] })),
    raw: [...handScores],
    floored: players.map(() => false),
  };
}

// Hearts scoring:
//   Each heart in won cards = 1 point
//   Queen of spades (♠Q, rank 12) in won cards = 13 points
//   Shoot the moon: if one player took ALL 26 points, they get 0 and each
//   opponent gets 26.
// Lower score is better; first to 100 LOSES (caller flag lowScoreWins handles it).
function computeHandScoresHearts(players) {
  const raw = players.map(p => {
    let s = 0;
    for (const c of p.wonCards) {
      if (c.suit === 'hearts') s++;
      else if (c.suit === 'spades' && c.rank === 12) s += 13;
    }
    return s;
  });
  const breakdown = players.map((p, i) => {
    const heartsTaken = p.wonCards.filter(c => c.suit === 'hearts').length;
    const queenTaken = p.wonCards.some(c => c.suit === 'spades' && c.rank === 12);
    return { hearts: heartsTaken, queen: queenTaken, points: raw[i] };
  });
  // Shoot-the-moon detection: exactly one player has all 26 points
  const shooterIdx = raw.findIndex(s => s === 26);
  if (shooterIdx >= 0) {
    const handScores = raw.map((_, i) => i === shooterIdx ? 0 : 26);
    return {
      handScores,
      breakdown: breakdown.map((b, i) => ({ ...b, shotTheMoon: i === shooterIdx })),
      raw,
      floored: players.map(() => false),
      shotTheMoon: shooterIdx,
    };
  }
  return {
    handScores: raw,
    breakdown,
    raw,
    floored: players.map(() => false),
  };
}

// Wizard scoring:
//   Hit bid exactly: 20 + 10 × bid (so bid 0 hit = 20, bid 5 hit = 70).
//   Miss by N tricks: -10 × N (so bid 5 / got 3 = -20; bid 5 / got 7 = -20).
//   No hook rule — dealer may bid anything in [0, handSize].
function computeHandScoresWizard(players, _applyFloor, gameContext) {
  const bids = gameContext?.bids || [0, 0, 0, 0];
  const tricks = players.map(p => Math.floor(p.wonCards.length / 4));
  const handScores = players.map((_, i) => {
    const bid = bids[i];
    if (bid === null || bid === undefined) return 0;
    if (tricks[i] === bid) return 20 + 10 * bid;
    return -10 * Math.abs(tricks[i] - bid);
  });
  return {
    handScores,
    breakdown: players.map((_, i) => ({ bid: bids[i], tricks: tricks[i] })),
    raw: [...handScores],
    floored: players.map(() => false),
  };
}

// =====================================================
// GAMES REGISTRY — the platform's seam between rules and engine
// =====================================================
// Each game declares: how to set up a hand, how to mutate trump/break state per
// card play, how to score a completed hand, and what UI scaffolding to surface.
// dealNewHand / playCard / resolveTrick / hand-end logic all consult this.

const GAMES = {
  sloppySeconds: {
    id: 'sloppySeconds',
    name: 'Sloppy Seconds',
    short: 'SS',
    defaultTargetScore: 300,
    targetScorePresets: [100, 200, 300, 364],
    mctsRewardLabel: 'mean reward',
    handSize: 13,
    floorSupported: true,
    scoreboardKind: 'suit',       // ScoreBoard shows per-suit point captures
    suitPulseEnabled: true,
    hasEmergentTrump: true,
    hasBiddingPhase: false,
    rulesText: 'Score the second-most points in each suit. Trump emerges mid-hand from the second suit broken. First to 300 wins.',
    initialHandState: () => ({
      trump: { suit: null, ineligible: null },
      breakStatus: { firstBrokenAt: null, secondBrokenAt: null },
      bids: null,
    }),
    onCardPlayed: ({ trump, breakStatus, handNumber, plays, leadSuit, card }) => {
      // SS: trump emerges from the second off-suit play
      const newBreakStatus = { ...breakStatus };
      const newTrump = { ...trump };
      let trumpJustSet = false;
      if (plays.length > 1 && card.suit !== leadSuit) {
        const brokenSuit = card.suit;
        if (newBreakStatus.firstBrokenAt === null) {
          newBreakStatus.firstBrokenAt = `h${handNumber}t${plays.length}`;
          newTrump.ineligible = brokenSuit;
        } else if (newBreakStatus.secondBrokenAt === null && brokenSuit !== newTrump.ineligible) {
          newBreakStatus.secondBrokenAt = `h${handNumber}t${plays.length}`;
          newTrump.suit = brokenSuit;
          trumpJustSet = true;
        }
      }
      return { trump: newTrump, breakStatus: newBreakStatus, trumpJustSet };
    },
    computeHandScores: computeHandScoresSS,
    // Bot dispatch — registry-driven, replacing per-game branches in pickCard.
    // Each function has signature (botIdx, gameState, gameMode) => card.
    bots: {
      random:     (i, s)    => randomChoose(i, s),
      saboteur:   (i, s)    => saboteurChoose(i, s),
      heuristic:  (i, s)    => heuristicChoose(i, s),
      heuristic2: (i, s)    => specialistChoose(i, s),
      lookahead:  (i, s)    => lookaheadChoose(i, s),
      ismcts:     (i, s, m) => ismctsChoose(i, s, m),
    },
  },

  whist: {
    id: 'whist',
    name: 'Whist',
    short: 'Whist',
    defaultTargetScore: 30,
    targetScorePresets: [15, 30, 50],
    mctsRewardLabel: 'mean reward',
    handSize: 13,
    floorSupported: false,
    scoreboardKind: 'tricks',
    suitPulseEnabled: false,
    hasEmergentTrump: false,
    hasBiddingPhase: false,
    rulesText: 'Trump is the dealer\u2019s last card, flipped at deal. Each player wins as many tricks as possible. Score = tricks won.\nFirst to 30 cumulative tricks wins.',
    initialHandState: ({ dealerHandPreSort }) => {
      // Dealer flips their last-dealt card; its suit is trump. The card stays
      // in dealer's hand and is playable normally.
      const flipped = dealerHandPreSort[dealerHandPreSort.length - 1];
      return {
        trump: { suit: flipped.suit, ineligible: null, flippedCard: { ...flipped } },
        breakStatus: { firstBrokenAt: null, secondBrokenAt: null },
        bids: null,
      };
    },
    onCardPlayed: ({ trump, breakStatus }) => ({
      // Trump is fixed at deal — no state change per play
      trump, breakStatus, trumpJustSet: false,
    }),
    computeHandScores: computeHandScoresWhist,
    // Bot dispatch — Whist objective is "win as many tricks as possible",
    // which is structurally different from SS. SS-tuned bots route to the
    // Whist Tactician. Specialist concept (two-suit commitment) doesn't apply.
    bots: {
      random:     (i, s)    => randomChoose(i, s),
      saboteur:   (i, s)    => whistSaboteurChoose(i, s),
      heuristic:  (i, s)    => whistTacticianChoose(i, s),
      heuristic2: (i, s)    => whistTacticianChoose(i, s),
      lookahead:  (i, s)    => whistForecasterChoose(i, s),
      ismcts:     (i, s, m) => ismctsChoose(i, s, m),
    },
  },

  ohHell: {
    id: 'ohHell',
    name: 'Oh Hell',
    short: 'OH',
    defaultTargetScore: 100,
    targetScorePresets: [50, 100, 200],
    mctsRewardLabel: 'mean reward',
    handSize: 7,
    floorSupported: false,
    scoreboardKind: 'bids',
    suitPulseEnabled: false,
    hasEmergentTrump: false,
    hasBiddingPhase: true,
    hookRule: true, // dealer's last bid can't make total = hand size (the "screw the dealer" mechanic)
    rulesText: 'Each player gets 7 cards. The next card off the deck is flipped — its suit is trump. Each player bids the exact number of tricks they will win. After bidding, play the hand. Hit your bid exactly: bid \u00d7 10 + 10. Miss: 0.\nHook rule: the dealer bids last and may not bid such that total bids = hand size — someone must be over or under. First to 100 wins.',
    initialHandState: ({ deck, handSize }) => {
      // Top of undealt deck = trump indicator (NOT in any hand)
      const trumpCard = deck[handSize * 4];
      return {
        trump: { suit: trumpCard.suit, ineligible: null, flippedCard: { ...trumpCard } },
        breakStatus: { firstBrokenAt: null, secondBrokenAt: null },
        bids: [null, null, null, null], // all unset until bidding completes
      };
    },
    onCardPlayed: ({ trump, breakStatus }) => ({ trump, breakStatus, trumpJustSet: false }),
    computeHandScores: computeHandScoresOhHell,
    // Bot dispatch — card play uses the same memory-aware Whist bots; only
    // the bidding phase differs (Forecaster/Strategist use MC bid optimization,
    // bid logic lives in pickBid).
    bots: {
      random:     (i, s)    => randomChoose(i, s),
      saboteur:   (i, s)    => whistSaboteurChoose(i, s),
      heuristic:  (i, s)    => whistTacticianChoose(i, s),
      heuristic2: (i, s)    => whistTacticianChoose(i, s),
      lookahead:  (i, s)    => whistForecasterChoose(i, s),
      ismcts:     (i, s, m) => ismctsChoose(i, s, m),
    },
  },

  hearts: {
    id: 'hearts',
    name: 'Hearts',
    short: 'Hearts',
    defaultTargetScore: 100,
    targetScorePresets: [50, 100, 200],
    // Reasoning peek label: Hearts inverts reward semantics. The MCTS reward
    // function is `26 - points_taken`, so the "mean reward" is actually
    // "expected points avoided out of 26."
    mctsRewardLabel: 'expected pts avoided / 26',
    handSize: 13,
    floorSupported: false,
    scoreboardKind: 'hearts',
    suitPulseEnabled: false,
    hasEmergentTrump: false,
    hasBiddingPhase: false,
    hasPassingPhase: true,              // 3-card pass between hands in rotation
    passSize: 3,
    lowScoreWins: true,                 // first to targetScore LOSES; lowest at game-end wins
    hasLeadRestriction: true,           // can't lead hearts until broken
    hasFirstLeaderConstraint: true,     // 2 of clubs leads first trick
    // Pass direction: 0=left (idx+1), 1=right (idx-1), 2=across (idx+2), 3=no pass
    // Standard rotation: L, R, A, none, L, R, A, none, ...
    // handNumber is 1-indexed
    passDirectionForHand: (handNumber) => {
      const idx = (handNumber - 1) % 4;
      return ['left', 'right', 'across', 'none'][idx];
    },
    rulesText: 'Avoid points. Each heart = 1 point, queen of spades = 13. Hearts can\u2019t be led until broken (played off-suit on a non-hearts trick). Player with the 2\u2663 leads first trick. Shoot the moon: take ALL 26 points and your opponents each get 26 instead. First to 100 LOSES; lowest score wins.\nBefore each hand (except every 4th), pass 3 cards: hand 1 left, hand 2 right, hand 3 across, hand 4 hold, then repeat.',
    initialHandState: () => ({
      trump: { suit: null, ineligible: null }, // no trump in Hearts
      breakStatus: { heartsBroken: false },
      bids: null,
    }),
    onCardPlayed: ({ trump, breakStatus, plays, leadSuit, card }) => {
      // Track hearts-broken: any heart played that ISN'T leading hearts
      // (i.e., off-suit or led-hearts-after-already-broken doesn't change state).
      const newBreakStatus = { ...breakStatus };
      if (!newBreakStatus.heartsBroken && card.suit === 'hearts' && leadSuit !== 'hearts') {
        newBreakStatus.heartsBroken = true;
      }
      return { trump, breakStatus: newBreakStatus, trumpJustSet: false };
    },
    // Hearts-specific legal moves: layered on top of basic suit-following.
    //   • First trick of every hand: holder of 2♣ must lead with the 2♣
    //   • Leading a heart requires hearts to be "broken" (unless that's all you have)
    getLegalMoves: (state, playerIdx) => {
      const player = state.players[playerIdx];
      const baseLegal = getLegalMoves(player.hand, state.trick.leadSuit);
      if (state.trick.plays.length === 0) {
        // First-trick constraint: holder of 2♣ must lead it.
        const isFirstTrick = (state.completedTricks || []).length === 0;
        if (isFirstTrick) {
          const twoOfClubs = player.hand.find(c => c.suit === 'clubs' && c.rank === 2);
          if (twoOfClubs) return [twoOfClubs];
        }
        // Hearts not yet broken: can't lead hearts unless they're all you have.
        const heartsBroken = state.breakStatus?.heartsBroken;
        if (!heartsBroken) {
          const nonHearts = baseLegal.filter(c => c.suit !== 'hearts');
          if (nonHearts.length > 0) return nonHearts;
        }
      }
      return baseLegal;
    },
    // First leader: whoever holds the 2♣. `hands` is the array-of-hands form,
    // used pre-deal (from dealNewHand and simulateOneHandPure). `players` form
    // used post-pass-swap (from applyPassSwap). Caller passes whichever it has.
    firstLeader: ({ hands, players, dealerIdx }) => {
      const handsArr = hands || (players ? players.map(p => p.hand) : null);
      if (handsArr) {
        for (let i = 0; i < 4; i++) {
          if (handsArr[i].some(c => c.suit === 'clubs' && c.rank === 2)) return i;
        }
      }
      // Fallback: shouldn't happen since 2♣ is always dealt
      return (dealerIdx + 1) % 4;
    },
    computeHandScores: computeHandScoresHearts,
    // Bot dispatch — Hearts has the inverted objective (minimize points).
    // Random respects lead-restriction + 2♣ rule; Saboteur deliberately TAKES
    // points; Tactician/Specialist/Forecaster all use Hearts-tuned play logic.
    bots: {
      random:     (i, s)    => heartsRandomChoose(i, s),
      saboteur:   (i, s)    => heartsSaboteurChoose(i, s),
      heuristic:  (i, s)    => heartsTacticianChoose(i, s),
      heuristic2: (i, s)    => heartsTacticianChoose(i, s),
      lookahead:  (i, s)    => heartsForecasterChoose(i, s),
      ismcts:     (i, s, m) => ismctsChoose(i, s, m),
    },
    // Pass-phase bot logic — game-specific. SS/Whist/OhHell have no pass phase
    // and omit this key. Caller checks hasPassingPhase first.
    // Signature: (strategyId, botIdx, gameState) → 3 cards. Strategy-aware so
    // Forecaster/Strategist can use MC pass-evaluation while Tactician keeps
    // its rule-based character.
    passChoose: (strategyId, botIdx, gameState) => pickPass(strategyId, botIdx, gameState),
  },

  wizard: {
    id: 'wizard',
    name: 'Wizard',
    short: 'Wiz',
    defaultTargetScore: 200,
    targetScorePresets: [100, 200, 400],
    mctsRewardLabel: 'mean reward',
    handSize: 7,
    floorSupported: false,
    scoreboardKind: 'bids',
    suitPulseEnabled: false,
    hasEmergentTrump: false,
    hasBiddingPhase: true,
    hookRule: false, // Wizard traditionally has no hook rule (unlike Oh Hell)
    negativeScoresCanWin: true, // Wizard payoffs go negative on miss; least-bad-miss still wins
    negativeScoreShift: 70, // worst score is -70 (miss by 7); shift to 0 for UCB1
    rulesText: 'Each player gets 7 cards from the 60-card deck (52 + 4 Wizards + 4 Jesters). The next card off the deck is flipped — its suit is trump. If a Wizard is flipped, the dealer\u2019s longest suit becomes trump. If a Jester is flipped, no trump.\nEach player bids the exact number of tricks they\u2019ll win. Play. Hit: 20 + 10\u00d7bid. Miss: \u201310 per trick off.\nWizards always beat every other card (first wizard played wins). Jesters always lose (and if led, the next non-jester sets the lead). Wizards/Jesters are always legal to play.',
    initialHandState: ({ deck, hands, dealerIdx, handSize }) => {
      // Top of undealt deck = trump indicator. Special handling for wizards
      // and jesters per the Wizard rules.
      const trumpCard = deck[handSize * 4];
      let trumpSuit = null;
      if (trumpCard.suit === 'wizard') {
        // Dealer chooses trump. We auto-pick their longest non-special suit.
        const counts = {};
        for (const c of hands[dealerIdx]) {
          if (!IS_SPECIAL_CARD(c)) counts[c.suit] = (counts[c.suit] || 0) + 1;
        }
        const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
        trumpSuit = sorted[0]?.[0] || 'spades';
      } else if (trumpCard.suit === 'jester') {
        trumpSuit = null;
      } else {
        trumpSuit = trumpCard.suit;
      }
      return {
        trump: { suit: trumpSuit, ineligible: null, flippedCard: { ...trumpCard } },
        breakStatus: { firstBrokenAt: null, secondBrokenAt: null },
        bids: [null, null, null, null],
      };
    },
    onCardPlayed: ({ trump, breakStatus }) => ({ trump, breakStatus, trumpJustSet: false }),
    computeHandScores: computeHandScoresWizard,
    // Wizard legal moves: wizards and jesters are ALWAYS legal regardless of
    // lead. If lead is a special, you can play anything until the lead suit
    // resolves to a real suit. Otherwise: must follow suit if you can, but
    // specials are still legal.
    getLegalMoves: (state, playerIdx) => {
      const player = state.players[playerIdx];
      const hand = player.hand;
      const plays = state.trick.plays || [];
      // Effective lead = first non-special card's suit; null if all-specials so far.
      const firstNonSpecial = plays.find(p => !IS_SPECIAL_CARD(p.card));
      const effLead = firstNonSpecial ? firstNonSpecial.card.suit : null;
      if (!effLead) return hand; // nothing to follow
      const followers = hand.filter(c => c.suit === effLead);
      if (followers.length === 0) return hand; // void — anything legal
      // Have followers — must follow, but specials are always legal too.
      return [...followers, ...hand.filter(c => IS_SPECIAL_CARD(c))];
    },
    // Bot dispatch — Wizard reuses Whist's bots for play (trump-aware trick
    // logic adapts naturally via the registry's getLegalMoves and the special-
    // aware determineWinner). Bid logic differs and is in pickBid.
    bots: {
      random:     (i, s)    => randomChoose(i, s),
      saboteur:   (i, s)    => whistSaboteurChoose(i, s),
      heuristic:  (i, s)    => whistTacticianChoose(i, s),
      heuristic2: (i, s)    => whistTacticianChoose(i, s),
      lookahead:  (i, s)    => whistForecasterChoose(i, s),
      ismcts:     (i, s, m) => ismctsChoose(i, s, m),
    },
  },
};

// ----- BOT AI: SS Tactician + helpers -----
function getRunningSuitScore(player, suit) {
  return pointsInSuit(player.wonCards, suit);
}

function getRankInSuit(playerIdx, players, suit) {
  const myScore = getRunningSuitScore(players[playerIdx], suit);
  return players.filter((p, i) => i !== playerIdx && getRunningSuitScore(p, suit) > myScore).length;
}

function isWinningPlay(card, plays, leadSuit, trumpSuit) {
  // Use a sentinel playerIdx that can't collide with real ones
  const test = [...plays, { card, playerIdx: -1 }];
  return determineWinner(test, leadSuit, trumpSuit) === -1;
}

function heuristicChoose(botIdx, gameState) {
  const { players, trick, trump } = gameState;
  const player = players[botIdx];
  const legal = getLegalMoves(player.hand, trick.leadSuit);
  // Memory-aware: compute table memory once and thread to lead/follow.
  // Cheap (O(handSize) per turn).
  const memory = computeTableMemory(gameState);
  if (trick.plays.length === 0) return chooseLead(botIdx, gameState, legal, memory);
  return chooseFollow(botIdx, gameState, legal, memory);
}

function chooseLead(botIdx, gameState, hand, memory) {
  const { players, trump } = gameState;
  const opponents = [0, 1, 2, 3].filter(i => i !== botIdx);
  let best = hand[0], bestScore = -Infinity;
  for (const card of hand) {
    let s = 0;
    const myRank = getRankInSuit(botIdx, players, card.suit);
    const myPts = getRunningSuitScore(players[botIdx], card.suit);
    if (myRank === 0 && myPts > 0) s -= 50;        // don't lead from suit I'm winning
    if (myRank >= 2) s += 5;                       // mild prefer suits I'm trailing
    s -= card.rank * 0.8;                          // avoid wasting high cards on leads
    if (trump.suit === card.suit) s -= 15;         // protect trump
    const suitCount = hand.filter(c => c.suit === card.suit).length;
    s += suitCount * 0.5;                          // longer suits ok

    // Memory-aware adjustments:
    if (memory) {
      // (a) Suits where multiple opponents are void are "dead" — they sluff
      //     and the winner is determined by remaining holders. If I'm second-place
      //     in that suit, leading it is safer (fewer contestants). If I'm last,
      //     I'd be forced to lead high and risk going first. Use myRank to gate.
      const voidsInSuit = opponents.filter(o => memory.voids[o][card.suit]).length;
      if (myRank >= 2) s += voidsInSuit * 3;       // I want to gain rank; voids help me
      else if (myRank === 0) s -= voidsInSuit * 2; // already first, voids let me run away
      // (b) Trump scarcity: if no trumps remain anywhere outside my hand,
      //     leading high non-trump is safe (can't be trumped).
      const myTrumpCount = trump.suit ? hand.filter(c => c.suit === trump.suit).length : 0;
      const trumpsLeftElsewhere = Math.max(0, memory.trumpRemaining - myTrumpCount);
      if (trumpsLeftElsewhere === 0 && trump.suit && card.suit !== trump.suit) {
        // Reverse the "high card penalty" partially — high cards are fine when no trump threat
        s += card.rank * 0.4;
      }
      // (c) Suit point exhaustion: if a suit's remaining points are very low,
      //     leading it is less valuable for second-place positioning.
      if (memory.remainingPointsBySuit[card.suit] < 20) {
        s -= 2;  // mild discouragement
      }
    }

    if (s > bestScore) { bestScore = s; best = card; }
  }
  return best;
}

function chooseFollow(botIdx, gameState, legal, memory) {
  const { players, trick, trump } = gameState;
  const trickValue = trick.plays.reduce((sum, p) => sum + POINTS(p.card.rank), 0);
  const myRankInLead = getRankInSuit(botIdx, players, trick.leadSuit);
  const myPtsInLead = getRunningSuitScore(players[botIdx], trick.leadSuit);
  const canFollow = legal[0]?.suit === trick.leadSuit;
  const opponents = [0, 1, 2, 3].filter(i => i !== botIdx);

  let best = legal[0], bestScore = -Infinity;
  for (const card of legal) {
    let s = 0;
    const wouldWin = isWinningPlay(card, trick.plays, trick.leadSuit, trump.suit);

    if (canFollow) {
      if (myRankInLead === 0 && myPtsInLead > 0) {
        if (wouldWin) s -= 30;
        s -= card.rank * 1.5;
      } else if (myRankInLead >= 2) {
        if (wouldWin) s += 25 + trickValue * 0.5;
        else s -= card.rank * 0.5;
      } else {
        if (wouldWin && trickValue >= 8) s += 10;
        s -= Math.abs(card.rank - 7);
      }
    } else {
      if (trump.suit && card.suit === trump.suit) {
        if (myRankInLead >= 2 && trickValue >= 8) s += 30 + trickValue * 0.3;
        else s -= 25 - card.rank * 0.5;
      } else {
        const dRank = getRankInSuit(botIdx, players, card.suit);
        const dPts = getRunningSuitScore(players[botIdx], card.suit);
        if (dRank === 0 && dPts > 0) s += 15 + card.rank * 0.7;
        else s -= card.rank * 0.5;
      }
    }

    // Memory-aware adjustments:
    if (memory) {
      // (a) Sluffing in dead suits (multiple opponents void): a high card here
      //     is "safe to spend" — won't come back to bite me later, since no one
      //     will collect it via following.
      if (!canFollow && card.suit !== trump.suit) {
        const voidsInSuit = opponents.filter(o => memory.voids[o][card.suit]).length;
        if (voidsInSuit >= 2) s += card.rank * 0.3;  // safe to dump high in dead suits
      }
      // (b) Late-hand trump awareness when winning with trump: if I'm playing
      //     trump and trumpRemaining-mine == 0, my trump can't be over-trumped.
      if (wouldWin && trump.suit && card.suit === trump.suit) {
        const myTrumpCount = legal.filter(c => c.suit === trump.suit).length;
        const trumpsLeftElsewhere = Math.max(0, memory.trumpRemaining - myTrumpCount);
        if (trumpsLeftElsewhere === 0 && myRankInLead >= 2) {
          s += 8;  // certain trump win — slightly more attractive
        }
      }
    }

    if (s > bestScore) { bestScore = s; best = card; }
  }
  return best;
}

// =====================================================
// SPECIALIST (was H2) — biases play toward 2 target suits
// =====================================================
// Style: at each decision, identifies 2 "target" suits (where the bot has good
// length and rank balance) and prefers to score in those. In target suits, plays
// Tactician-style. In non-target suits, plays Tactician-style but biased toward
// dumping (slough high, avoid winning). The result is recognizable: Specialist
// commits, Tactician spreads. Both can win; styles differ.

function specialistTargets(player) {
  // Score each suit by length × balance. Length matters most; balance avoids
  // suits where we have only extreme cards (all aces or all 2s).
  const scores = {};
  for (const suit of SUITS) {
    const cards = player.hand.filter(c => c.suit === suit);
    if (cards.length === 0) { scores[suit] = -100; continue; }
    const avgRank = cards.reduce((s, c) => s + c.rank, 0) / cards.length;
    scores[suit] = cards.length * 2 - Math.abs(avgRank - 8) * 0.4;
  }
  return Object.entries(scores)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(e => e[0]);
}

function specialistChoose(botIdx, gameState) {
  const { players, trick, trump } = gameState;
  const player = players[botIdx];
  const legal = getLegalMoves(player.hand, trick.leadSuit);
  if (legal.length === 1) return legal[0];

  // Memory consultation
  const memory = computeTableMemory(gameState);
  const opponents = [0, 1, 2, 3].filter(i => i !== botIdx);

  // Re-evaluate target suits with memory: if the original target is now "dead"
  // (multiple voids + few points remaining), drop it for a viable alternative.
  // This keeps the Specialist's commitment-driven style but stops it from
  // committing to suits that have become uncontestable.
  let targets = specialistTargets(player);
  if (memory) {
    const viableTargets = targets.filter(suit => {
      const voidsInSuit = opponents.filter(o => memory.voids[o][suit]).length;
      const pointsLeft = memory.remainingPointsBySuit[suit];
      // Dead suit: 2+ opponents void AND fewer than 30 points remaining.
      // Specialist needs SOMEONE to compete with — if everyone's void, second-place
      // is meaningless (or unattainable).
      return !(voidsInSuit >= 2 && pointsLeft < 30);
    });
    // If ≥1 target is still viable, use only those. Otherwise keep originals
    // (no good alternatives — let existing logic drive).
    if (viableTargets.length > 0) targets = viableTargets;
  }

  let best = legal[0], bestScore = -Infinity;

  for (const card of legal) {
    let s = 0;
    const isTarget = targets.includes(card.suit);
    const myRank = getRankInSuit(botIdx, players, card.suit);
    const myPts = getRunningSuitScore(player, card.suit);
    const wouldWin = isWinningPlay(
      card,
      trick.plays.length > 0 ? trick.plays : [{ playerIdx: botIdx, card }],
      nextLeadSuit(trick.leadSuit, card),
      trump.suit
    );

    if (trick.plays.length === 0) {
      // LEADING — base on Tactician logic
      if (myRank === 0 && myPts > 0) s -= 50;
      if (myRank >= 2) s += 5;
      s -= card.rank * 0.8;
      if (trump.suit === card.suit) s -= 15;
      const suitCount = player.hand.filter(c => c.suit === card.suit).length;
      s += suitCount * 0.5;

      // Specialist bias: when leading, prefer non-target (slough) but only
      // mildly — don't burn good lead choices for the sake of suit identity.
      if (!isTarget) s += 4;

      // Memory: leading a non-target suit where opponents are void = clean dump.
      if (!isTarget && memory) {
        const voidsInSuit = opponents.filter(o => memory.voids[o][card.suit]).length;
        s += voidsInSuit * 2;
      }
    } else {
      // FOLLOWING — base on Tactician logic
      const trickValue = trick.plays.reduce((sum, p) => sum + POINTS(p.card.rank), 0);
      const myRankInLead = getRankInSuit(botIdx, players, trick.leadSuit);
      const myPtsInLead = getRunningSuitScore(player, trick.leadSuit);
      const canFollow = legal[0]?.suit === trick.leadSuit;

      if (canFollow) {
        if (myRankInLead === 0 && myPtsInLead > 0) {
          if (wouldWin) s -= 30;
          s -= card.rank * 1.5;
        } else if (myRankInLead >= 2) {
          if (wouldWin) s += 25 + trickValue * 0.5;
          else s -= card.rank * 0.5;
        } else {
          if (wouldWin && trickValue >= 8) s += 10;
          s -= Math.abs(card.rank - 7);
        }
      } else {
        if (trump.suit && card.suit === trump.suit) {
          if (myRankInLead >= 2 && trickValue >= 8) s += 30 + trickValue * 0.3;
          else s -= 25 - card.rank * 0.5;
        } else {
          const dRank = getRankInSuit(botIdx, players, card.suit);
          const dPts = getRunningSuitScore(player, card.suit);
          if (dRank === 0 && dPts > 0) s += 15 + card.rank * 0.7;
          else s -= card.rank * 0.5;
        }
      }

      // Specialist bias when following:
      //   - When sloughing (off-suit, not trump), prefer to dump non-target high cards
      //   - When playing target high cards as off-suit dumps, slight penalty (preserve targets)
      if (!canFollow && (!trump.suit || card.suit !== trump.suit)) {
        if (!isTarget) s += card.rank * 0.4;  // dump non-target high
        else s -= card.rank * 0.3;            // preserve target cards
      }
      // Avoid winning tricks in non-target suits when already rank 0 with points
      if (wouldWin && !isTarget && myRank === 0 && myPts > 0) s -= 15;

      // Memory: when sloughing into a "dead" suit (multiple voids), it's safer to
      // dump even higher-ranked non-target cards there — they won't bite back.
      if (!canFollow && card.suit !== trump.suit && !isTarget && memory) {
        const voidsInSuit = opponents.filter(o => memory.voids[o][card.suit]).length;
        if (voidsInSuit >= 2) s += card.rank * 0.3;
      }
    }

    if (s > bestScore) { bestScore = s; best = card; }
  }
  return best;
}


// =====================================================
// BOT STRATEGY DISPATCHER
// =====================================================

const BOT_STRATEGIES = {
  human:      { id: 'human',      name: 'Human',      short: 'Human', description: 'Click a card to play.' },
  random:     { id: 'random',     name: 'Random',     short: 'Rand',  description: 'Picks a random legal card. Baseline for comparison.' },
  saboteur:   { id: 'saboteur',   name: 'Saboteur',   short: 'Sabo',  description: 'Deliberately picks the worst legal move. A floor — anyone above it is doing something.' },
  heuristic:  { id: 'heuristic',  name: 'Tactician',  short: 'Tact',  description: 'Rule-based reactive play. Tracks rank in each suit and adjusts trick by trick.' },
  heuristic2: { id: 'heuristic2', name: 'Specialist', short: 'Spec',  description: 'Picks 2 target suits at hand start and commits to scoring there. Dumps the others.' },
  lookahead:  { id: 'lookahead',  name: 'Forecaster', short: 'Fcst',  description: 'Monte Carlo simulation. Samples futures and picks the move with the best expected score.' },
  ismcts:     { id: 'ismcts',     name: 'Strategist', short: 'Strat', description: 'Information-Set MCTS. Builds a tree of imagined futures and learns which branches keep paying off via UCB1 tree exploration.' },
};

// =====================================================
// BOT PERSONALITY — per-strategy voice lines
// =====================================================
// One-line reactions tied to play events. Doubles as accessible deliberation
// transparency: a player who never toggles the reasoning peek still sees that
// the Strategist is thinking in trees, the Forecaster in samples, etc.
//
// The voices map to the bots' epistemic character (Random is chaos; Tactician
// is rules; Forecaster is samples; Strategist is the tree) rather than to the
// Pynchon names (which are randomized per session). So "Slothrop" sounds like
// a Tactician when configured as one, and like a Saboteur when configured as
// one. The cast is the strategy.

const BOT_LINES = {
  random: {
    // Säure Bummer energy — drowsy, German exclamations, accidental insight.
    // "Ach! Ach!" weighted high per Jeff's specific request (v2.8).
    play: [
      'Ach! Ach!', 'Ach! Ach!', 'Ach! Ach!', 'Ach! Ach!', 'Ach.',
      'Mein Gott, a card.',
      'Eh, throw it.',
      'Schnabel!',
      'Hmm yes hmm no.',
      'Was that the lady? I forget.',
      'Cards are cards.',
      '…so… this one?',
      'Whatever.',
      'Ach, the colors.',
      'It is what it is.',
    ],
    pass: [
      'Ach! Three cards. Sure.',
      'Pick pick pick.',
      'These three. Probably.',
      'Hand them over.',
      'Ach, who cares.',
    ],
    bid: [
      'Ach! A number!',
      'I bid… eh, that one.',
      'Numbers numbers.',
      'Just say it.',
    ],
    trickWon: [
      'I won? Was I playing?',
      'Mine? Ach!',
      'Oh — well then.',
      'Did I want that?',
    ],
    queenDrop: [
      'Was that the lady?',
      'Ooh, the dark one.',
      'Ach! Pretty.',
    ],
    wizardPlay: [
      'Ach! A wizard!',
      'A star! For me!',
      'Why not, why not.',
      'Mein Gott, sparkles.',
    ],
    jesterPlay: [
      'The little man.',
      'Throw it. Bye.',
      'Ach! Worthless.',
      'A fool. Goodbye.',
    ],
  },
  saboteur: {
    // Cold gloating menace — Vibe / Werfner energy. Wants the wreckage.
    play: [
      'Down with it.',
      'More on me.',
      'Pile the points.',
      'Welcome the lady.',
      'Make it heavy.',
      'Worse the merrier.',
      'Stack the wreckage.',
      'Bring the damage.',
      'Onto the heap.',
      'The pile grows.',
    ],
    pass: [
      'Three offerings.',
      'Gifts for the others.',
      'Take these. Smile.',
      'Keep the dangerous ones.',
    ],
    bid: [
      'A maximally wrong number.',
      'The bid is a weapon.',
      'Off by a country mile.',
      'Watch this miss.',
    ],
    trickWon: [
      'Mine. Yes.',
      'Onto the pile.',
      'More.',
      'Good. More.',
    ],
    queenDrop: [
      'The lady arrives.',
      'Thirteen, for me.',
      'There she is.',
      'A fine prize.',
    ],
    wizardPlay: [
      'The star descends.',
      'A guaranteed trick.',
      'Inescapable.',
      'It wins regardless.',
    ],
    jesterPlay: [
      'A jester. For the heap.',
      'Disposed.',
      'Cleared from hand.',
    ],
  },
  heuristic: {
    // Tactician — methodical, by-the-book. Slightly pedantic.
    play: [
      'Following lead.',
      'Sloughing high.',
      'Off-suit dump.',
      'Standard play.',
      'Cheap winner.',
      'Forced.',
      'Sufficient.',
      'As the rules indicate.',
      'Reading the table.',
      'A clean follow.',
    ],
    pass: [
      'Dumping high spades.',
      'Shortening suit.',
      'Three liabilities.',
      'Heuristic pick.',
      'Standard pass.',
    ],
    bid: [
      'Counting trumps and aces.',
      'Conservative bid.',
      'By the rule of thumb.',
      'Hand value suggests this.',
    ],
    trickWon: [
      'Trick to me.',
      'Taking lead.',
      'Won, as expected.',
      'Resolution.',
    ],
    queenDrop: [
      'Queen of spades, accounted.',
      'Thirteen on the table.',
      'Lady down.',
    ],
    wizardPlay: [
      'Wizard played. Trick secured.',
      'Optimal high-card.',
      'Accounted: wizard plays.',
    ],
    jesterPlay: [
      'Jester. No trick.',
      'Sloughing the zero.',
      'A safe loss.',
    ],
  },
  heuristic2: {
    // Specialist — single-minded commitment (Pökler energy in SS specifically;
    // routes to Tactician's play in other games, so the voice is calibrated
    // to read fine either way).
    play: [
      'Committed.',
      'Targeting the two.',
      'Not contesting.',
      'Holding the floor.',
      'Dump the rest.',
      'One direction.',
      'Staying the course.',
      'Off-thesis card.',
    ],
    pass: [
      'Off-thesis. Gone.',
      'Pruning the unrelated.',
      'Three to clear.',
    ],
    bid: [
      'Bidding to the thesis.',
      'Per the commitment.',
    ],
    trickWon: [
      'On-thesis. Good.',
      'Per the plan.',
    ],
    queenDrop: [
      'The lady, observed.',
    ],
    wizardPlay: [
      'On-thesis wizard.',
    ],
    jesterPlay: [
      'Off-thesis. Cleared.',
    ],
  },
  lookahead: {
    // Forecaster — probabilistic, sober statistician.
    play: [
      '32 samples.',
      'EV positive.',
      'Future looks lean.',
      'Hedging.',
      'Best of 16 worlds.',
      'Probability favors.',
      'Within distribution.',
      'A mean of means.',
      'Variance noted.',
    ],
    pass: [
      'Sampled the candidates.',
      'Best of 10 worlds.',
      'EV-positive pass.',
      'Estimated points avoided.',
    ],
    bid: [
      '40 samples settled it.',
      'Maximum expected payoff.',
      'The distribution chose.',
      'Best of 41 candidate bids.',
    ],
    trickWon: [
      'As forecast.',
      'Within confidence.',
      'Posterior confirmed.',
    ],
    queenDrop: [
      'Queen drawn. Distribution updated.',
      'Tail event, noted.',
    ],
    wizardPlay: [
      'Wizard EV: locked.',
      'Probability collapses to 1.',
      'Trivial expectation.',
    ],
    jesterPlay: [
      'Zero-credit slough.',
      'Discarding the floor.',
    ],
  },
  ismcts: {
    // Strategist — deep tree, considered (Yashmeen energy). The most patient.
    play: [
      'Tree says hold.',
      '200 simulations.',
      'Considered four lines.',
      'Deep tree.',
      'UCB1 selected.',
      'Visit counts converged.',
      'Branch settled.',
      'The likeliest world.',
      'Weighed several futures.',
    ],
    pass: [
      'Weighed 84 candidates.',
      'Adversarial pass-model fit.',
      'Lowest expected points.',
      'Anticipated their dumps.',
    ],
    bid: [
      'MC across hook-legal bids.',
      'Optimal under the constraint.',
      'Sims agree on this number.',
    ],
    trickWon: [
      'Tree was right.',
      'Branch resolved.',
      'A predicted outcome.',
    ],
    queenDrop: [
      'The lady, modeled.',
      'Q♠ — within the tree.',
    ],
    wizardPlay: [
      'Wizard — guaranteed branch.',
      'A deterministic node.',
      'Tree collapses on this move.',
    ],
    jesterPlay: [
      'Jester — pruned branch.',
      'A controlled loss.',
      'Discarding the unscored.',
    ],
  },
};

// How chattily each strategy speaks per event type. Play events fire often
// so they're throttled; pass/bid/trickWon/queenDrop are rare moments that
// almost always merit voicing. Random talks more across the board
// (consistent with being Random); Tactician/Specialist are restrained
// because their voices are the most repetitive.
const SPEECH_FREQ = {
  random:     { play: 0.65, pass: 0.95, bid: 0.95, trickWon: 0.65, queenDrop: 0.95, wizardPlay: 0.95, jesterPlay: 0.95 },
  saboteur:   { play: 0.50, pass: 0.90, bid: 0.90, trickWon: 0.80, queenDrop: 1.00, wizardPlay: 0.95, jesterPlay: 0.95 },
  heuristic:  { play: 0.30, pass: 0.85, bid: 0.85, trickWon: 0.40, queenDrop: 0.85, wizardPlay: 0.90, jesterPlay: 0.90 },
  heuristic2: { play: 0.30, pass: 0.85, bid: 0.85, trickWon: 0.40, queenDrop: 0.85, wizardPlay: 0.90, jesterPlay: 0.90 },
  lookahead:  { play: 0.45, pass: 0.95, bid: 0.95, trickWon: 0.55, queenDrop: 0.95, wizardPlay: 0.95, jesterPlay: 0.95 },
  ismcts:     { play: 0.40, pass: 0.95, bid: 0.95, trickWon: 0.55, queenDrop: 0.95, wizardPlay: 0.95, jesterPlay: 0.95 },
};

// Return a speech line for the strategy + event, or null if the bot stays
// silent. `context` is reserved for future-context-aware lines (e.g., the
// bid value, the played card) — v1 ignores it but the signature is ready.
function pickBotSpeech(strategy, event = 'play', context = null) {
  const freqTable = SPEECH_FREQ[strategy];
  const freq = (freqTable && freqTable[event]) ?? 0.3;
  if (Math.random() > freq) return null;
  const lines = BOT_LINES[strategy]?.[event];
  if (!lines || lines.length === 0) return null;
  return lines[Math.floor(Math.random() * lines.length)];
}

// Single registry-driven dispatch. Each game's `bots` map is the source of
// truth for how a given strategyId plays in that game. Falls back to the
// Tactician (heuristic) if the strategyId isn't recognized — that's the safe
// default for any unrecognized non-human strategy.
function pickCard(strategyId, botIdx, gameState, gameMode = 'sloppySeconds') {
  const gameRules = GAMES[gameMode] || GAMES.sloppySeconds;
  const bots = gameRules.bots;
  const fn = bots[strategyId] || bots.heuristic;
  return fn(botIdx, gameState, gameMode);
}

// ----- Whist bots -----
// Whist objective: win as many tricks as possible.
// Tactician: memory-aware. Tracks remaining trumps and per-opponent voids;
//   when leading, prefers the suit fewest opponents are void in (most likely
//   to be followed cheaply); when following with a winning option, prefers
//   cheap trump-winners over high-card-winners when others can still trump.
//   Doubles as Forecaster's simulator policy and Strategist's rollout default.
// Saboteur: always play the lowest legal card (will rarely win a trick).
// Forecaster: Monte Carlo over many determinizations, scoring by tricks won.
function whistTacticianChoose(botIdx, gameState) {
  const { players, trick, trump } = gameState;
  const player = players[botIdx];
  const legal = getLegalMoves(player.hand, trick.leadSuit);
  if (legal.length === 1) return legal[0];

  // Memory consultation — what do we know about the table?
  const memory = computeTableMemory(gameState);
  const opponents = [0, 1, 2, 3].filter(i => i !== botIdx);
  // Count my own trumps to subtract from "remaining" estimate of opponent trumps.
  const myTrumpCount = trump.suit ? player.hand.filter(c => c.suit === trump.suit).length : 0;
  const trumpsLeftElsewhere = Math.max(0, memory.trumpRemaining - myTrumpCount);

  if (trick.plays.length === 0) {
    // LEADING.
    // Memory-aware logic:
    //  • If no trumps remain anywhere, leading high non-trump is safe (can't be trumped).
    //    Spend the highs now while they win cleanly.
    //  • If many opponents are void in a non-trump suit I could lead, that suit will
    //    be sloughed — i.e., a low card from me likely takes it (unless trumped).
    //    Leading high in such a suit risks a cheap-trump capture; lead LOW.
    //  • Otherwise, conservative: low non-trump.
    const nonTrump = legal.filter(c => c.suit !== trump.suit);
    if (nonTrump.length === 0) {
      // Forced to lead trump (no other choice). Lead lowest trump to draw.
      return [...legal].sort((a, b) => a.rank - b.rank)[0];
    }
    // Group by suit; pick the suit where opponents are LEAST void (suit is "live"),
    // so a lead in it is more likely to draw responses, not trumps.
    const suitVoidCounts = {};
    for (const suit of SUITS) {
      if (suit === trump.suit) continue;
      suitVoidCounts[suit] = opponents.filter(o => memory.voids[o][suit]).length;
    }
    if (trumpsLeftElsewhere === 0) {
      // No threat of being trumped. Lead my HIGH non-trump in a "live" suit
      // (the one fewest opponents are void in — most likely to be followed cheaply).
      const liveSuits = nonTrump
        .map(c => c.suit)
        .filter((s, i, arr) => arr.indexOf(s) === i)
        .sort((a, b) => suitVoidCounts[a] - suitVoidCounts[b]);
      const targetSuit = liveSuits[0];
      const candidates = nonTrump.filter(c => c.suit === targetSuit);
      return [...candidates].sort((a, b) => b.rank - a.rank)[0]; // lead highest
    }
    // Trumps still threaten. Default: low non-trump in least-voided suit.
    const liveSuits = nonTrump
      .map(c => c.suit)
      .filter((s, i, arr) => arr.indexOf(s) === i)
      .sort((a, b) => suitVoidCounts[a] - suitVoidCounts[b]);
    const targetSuit = liveSuits[0];
    const candidates = nonTrump.filter(c => c.suit === targetSuit);
    return [...candidates].sort((a, b) => a.rank - b.rank)[0];
  }
  // FOLLOWING.
  const winners = legal.filter(c =>
    isWinningPlay(c, trick.plays, trick.leadSuit, trump.suit)
  );
  if (winners.length > 0) {
    // Can win the trick. Memory-aware: if I'm winning with a non-trump and there are
    // still players to act AFTER me who could be void in this suit, expect them to
    // possibly trump. Don't commit my highest non-trump unnecessarily.
    const playersToAct = 3 - trick.plays.length; // including me, so subtract me later
    // 'me' has to act now (my move), the others-after-me count is plays remaining minus 1 after I play.
    const remainingActorsAfterMe = (4 - trick.plays.length - 1);
    if (remainingActorsAfterMe > 0 && trumpsLeftElsewhere > 0) {
      // Find the cheapest winner (smallest rank that still wins).
      // If multiple suits among winners, prefer trump if I have it (trump won't be over-trumped
      // unless someone has higher trump; pick lowest trump that wins).
      const trumpWinners = winners.filter(c => c.suit === trump.suit);
      if (trumpWinners.length > 0 && trumpsLeftElsewhere > 0) {
        return [...trumpWinners].sort((a, b) => a.rank - b.rank)[0];
      }
      return [...winners].sort((a, b) => a.rank - b.rank)[0];
    }
    return [...winners].sort((a, b) => a.rank - b.rank)[0]; // win cheaply
  }
  // Cannot win. SLOUGH.
  // Memory-aware: if no trumps remain anywhere, sloughing high in a "dead" suit
  // (one I'll never need again) is fine — but standard heuristic of "slough lowest"
  // is still correct in most cases. Just preserve trumps if I have them.
  const nonTrumpLegal = legal.filter(c => c.suit !== trump.suit);
  const sloughPool = nonTrumpLegal.length > 0 ? nonTrumpLegal : legal;
  return [...sloughPool].sort((a, b) => a.rank - b.rank)[0];
}

function whistSaboteurChoose(botIdx, gameState) {
  const legal = getLegalMoves(gameState.players[botIdx].hand, gameState.trick.leadSuit);
  return [...legal].sort((a, b) => a.rank - b.rank)[0]; // always lowest
}

// ----- Whist Forecaster: Monte Carlo with whistTactician as the simulator policy -----
// Same shape as Sloppy Seconds Forecaster, but the "score to maximize" is tricks won.
function whistForecasterChoose(botIdx, gameState) {
  const legal = getLegalMoves(gameState.players[botIdx].hand, gameState.trick.leadSuit);
  if (legal.length === 1) return legal[0];

  // Independent-sample Monte Carlo. Score is tricks won — works correctly for
  // Whist; for Oh Hell, this is a proxy (since real scoring rewards exact bid
  // hits). A bid-aware score function was tried (return bid*10+10 if hit else 0)
  // but empirically regressed — when bid becomes unreachable mid-hand, the
  // step-function scoring gives 0 for all candidates, breaking the gradient.
  // A gradient miss-penalty version (negative |took-bid|) is the next thing
  // to try when picking this back up.
  const cardsLeft = gameState.players[botIdx].hand.length;
  const NUM_SAMPLES = cardsLeft >= 10 ? 16 : cardsLeft >= 5 ? 24 : 32;

  const candidates = [];
  for (const card of legal) {
    const samples = [];
    for (let i = 0; i < NUM_SAMPLES; i++) {
      try {
        const det = determinize(gameState, botIdx);
        const finalState = simulateHandWithPolicy(det, botIdx, card, whistTacticianChoose);
        const tricks = Math.floor(finalState.players[botIdx].wonCards.length / 4);
        samples.push(tricks);
      } catch (e) { /* skip failed determinizations */ }
    }
    let score = -Infinity;
    let variance = 0;
    if (samples.length > 0) {
      samples.sort((a, b) => a - b);
      const trim = Math.max(0, Math.floor(samples.length * 0.10));
      const trimmed = samples.slice(trim, samples.length - trim);
      const mean = trimmed.reduce((a, b) => a + b, 0) / trimmed.length;
      score = mean;
      variance = trimmed.reduce((a, b) => a + (b - mean) ** 2, 0) / trimmed.length;
    }
    candidates.push({ card, score, variance });
  }
  candidates.sort((a, b) => {
    if (Math.abs(b.score - a.score) < 0.5) return a.variance - b.variance;
    return b.score - a.score;
  });
  return candidates[0].card;
}

// ----- Hearts bots -----
// Hearts has the OPPOSITE objective from every other game in the registry:
// you want to MINIMIZE points (each heart = 1, queen of spades = 13).
// Existing trick-taking heuristics from Whist/Oh Hell are wrong-signed for
// Hearts — winning tricks is generally bad. Hence dedicated bots here.
//
// Lead restriction: can't lead hearts before they're "broken" (played as
// off-suit on a non-hearts trick), unless hearts is all you have. We honor
// this in the lead-eligibility filter at the top.

// Hearts lead-restriction now lives in GAMES.hearts.getLegalMoves; this thin
// wrapper exists because the Hearts bots compute legality on a (player, state)
// pair rather than a (state, playerIdx) pair. Since they're all called with
// state.players[botIdx] as the player, we find the index and dispatch.
function getHeartsLegalMoves(player, gameState) {
  // Find this player's index in the state. (Bots always pass their own player
  // from gameState.players, so this is just a stable identity lookup.)
  const playerIdx = gameState.players.indexOf(player);
  return GAMES.hearts.getLegalMoves({ ...gameState, gameMode: 'hearts' }, playerIdx);
}

// Card "danger" in Hearts = points it carries. Used to penalize taking it.
function heartsPointsOf(card) {
  if (card.suit === 'hearts') return 1;
  if (card.suit === 'spades' && card.rank === 12) return 13;
  return 0;
}

function heartsTacticianChoose(botIdx, gameState) {
  const player = gameState.players[botIdx];
  const legal = getHeartsLegalMoves(player, gameState);
  if (legal.length === 1) return legal[0];

  const trick = gameState.trick;

  if (trick.plays.length === 0) {
    // LEADING. Goal: don't lead the queen of spades (we'd take it back),
    // don't lead a high card that's likely to be returned-with-points.
    // Prefer low non-hearts. Within suit, prefer the lowest card.
    // If we MUST lead hearts (heartsBroken or only hearts left), lead lowest heart.
    const nonHearts = legal.filter(c => c.suit !== 'hearts');
    const pool = nonHearts.length > 0 ? nonHearts : legal;
    // Avoid leading the queen of spades — that drops it on a high spade probably,
    // which would mean we DON'T win it but it might come back later. Actually leading
    // Q♠ is risky because if no one beats it, we take 13 points. Drop it last.
    const safePool = pool.filter(c => !(c.suit === 'spades' && c.rank === 12));
    const finalPool = safePool.length > 0 ? safePool : pool;
    return [...finalPool].sort((a, b) => a.rank - b.rank)[0];
  }

  // FOLLOWING. Compute current trick danger (points already in pile)
  // and identify which legal moves would WIN the trick.
  const trickDanger = trick.plays.reduce((s, p) => s + heartsPointsOf(p.card), 0);
  const winners = legal.filter(c =>
    isWinningPlay(c, trick.plays, trick.leadSuit, /*trumpSuit*/ null)
  );
  const losers = legal.filter(c =>
    !isWinningPlay(c, trick.plays, trick.leadSuit, /*trumpSuit*/ null)
  );

  // Q♠ unloading opportunity: if a spade trick is live and led, and we have Q♠
  // and we wouldn't win the trick (because higher spade played), dump it now.
  const queenOfSpades = legal.find(c => c.suit === 'spades' && c.rank === 12);
  if (queenOfSpades && trick.leadSuit === 'spades') {
    // Would Q♠ win? Only if no higher spade has been played AND we couldn't
    // play a lower spade legally. Check by isWinningPlay.
    const queenWouldWin = isWinningPlay(queenOfSpades, trick.plays, trick.leadSuit, null);
    if (!queenWouldWin) return queenOfSpades; // dump the queen
  }
  // Off-suit Q♠ dump: if we can't follow suit, queen is being sloughed — perfect.
  // (Off-suit play always loses since trump=null in Hearts.)
  if (queenOfSpades && trick.leadSuit !== 'spades' && losers.includes(queenOfSpades)) {
    return queenOfSpades;
  }

  // General logic: if there are points in the trick or it carries the Q♠ risk,
  // STRONGLY prefer to lose it. Play highest losing card.
  // If trick is "clean" (no points yet) and last to play, taking it is fine
  // (winning a clean trick is free; we get to lead next which is strategic).
  const isLast = trick.plays.length === 3;
  if (trickDanger > 0) {
    if (losers.length > 0) {
      // Dump highest non-hearts/non-Q♠ card to lose it
      const sortedLosers = [...losers].sort((a, b) => {
        // Prefer dumping high RANK first; among same rank, prefer non-points
        const pa = heartsPointsOf(a);
        const pb = heartsPointsOf(b);
        if (pa !== pb) return pa - pb; // dump non-points before points
        return b.rank - a.rank;        // higher rank dumped first
      });
      return sortedLosers[0];
    }
    // Forced to win a trick with points. Take the cheapest winner.
    return [...winners].sort((a, b) => a.rank - b.rank)[0];
  }
  // Trick has no points. Position-aware:
  // If I'm last and can win cleanly → win cheap (control next lead)
  // Otherwise dump high; reserve low cards for later when stakes rise.
  if (isLast && winners.length > 0) {
    return [...winners].sort((a, b) => a.rank - b.rank)[0];
  }
  // Not last: don't burn a high card on a winnable but pointless trick.
  // Play the highest LOSING card (sloughs a high card safely).
  if (losers.length > 0) {
    return [...losers].sort((a, b) => b.rank - a.rank)[0];
  }
  // All legal moves win — take cheapest.
  return [...winners].sort((a, b) => a.rank - b.rank)[0];
}

// Hearts saboteur: deliberately TAKES points. The inverse of Tactician.
function heartsSaboteurChoose(botIdx, gameState) {
  const player = gameState.players[botIdx];
  const legal = getHeartsLegalMoves(player, gameState);
  if (legal.length === 1) return legal[0];
  const trick = gameState.trick;
  if (trick.plays.length === 0) {
    // Lead high to start fights, prefer hearts if legal
    const hearts = legal.filter(c => c.suit === 'hearts');
    const pool = hearts.length > 0 ? hearts : legal;
    return [...pool].sort((a, b) => b.rank - a.rank)[0];
  }
  const winners = legal.filter(c => isWinningPlay(c, trick.plays, trick.leadSuit, null));
  if (winners.length > 0) {
    // Take it with the highest winner (greedy point-collection)
    return [...winners].sort((a, b) => b.rank - a.rank)[0];
  }
  return [...legal].sort((a, b) => b.rank - a.rank)[0];
}

// Hearts Forecaster — same MC structure as Whist/Oh Hell, but with Hearts
// scoring (negative because lower = better, normalized so reward stays positive).
function heartsForecasterChoose(botIdx, gameState) {
  const legal = getHeartsLegalMoves(gameState.players[botIdx], gameState);
  if (legal.length === 1) return legal[0];

  const cardsLeft = gameState.players[botIdx].hand.length;
  const NUM_SAMPLES = cardsLeft >= 10 ? 16 : cardsLeft >= 5 ? 24 : 32;

  const candidates = [];
  for (const card of legal) {
    const samples = [];
    for (let i = 0; i < NUM_SAMPLES; i++) {
      try {
        const det = determinize(gameState, botIdx);
        det.gameMode = 'hearts'; // ensure policy lead-restriction works
        const finalState = simulateHandWithPolicy(det, botIdx, card, heartsTacticianChoose);
        // Score: 26 - points_taken (so HIGHER reward = fewer points)
        let pts = 0;
        for (const c of finalState.players[botIdx].wonCards) {
          pts += heartsPointsOf(c);
        }
        samples.push(26 - pts);
      } catch (e) { /* skip */ }
    }
    let score = -Infinity;
    let variance = 0;
    if (samples.length > 0) {
      samples.sort((a, b) => a - b);
      const trim = Math.max(0, Math.floor(samples.length * 0.10));
      const trimmed = samples.slice(trim, samples.length - trim);
      const mean = trimmed.reduce((a, b) => a + b, 0) / trimmed.length;
      score = mean;
      variance = trimmed.reduce((a, b) => a + (b - mean) ** 2, 0) / trimmed.length;
    }
    candidates.push({ card, score, variance });
  }
  candidates.sort((a, b) => {
    if (Math.abs(b.score - a.score) < 1) return a.variance - b.variance;
    return b.score - a.score;
  });
  return candidates[0].card;
}

// =====================================================
// Hearts: pass selection
// =====================================================
//
// At the start of each non-fourth hand, every player simultaneously selects 3
// cards to pass in a fixed direction (left / right / across). The pass affects
// strategy substantially: dump high spades (especially A♠ K♠ — they make Q♠
// dangerous), dump high hearts, optionally short a suit to create voids.
//
// The cards arriving from your partner are unknown until after the swap.

// Map a passer's index to the receiver based on direction.
function passReceiverFor(passerIdx, direction) {
  switch (direction) {
    case 'left':   return (passerIdx + 1) % 4;
    case 'right':  return (passerIdx + 3) % 4;
    case 'across': return (passerIdx + 2) % 4;
    default:       return passerIdx;
  }
}

// Bot pass selection: choose 3 cards from this player's hand.
// Heuristic (deliberately simple — Hearts pass strategy is itself a deep topic
// and this is a v1):
//   1. Always dump A♠ and K♠ if held — they're going to take the Q♠ otherwise.
//      Q♠ itself is more nuanced: passing it is safe to a randomly-receiving
//      opponent, but it can also come back, and shedding it gives up a known
//      13-point liability. Default: pass the queen if you also have at least
//      2 high spades around her (so she's likely to come back); keep her if
//      she's protected by lots of low spades (she's safer to hold).
//   2. Dump the A♥ if held — high hearts take points.
//   3. Fill remaining slots with the highest cards in shortest non-trump suits
//      (shortening a suit lets you slough when leads come in that suit later).
//
// Returns 3 card objects from the player's hand.
function heartsPassChoose(botIdx, gameState) {
  const player = gameState.players[botIdx];
  const hand = [...player.hand];
  const picks = [];

  // Helper: remove from a pool by id
  const take = (card) => {
    picks.push(card);
    const idx = hand.findIndex(c => c.id === card.id);
    if (idx >= 0) hand.splice(idx, 1);
  };

  // 1. A♠ and K♠ — auto-pass
  const aceSpades = hand.find(c => c.suit === 'spades' && c.rank === 14);
  const kingSpades = hand.find(c => c.suit === 'spades' && c.rank === 13);
  if (aceSpades) take(aceSpades);
  if (picks.length < 3 && kingSpades) take(kingSpades);

  // 2. Q♠ — pass conditionally
  if (picks.length < 3) {
    const queenSpades = hand.find(c => c.suit === 'spades' && c.rank === 12);
    if (queenSpades) {
      // Count remaining spades I hold (after queen). If I have 3+ lower spades,
      // the queen is safe (I can dump under). Otherwise pass her.
      const lowerSpades = hand.filter(c => c.suit === 'spades' && c.rank < 12).length;
      if (lowerSpades < 3) take(queenSpades);
    }
  }

  // 3. A♥ — pass
  if (picks.length < 3) {
    const aceHearts = hand.find(c => c.suit === 'hearts' && c.rank === 14);
    if (aceHearts) take(aceHearts);
  }

  // 4. Fill remaining slots with highest cards in shortest non-trump suits.
  // Compute suit lengths in remaining hand.
  while (picks.length < 3) {
    if (hand.length === 0) break;
    const suitLengths = {};
    for (const c of hand) {
      suitLengths[c.suit] = (suitLengths[c.suit] || 0) + 1;
    }
    // Sort hand: shortest suit first, then highest rank within suit.
    const sortedHand = [...hand].sort((a, b) => {
      const la = suitLengths[a.suit];
      const lb = suitLengths[b.suit];
      if (la !== lb) return la - lb;       // shorter suit first
      return b.rank - a.rank;              // higher rank first
    });
    take(sortedHand[0]);
  }
  return picks;
}

// Random pass: 3 cards picked uniformly. (No legality constraint on passing in
// Hearts — any 3 cards from hand are legal.)
function heartsRandomPassChoose(botIdx, gameState) {
  const hand = [...gameState.players[botIdx].hand];
  for (let i = hand.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [hand[i], hand[j]] = [hand[j], hand[i]];
  }
  return hand.slice(0, 3);
}

// Saboteur pass note: we considered a "keep high cards / pass low" inverse
// here, on the theory that Saboteur's TAKE-points play would be coherent with
// retaining ammunition. But empirically (1000 hands vs 3×Tactician): the v1
// heuristic gives 15% wins / 12.2 avg points (correct floor below random's
// 25%); the inverse gives 24% wins / 13.5 avg points because keeping high
// cards lets Saboteur accidentally shoot the moon ~3× more often, which
// flips Saboteur from "deliberate floor" to "moon-shooter at baseline,"
// inverting the bot ladder. Saboteur's role is to be the floor, so it
// keeps the v1 heuristic pass. A dedicated Moon-Shooter bot is a separate
// future addition.

// Generate the candidate pass-set pool for Monte Carlo evaluation.
//   • Score each card by "danger" (how much we'd benefit from being rid of it).
//   • Take the top N — those are the cards plausibly worth passing.
//   • Enumerate C(N,3) combinations of the pool.
//   • Always include the v1 heuristic's pick as a safety candidate, so the
//     MC eval can never regress below the rule-based pick.
function generateHeartsPassCandidates(myHand, botIdx, gameState) {
  const suitLengths = {};
  for (const c of myHand) suitLengths[c.suit] = (suitLengths[c.suit] || 0) + 1;
  const scored = myHand.map(c => {
    let d = 0;
    if (c.suit === 'spades' && c.rank === 12)      d += 100;            // Q♠
    else if (c.suit === 'spades' && c.rank >= 13)  d += 30;             // A♠/K♠
    else if (c.suit === 'hearts')                  d += 5 + (c.rank - 2); // hearts scale up
    else                                            d += Math.max(0, c.rank - 8);
    // Short-suit bonus: shortening a non-hearts suit lets us slough later.
    if (c.suit !== 'hearts' && suitLengths[c.suit] <= 2) d += 4;
    return { card: c, d };
  });
  scored.sort((a, b) => b.d - a.d);
  const N = Math.min(9, myHand.length);
  const pool = scored.slice(0, N).map(s => s.card);
  const combos = [];
  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      for (let k = j + 1; k < pool.length; k++) {
        combos.push([pool[i], pool[j], pool[k]]);
      }
    }
  }
  const v1pick = heartsPassChoose(botIdx, gameState);
  const v1key = v1pick.map(c => c.id).sort().join('|');
  const seen = new Set(combos.map(combo => combo.map(c => c.id).sort().join('|')));
  if (!seen.has(v1key)) combos.push(v1pick);
  return combos;
}

// Monte Carlo pass-evaluation with adversarial pass-modeling.
//
// Forecaster/Strategist consult this; Tactician/Specialist keep the v1
// heuristic (their character is rule-based by design).
//
// The "adversarial" part: opponents are modeled as passing strategically too,
// using the v1 heuristic on their (determinized) hands. So when the Strategist
// evaluates "what if I keep the Q♠?", the simulation correctly accounts for
// the fact that ONE of the opponents is probably passing their A♠/K♠ TO me
// — i.e., the Q♠ that lands in my hand is signal, not noise. This is the
// deep deduction puzzle of high-level Hearts that the previous v1 heuristic
// couldn't engage with at all.
//
// CRN note: unlike at play-time (where Common Random Numbers reduced variance
// around a BIASED mean and net-regressed), CRN at pass-time is appropriate.
// We're comparing different actions whose downstream outcomes vary by far
// more than a single play's variance — reusing the same set of determinized
// opponent hands across candidates gives a cleaner comparison than re-sampling
// per-candidate.
function heartsPassMonteCarlo(botIdx, gameState) {
  const myHand = [...gameState.players[botIdx].hand];
  const direction = gameState.passDirection;
  if (!direction || direction === 'none') {
    // No pass this hand — defensive; shouldn't be called in this case.
    return heartsPassChoose(botIdx, gameState);
  }
  const NUM_SAMPLES = 10;

  // Pre-pass base state for determinization. No plays, no tricks, no won cards.
  const baseState = {
    ...gameState,
    trick: { leadSuit: null, plays: [] },
    completedTricks: [],
    currentPlayer: 0,
    gameMode: 'hearts',
    trump: { suit: null, ineligible: null },
    breakStatus: { heartsBroken: false },
    players: gameState.players.map(p => ({ ...p, wonCards: [] })),
  };

  // CRN: reuse the same set of determinized worlds across all candidates.
  const worlds = [];
  for (let i = 0; i < NUM_SAMPLES; i++) {
    try {
      worlds.push(determinize(baseState, botIdx));
    } catch (e) { /* skip failed determinization */ }
  }
  if (worlds.length === 0) return heartsPassChoose(botIdx, gameState);

  const candidates = generateHeartsPassCandidates(myHand, botIdx, gameState);

  let bestPicks = null;
  let bestScore = Infinity;

  for (const candidate of candidates) {
    let totalScore = 0;
    let count = 0;

    for (const world of worlds) {
      const wHandsBefore = world.players.map(p => [...p.hand]);
      // Compute each player's pass:
      //   • Me: the candidate set we're evaluating.
      //   • Opponents: v1 heuristic on their determinized hands (adversarial
      //     pass-modeling — assume they'd dump strategically too).
      const passes = [null, null, null, null];
      passes[botIdx] = candidate;
      for (let i = 0; i < 4; i++) {
        if (i === botIdx) continue;
        passes[i] = heartsPassChoose(i, {
          players: wHandsBefore.map(h => ({ hand: h })),
        });
      }

      // Apply swap: remove each player's passed cards, then route to receiver.
      const handsAfter = wHandsBefore.map(h => [...h]);
      for (let i = 0; i < 4; i++) {
        handsAfter[i] = handsAfter[i].filter(c => !passes[i].some(p => p.id === c.id));
      }
      for (let i = 0; i < 4; i++) {
        const recv = passReceiverFor(i, direction);
        handsAfter[recv] = [...handsAfter[recv], ...passes[i]];
      }

      // Build post-pass state. First leader = 2♣ holder after the swap.
      const postPlayers = world.players.map((p, i) => ({
        ...p,
        hand: sortHand(handsAfter[i]),
        wonCards: [],
      }));
      let firstLeader = 0;
      for (let i = 0; i < 4; i++) {
        if (postPlayers[i].hand.some(c => c.suit === 'clubs' && c.rank === 2)) {
          firstLeader = i;
          break;
        }
      }

      let s = {
        ...world,
        players: postPlayers,
        trick: { leadSuit: null, plays: [] },
        completedTricks: [],
        currentPlayer: firstLeader,
        trump: { suit: null, ineligible: null },
        breakStatus: { heartsBroken: false },
        gameMode: 'hearts',
      };

      // Play out the hand: Tactician policy at every seat.
      let safety = 60;
      while (safety-- > 0 && !isHandTerminal(s)) {
        const cp = s.currentPlayer;
        const card = heartsTacticianChoose(cp, s);
        if (!card) break;
        s = applyMove(s, card, 'hearts');
      }

      const summary = computeHandScoresHearts(s.players);
      totalScore += summary.handScores[botIdx];
      count++;
    }

    if (count === 0) continue;
    const expected = totalScore / count;
    if (expected < bestScore) {
      bestScore = expected;
      bestPicks = candidate;
    }
  }

  return bestPicks || heartsPassChoose(botIdx, gameState);
}

// Strategy dispatcher for the Hearts pass phase. Parallel to pickBid.
//   • random — uniform 3-card pick
//   • saboteur — v1 heuristic (preserves Saboteur's floor role; see note above)
//   • heuristic / heuristic2 (Tactician / Specialist) — v1 heuristic (rule-based
//     character by design)
//   • lookahead / ismcts (Forecaster / Strategist) — MC pass-evaluation with
//     adversarial pass-modeling
function pickPass(strategyId, botIdx, gameState) {
  if (strategyId === 'random')    return heartsRandomPassChoose(botIdx, gameState);
  if (strategyId === 'lookahead' || strategyId === 'ismcts') {
    return heartsPassMonteCarlo(botIdx, gameState);
  }
  // heuristic, heuristic2, saboteur — all use the rule-based v1 heuristic.
  return heartsPassChoose(botIdx, gameState);
}

// Apply the full pass: takes a game state with all 4 passSelections filled and
// returns a state with cards swapped, passSelections cleared, phase transitioned.
function applyPassSwap(state, gameMode) {
  const direction = state.passDirection;
  const selections = state.passSelections;
  if (!selections || selections.some(s => !s)) return state; // not ready
  if (direction === 'none') return state; // shouldn't happen but defensive

  // Compute new hands. For each passer i, remove their 3 picks; the receiver
  // gains those 3 cards.
  const newHands = state.players.map(p => [...p.hand]);
  for (let i = 0; i < 4; i++) {
    // Remove passed cards from passer's hand
    const passed = selections[i];
    newHands[i] = newHands[i].filter(c => !passed.some(p => p.id === c.id));
    // Add to receiver
    const recv = passReceiverFor(i, direction);
    newHands[recv] = [...newHands[recv], ...passed];
  }
  // Sort hands for display
  const newPlayers = state.players.map((p, i) => ({
    ...p,
    hand: sortHand(newHands[i]),
  }));

  // After the swap, the leader for the first trick is recomputed via the
  // registry (Hearts: 2♣ holder; other games keep their pre-pass leader).
  const leader = firstLeaderFor(gameMode, {
    players: newPlayers,
    dealerIdx: state.dealerIndex ?? state.currentPlayer,
  });

  return {
    ...state,
    players: newPlayers,
    phase: 'playing',
    passSelections: null,
    currentPlayer: leader,
    message: `Pass complete. ${newPlayers[leader].name} leads.`,
  };
}


// Bot bid heuristic: count "likely tricks" = high cards (J+) in trump suit + aces in
// other suits. Used by Tactician and Specialist (the rule-based bots — fast and
// approximate). Forecaster and Strategist use ohHellBidMonteCarlo instead, which
// rolls out many futures and picks the bid with the highest expected payoff.
// Saboteur bids deliberately wrong values; Random bids uniformly in [0, hand size].
function ohHellBidHeuristic(player, trumpSuit) {
  const handSize = player.hand.length;
  let likely = 0;
  for (const c of player.hand) {
    if (c.suit === trumpSuit) {
      // Trumps win tricks unless trumped by something higher.
      // Crude: A=1.0, K=0.85, Q=0.65, J=0.45, 10=0.25, lower=0.10 (might still win late)
      if (c.rank === 14) likely += 1.0;
      else if (c.rank === 13) likely += 0.85;
      else if (c.rank === 12) likely += 0.65;
      else if (c.rank === 11) likely += 0.45;
      else if (c.rank === 10) likely += 0.25;
      else likely += 0.10;
    } else {
      // Non-trump: only top cards reliably win.
      if (c.rank === 14) likely += 0.75;
      else if (c.rank === 13) likely += 0.40;
      else if (c.rank === 12) likely += 0.15;
    }
  }
  // Round, clamp to [0, handSize]
  const bid = Math.max(0, Math.min(handSize, Math.round(likely)));
  return bid;
}

// Monte Carlo bid optimizer for Oh Hell.
// For each candidate bid in [0, handSize], run K simulations of the rest of
// the hand (using whistTacticianChoose as the play policy for all seats),
// count how many tricks the bot wins in each, and score it with the actual
// Oh Hell payoff function (bid*10+10 if hit, 0 if missed).
// Picks the bid with highest expected payoff.
//
// Strictly more principled than the heuristic: rather than estimating "likely
// tricks" with a hand-tuned card-strength formula, this rolls out many
// possible futures and picks the bid that pays off most across them.
//
// Cost: K simulations × (handSize+1) candidate bids per bid decision.
// At K=40, handSize=7, that's 320 simulations per bid. Each is fast (a single
// hand of play through whistTacticianChoose). Total ~200ms per bid in practice.
function ohHellBidMonteCarlo(botIdx, gameState, forbidden = null) {
  const player = gameState.players[botIdx];
  const handSize = player.hand.length;
  const NUM_SAMPLES = 40;

  // Build a state we can determinize. Bidding happens before playing, so the
  // game state has trump set but no plays yet.
  const baseState = {
    ...gameState,
    trick: { leadSuit: null, plays: [] },
    completedTricks: [],
    currentPlayer: gameState.currentPlayer ?? botIdx,
  };

  // For each candidate bid 0..handSize, accumulate expected payoff across samples.
  // Same set of determinized worlds for all bids — fairer comparison (CRN here
  // is appropriate because the comparison is over the SAME quantity, just
  // scored differently. The bid choice doesn't affect the play simulation —
  // it only changes the post-hoc payoff function.)
  const tricksTakenAcrossSamples = [];
  for (let i = 0; i < NUM_SAMPLES; i++) {
    let det;
    try {
      det = determinize(baseState, botIdx);
    } catch (e) {
      continue;
    }
    // Play out the hand with Tactician at every seat. We don't pass a forced
    // move because there's nothing forced — we want to see how the bot's hand
    // plays out from scratch.
    let s = det;
    let safety = 100;
    while (safety-- > 0) {
      // Resolve completed trick
      if (s.trick.plays.length === 4) {
        const winnerIdx = determineWinner(s.trick.plays, s.trick.leadSuit, s.trump.suit);
        const wonCards = s.trick.plays.map(p => p.card);
        s = {
          ...s,
          players: s.players.map((p, i) => i === winnerIdx
            ? { ...p, wonCards: [...p.wonCards, ...wonCards] }
            : p),
          trick: { leadSuit: null, plays: [] },
          currentPlayer: winnerIdx,
        };
        continue;
      }
      if (s.players.every(p => p.hand.length === 0)) break;
      const cp = s.currentPlayer;
      const card = whistTacticianChoose(cp, s);
      const newPlayers = s.players.map((p, idx) =>
        idx === cp ? { ...p, hand: p.hand.filter(c => c.id !== card.id) } : p
      );
      const newPlays = [...s.trick.plays, { playerIdx: cp, card }];
      const newLead = nextLeadSuit(s.trick.leadSuit, card);
      s = {
        ...s,
        players: newPlayers,
        trick: { leadSuit: newLead, plays: newPlays },
        currentPlayer: (cp + 1) % 4,
      };
    }
    const tricksTaken = Math.floor(s.players[botIdx].wonCards.length / 4);
    tricksTakenAcrossSamples.push(tricksTaken);
  }

  if (tricksTakenAcrossSamples.length === 0) {
    // Fallback to heuristic if all samples failed
    return ohHellBidHeuristic(player, gameState.trump.suit);
  }

  // Score each candidate bid by expected payoff over the samples. Skip the
  // forbidden value (hook rule) if applicable.
  let bestBid = 0;
  let bestPayoff = -Infinity;
  for (let bid = 0; bid <= handSize; bid++) {
    if (bid === forbidden) continue;
    let totalPayoff = 0;
    for (const took of tricksTakenAcrossSamples) {
      totalPayoff += (took === bid) ? (bid * 10 + 10) : 0;
    }
    const expected = totalPayoff / tricksTakenAcrossSamples.length;
    if (expected > bestPayoff) {
      bestPayoff = expected;
      bestBid = bid;
    }
  }
  return bestBid;
}

// Wizard bid heuristic. Same shape as Oh Hell's but counts wizards as
// near-certain tricks and gives jesters near-zero credit.
function wizardBidHeuristic(player, trumpSuit) {
  const handSize = player.hand.length;
  let likely = 0;
  for (const c of player.hand) {
    if (c.suit === 'wizard')      likely += 0.95;  // wizards almost always win their trick
    else if (c.suit === 'jester') likely += 0.00;  // jesters never win unless all-jester (rare)
    else if (c.suit === trumpSuit) {
      if (c.rank === 14)      likely += 0.95;
      else if (c.rank === 13) likely += 0.80;
      else if (c.rank === 12) likely += 0.60;
      else if (c.rank === 11) likely += 0.40;
      else if (c.rank === 10) likely += 0.20;
      else                    likely += 0.08;
    } else {
      if (c.rank === 14)      likely += 0.70;
      else if (c.rank === 13) likely += 0.35;
      else if (c.rank === 12) likely += 0.12;
    }
  }
  return Math.max(0, Math.min(handSize, Math.round(likely)));
}

// Wizard MC bid optimizer. Same play-out structure as Oh Hell's but with
// Wizard's payoff function: hit = +20 + 10×bid, miss = −10 × |bid − tricks|.
// Negative scoring matters because over-bidding by 1 still costs −10, so the
// MC has to weigh hit-probability against the magnitude of likely misses.
function wizardBidMonteCarlo(botIdx, gameState) {
  const player = gameState.players[botIdx];
  const handSize = player.hand.length;
  const NUM_SAMPLES = 40;
  const baseState = {
    ...gameState,
    trick: { leadSuit: null, plays: [] },
    completedTricks: [],
    currentPlayer: gameState.currentPlayer ?? botIdx,
    gameMode: 'wizard',
  };
  const tricksTakenAcrossSamples = [];
  for (let i = 0; i < NUM_SAMPLES; i++) {
    let det;
    try { det = determinize(baseState, botIdx); }
    catch (e) { continue; }
    let s = { ...det, gameMode: 'wizard' };
    let safety = 100;
    while (safety-- > 0) {
      if (s.trick.plays.length === 4) {
        const winnerIdx = determineWinner(s.trick.plays, s.trick.leadSuit, s.trump.suit);
        const wonCards = s.trick.plays.map(p => p.card);
        s = {
          ...s,
          players: s.players.map((p, idx) => idx === winnerIdx
            ? { ...p, wonCards: [...p.wonCards, ...wonCards] }
            : p),
          trick: { leadSuit: null, plays: [] },
          currentPlayer: winnerIdx,
        };
        continue;
      }
      if (s.players.every(p => p.hand.length === 0)) break;
      const cp = s.currentPlayer;
      const card = whistTacticianChoose(cp, s);
      if (!card) break;
      const newPlayers = s.players.map((p, idx) =>
        idx === cp ? { ...p, hand: p.hand.filter(c => c.id !== card.id) } : p
      );
      const newPlays = [...s.trick.plays, { playerIdx: cp, card }];
      const newLead = nextLeadSuit(s.trick.leadSuit, card);
      s = {
        ...s,
        players: newPlayers,
        trick: { leadSuit: newLead, plays: newPlays },
        currentPlayer: (cp + 1) % 4,
      };
    }
    const tricksTaken = Math.floor(s.players[botIdx].wonCards.length / 4);
    tricksTakenAcrossSamples.push(tricksTaken);
  }
  if (tricksTakenAcrossSamples.length === 0) {
    return wizardBidHeuristic(player, gameState.trump.suit);
  }
  // Wizard payoff: hit = 20 + 10×bid; miss = −10 × |bid − tricks|.
  let bestBid = 0;
  let bestPayoff = -Infinity;
  for (let bid = 0; bid <= handSize; bid++) {
    let totalPayoff = 0;
    for (const took of tricksTakenAcrossSamples) {
      totalPayoff += (took === bid) ? (20 + 10 * bid) : (-10 * Math.abs(took - bid));
    }
    const expected = totalPayoff / tricksTakenAcrossSamples.length;
    if (expected > bestPayoff) {
      bestPayoff = expected;
      bestBid = bid;
    }
  }
  return bestBid;
}

function pickBid(strategyId, botIdx, gameState) {
  const player = gameState.players[botIdx];
  const trumpSuit = gameState.trump.suit;
  const handSize = player.hand.length;
  const isWizard = gameState.gameMode === 'wizard';
  // Hook rule is encoded in the registry now — forbiddenHookBid returns null
  // for any game whose registry has hookRule: false (Wizard among them).
  const forbidden = forbiddenHookBid(botIdx, gameState);

  if (strategyId === 'random') {
    let b = Math.floor(Math.random() * (handSize + 1));
    if (b === forbidden) b = b > 0 ? b - 1 : b + 1;
    return b;
  }
  if (strategyId === 'saboteur') {
    // In Wizard, "wrong" bidding is even more punishing — picks the extreme.
    const est = isWizard
      ? wizardBidHeuristic(player, trumpSuit)
      : ohHellBidHeuristic(player, trumpSuit);
    let b = est <= handSize / 2 ? handSize : 0;
    if (b === forbidden) b = b === 0 ? 1 : handSize - 1;
    return b;
  }
  if (strategyId === 'lookahead' || strategyId === 'ismcts') {
    return isWizard
      ? wizardBidMonteCarlo(botIdx, gameState)
      : ohHellBidMonteCarlo(botIdx, gameState, forbidden);
  }
  // Tactician / Specialist — rule-based heuristic.
  let b = isWizard
    ? wizardBidHeuristic(player, trumpSuit)
    : ohHellBidHeuristic(player, trumpSuit);
  if (b === forbidden) {
    if (b < handSize) b += 1;
    else b -= 1;
  }
  return b;
}

// Returns the bid value (if any) that the current bidder cannot legally make,
// based on the Oh Hell hook rule. Only the dealer (last bidder) is affected.
// Returns null if the bidder isn't last, or the constrained value would be
// out of [0, handSize].
function forbiddenHookBid(botIdx, gameState) {
  if (!gameState.bids) return null;
  // Hook rule applies only in games whose registry declares it. Wizard's
  // registry sets hookRule: false, so this function returns null there even
  // though the dealer is the last bidder.
  const gameRules = GAMES[gameState.gameMode] || GAMES.ohHell;
  if (!gameRules.hookRule) return null;
  // Count other bids; if this player is the only un-bid slot, they're last.
  const otherBids = gameState.bids.filter((b, i) => i !== botIdx && b !== null);
  if (otherBids.length !== 3) return null; // not the last bidder
  const handSize = gameState.players[botIdx].hand.length;
  const sumOthers = otherBids.reduce((a, b) => a + b, 0);
  const forbidden = handSize - sumOthers;
  // If forbidden is out of range, no constraint applies (the rule only forbids
  // bids in [0, handSize]).
  if (forbidden < 0 || forbidden > handSize) return null;
  return forbidden;
}

// ----- Random bot -----
function randomChoose(botIdx, gameState) {
  // Route through the registry so games with overridden legal moves (Hearts'
  // lead restriction, Wizard's specials-always-legal rule) are respected.
  const gameMode = gameState.gameMode;
  const legal = gameMode
    ? getLegalMovesFor({ ...gameState, currentPlayer: botIdx }, botIdx, gameMode)
    : getLegalMoves(gameState.players[botIdx].hand, gameState.trick.leadSuit);
  return legal[Math.floor(Math.random() * legal.length)];
}

// Hearts random: respects the lead-restriction (no leading unbroken hearts) and
// the 2♣ first-trick rule by routing through the registry's getLegalMoves.
function heartsRandomChoose(botIdx, gameState) {
  const legal = GAMES.hearts.getLegalMoves({ ...gameState, gameMode: 'hearts' }, botIdx);
  return legal[Math.floor(Math.random() * legal.length)];
}

// ----- Saboteur bot -----
// Adversarial baseline: picks the move Tactician would rate worst. The intuition
// is that if a strategy can't beat Saboteur consistently, it isn't actually doing
// anything (random gets ~25%; anything competent should clear Saboteur by a wide
// margin). Useful for diagnosing strategy quality and for ablation comparisons.
function saboteurChoose(botIdx, gameState) {
  // Reuse Tactician's per-card scoring framework, then return the worst-scoring card.
  const { players, trick, trump } = gameState;
  const player = players[botIdx];
  const legal = getLegalMoves(player.hand, trick.leadSuit);
  if (legal.length === 1) return legal[0];

  // Score every legal card with Tactician's logic, then invert the ordering.
  const scored = legal.map(card => {
    let s = 0;
    if (trick.plays.length === 0) {
      // Same lead-scoring logic as Tactician
      const myRank = getRankInSuit(botIdx, players, card.suit);
      const myPts = getRunningSuitScore(player, card.suit);
      if (myRank === 0 && myPts > 0) s -= 50;
      if (myRank >= 2) s += 5;
      s -= card.rank * 0.8;
      if (trump.suit === card.suit) s -= 15;
      const suitCount = player.hand.filter(c => c.suit === card.suit).length;
      s += suitCount * 0.5;
    } else {
      // Same follow-scoring logic as Tactician
      const trickValue = trick.plays.reduce((sum, p) => sum + POINTS(p.card.rank), 0);
      const myRankInLead = getRankInSuit(botIdx, players, trick.leadSuit);
      const myPtsInLead = getRunningSuitScore(player, trick.leadSuit);
      const canFollow = legal[0]?.suit === trick.leadSuit;
      const wouldWin = isWinningPlay(card, trick.plays, trick.leadSuit, trump.suit);
      if (canFollow) {
        if (myRankInLead === 0 && myPtsInLead > 0) {
          if (wouldWin) s -= 30;
          s -= card.rank * 1.5;
        } else if (myRankInLead >= 2) {
          if (wouldWin) s += 25 + trickValue * 0.5;
          else s -= card.rank * 0.5;
        } else {
          if (wouldWin && trickValue >= 8) s += 10;
          s -= Math.abs(card.rank - 7);
        }
      } else {
        if (trump.suit && card.suit === trump.suit) {
          if (myRankInLead >= 2 && trickValue >= 8) s += 30 + trickValue * 0.3;
          else s -= 25 - card.rank * 0.5;
        } else {
          const dRank = getRankInSuit(botIdx, players, card.suit);
          const dPts = getRunningSuitScore(player, card.suit);
          if (dRank === 0 && dPts > 0) s += 15 + card.rank * 0.7;
          else s -= card.rank * 0.5;
        }
      }
    }
    return { card, score: s };
  });
  // Pick the WORST: lowest score (most negative). Tactician picks the highest.
  scored.sort((a, b) => a.score - b.score);
  return scored[0].card;
}

// ----- Lookahead bot (Monte Carlo with determinization) -----
// For each legal move, run K simulations:
//   - Determinize opponents' hands from the unknown cards
//   - Force this move, then play out the rest of the hand using the heuristic
//   - Record the resulting hand-end score
// Pick the move with the highest average score.

function lookaheadChoose(botIdx, gameState) {
  const legal = getLegalMoves(gameState.players[botIdx].hand, gameState.trick.leadSuit);
  if (legal.length === 1) return legal[0];

  // Independent-sample Monte Carlo. Each candidate card evaluated against its
  // own freshly-determinized worlds. Trimmed-mean drops top/bottom 10% of
  // samples for outlier robustness; variance-tiebreak distinguishes high-mean
  // candidates that are otherwise close.
  //
  // Note: CRN (common random numbers) was tried as a variance-reduction
  // technique but empirically regressed performance. The simulator policy
  // (heuristicChoose) is biased relative to the Forecaster's actual decision
  // process — CRN reduces variance around a biased mean, which makes the bot
  // more confidently pick suboptimal cards. De-biasing the simulator (e.g.,
  // recursive Forecaster modeling) would be a precondition for CRN to net-help.
  const cardsLeft = gameState.players[botIdx].hand.length;
  const NUM_SAMPLES = cardsLeft >= 10 ? 16 : cardsLeft >= 5 ? 24 : 32;

  const candidates = [];
  for (const card of legal) {
    const samples = [];
    for (let i = 0; i < NUM_SAMPLES; i++) {
      try {
        const det = determinize(gameState, botIdx);
        const finalState = simulateHand(det, botIdx, card);
        const scores = computeHandScoresSS(finalState.players, true);
        samples.push(scores.handScores[botIdx]);
      } catch (e) {
        // Skip failed determinizations
      }
    }
    let score = -Infinity;
    let variance = 0;
    if (samples.length > 0) {
      samples.sort((a, b) => a - b);
      const trim = Math.max(0, Math.floor(samples.length * 0.10));
      const trimmed = samples.slice(trim, samples.length - trim);
      const mean = trimmed.reduce((a, b) => a + b, 0) / trimmed.length;
      score = mean;
      variance = trimmed.reduce((a, b) => a + (b - mean) ** 2, 0) / trimmed.length;
    }
    candidates.push({ card, score, variance });
  }

  candidates.sort((a, b) => {
    if (Math.abs(b.score - a.score) < 1.5) return a.variance - b.variance;
    return b.score - a.score;
  });
  return candidates[0].card;
}

function determinize(gameState, myIdx) {
  // All cards in the deck — game-mode aware so Wizard's 60-card deck includes
  // wizards and jesters in the determinization pool.
  const all = makeDeck(gameState.gameMode);
  const known = new Set();
  // My own hand is known
  gameState.players[myIdx].hand.forEach(c => known.add(c.id));
  // All previously won cards are known (public history)
  gameState.players.forEach(p => p.wonCards.forEach(c => known.add(c.id)));
  // Cards in the current trick are known
  gameState.trick.plays.forEach(p => known.add(p.card.id));

  const unknown = all.filter(c => !known.has(c.id));

  // Per-player void inference from completed tricks: if opponent P is known
  // void in suit S, never deal them a card of suit S in the determinization.
  // Significantly tightens MC sample distributions.
  const memory = computeTableMemory(gameState);
  const voids = memory.voids;

  // Distribute unknown cards to opponents to match their current hand sizes,
  // respecting void constraints. Use a constraint-aware fill: for each opponent,
  // partition unknown into "legal for them" vs "illegal", and draw from legal.
  // If we hit a dead end (impossible distribution), fall back to unconstrained
  // shuffle — the void inference shouldn't make distribution impossible, but
  // numerical edge cases do exist.
  const players = gameState.players.map((p, i) => ({
    ...p,
    hand: i === myIdx ? [...p.hand] : [],
    wonCards: [...p.wonCards],
  }));

  // Constraint-aware deal — try a few times before falling back
  function tryConstrainedDeal() {
    const pool = shuffle(unknown);
    const dealt = [false, false, false, false].map(() => false);
    const opponents = [0, 1, 2, 3].filter(i => i !== myIdx);
    // Track running hand sizes
    const handsByPlayer = {};
    for (const i of opponents) {
      handsByPlayer[i] = [];
    }
    // Sort opponents by descending void-count first — fill the most constrained first.
    // (e.g., a player with 2 voids has fewer eligible cards; better to fill them early.)
    opponents.sort((a, b) => {
      const va = Object.values(voids[a]).filter(Boolean).length;
      const vb = Object.values(voids[b]).filter(Boolean).length;
      return vb - va;
    });
    const remaining = [...pool];
    for (const oppIdx of opponents) {
      const targetSize = gameState.players[oppIdx].hand.length;
      const playerVoids = voids[oppIdx];
      // Pick eligible cards (not voided in their suit)
      while (handsByPlayer[oppIdx].length < targetSize) {
        let pickedIdx = -1;
        for (let j = 0; j < remaining.length; j++) {
          if (!playerVoids[remaining[j].suit]) {
            pickedIdx = j;
            break;
          }
        }
        if (pickedIdx === -1) return null; // dead end — caller will retry/fallback
        handsByPlayer[oppIdx].push(remaining.splice(pickedIdx, 1)[0]);
      }
    }
    return handsByPlayer;
  }

  let dealt = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    dealt = tryConstrainedDeal();
    if (dealt) break;
  }

  if (dealt) {
    for (const i of [0, 1, 2, 3]) {
      if (i === myIdx) continue;
      players[i].hand = dealt[i];
    }
  } else {
    // Fallback: unconstrained shuffle (extreme edge case)
    const shuffled = shuffle(unknown);
    let idx = 0;
    for (let i = 0; i < players.length; i++) {
      if (i === myIdx) continue;
      const size = gameState.players[i].hand.length;
      for (let j = 0; j < size; j++) {
        if (idx >= shuffled.length) throw new Error('not enough cards');
        players[i].hand.push(shuffled[idx++]);
      }
    }
  }

  return {
    ...gameState,
    players,
    trick: { ...gameState.trick, plays: [...gameState.trick.plays] },
    trump: { ...gameState.trump },
    breakStatus: { ...gameState.breakStatus },
    completedTricks: gameState.completedTricks ? [...gameState.completedTricks] : [],
  };
}

// =====================================================
// STRATEGIST — Information Set Monte Carlo Tree Search (IS-MCTS)
// =====================================================
//
// The proper standard for imperfect-information trick-taking. Where Forecaster
// runs flat 1-ply Monte Carlo — pick best mean across independent rollouts —
// Strategist builds a SEARCH TREE rooted at the current state, where:
//
//   • Each node holds public statistics (visits, valueSum, children-by-card-id)
//   • Edges represent moves (cards played)
//   • Multiple iterations descend the tree, share information via UCB1 (Upper
//     Confidence Bound), and progressively focus attention on promising branches
//
// Hidden information (opponents' specific cards) is handled by determinizing
// FRESH at the start of each iteration. Different determinizations yield
// different paths through the same tree; statistics aggregate across all of
// them. This is the "Information Set" in IS-MCTS — the tree is over public
// information, but each rollout uses a concrete sample of the hidden state.
//
// Each iteration: select → expand → simulate → backpropagate.
//   • SELECT: descend tree using UCB1, choosing among children whose moves are
//     legal in the current determinization
//   • EXPAND: when a node has untried-but-legal moves, add a new child for one
//   • SIMULATE: roll out from the new node to hand-end using a fast default
//     policy (random — the tree does the strategic work)
//   • BACKPROPAGATE: update visits and value along the path back to the root
//
// After all iterations, the most-visited child of the root is the chosen move.
// Most-visited rather than highest-value because UCB1 spends visits on what
// the algorithm believes is best; visit count is a more robust signal than
// raw value for imperfect-information games.
//
// Architectural notes:
//   • Pure functional applyMove — every state transition returns a new object.
//     Iterations cannot interfere with each other.
//   • Game-agnostic via GAMES registry. The same Strategist plays SS, Whist,
//     and Oh Hell; per-game knowledge stays in the registry.
//   • Reward normalization per game so a single exploration constant works.
//   • Lightweight (random) rollout policy. Memory-aware Tactician inside
//     rollouts would be too expensive for useful iteration counts. The tree
//     does the planning; rollouts are cheap evaluations.

function getLegalMovesAtState(state) {
  // Registry-driven dispatch — Hearts adds lead restrictions; other games
  // default to standard suit-following only.
  return getLegalMovesFor(state, state.currentPlayer, state.gameMode);
}

function isHandTerminal(state) {
  return state.players.every(p => p.hand.length === 0) && state.trick.plays.length === 0;
}

// Apply one card play to a state, possibly resolving a completed trick.
// Pure: returns a new state object. Used inside MCTS iterations.
function applyMove(state, card, gameMode) {
  const gameRules = GAMES[gameMode] || GAMES.sloppySeconds;
  const playerIdx = state.currentPlayer;

  // Remove card from player's hand
  const newPlayers = state.players.map((p, i) =>
    i === playerIdx ? { ...p, hand: p.hand.filter(c => c.id !== card.id) } : p
  );
  const newPlays = [...state.trick.plays, { playerIdx, card }];
  const newLeadSuit = nextLeadSuit(state.trick.leadSuit, card);

  // Game-specific trump/break update (SS: emergent trump; Whist/OhHell: no-op)
  const upd = gameRules.onCardPlayed({
    trump: state.trump,
    breakStatus: state.breakStatus,
    handNumber: state.handNumber || 1,
    plays: newPlays,
    leadSuit: newLeadSuit,
    card,
  });

  // Trick complete? Resolve it.
  if (newPlays.length === 4) {
    const winnerIdx = determineWinner(newPlays, newLeadSuit, upd.trump.suit);
    const wonCards = newPlays.map(p => p.card);
    const finalPlayers = newPlayers.map((p, i) =>
      i === winnerIdx ? { ...p, wonCards: [...p.wonCards, ...wonCards] } : p
    );
    const newCompletedTricks = [...(state.completedTricks || []), {
      plays: newPlays.map(p => ({ playerIdx: p.playerIdx, card: p.card })),
      leadSuit: newLeadSuit,
      trumpSuit: upd.trump.suit,
      winnerIdx,
    }];
    return {
      ...state,
      players: finalPlayers,
      trick: { leadSuit: null, plays: [] },
      currentPlayer: winnerIdx,
      trump: upd.trump,
      breakStatus: upd.breakStatus,
      completedTricks: newCompletedTricks,
    };
  }

  return {
    ...state,
    players: newPlayers,
    trick: { leadSuit: newLeadSuit, plays: newPlays },
    currentPlayer: (playerIdx + 1) % 4,
    trump: upd.trump,
    breakStatus: upd.breakStatus,
  };
}

// Random-rollout policy — fast and unbiased. The tree handles strategy.
function randomRollout(state, gameMode) {
  let s = state;
  let safety = 100;
  while (safety-- > 0) {
    if (isHandTerminal(s)) return s;
    const legal = getLegalMovesAtState(s);
    if (legal.length === 0) break;
    const card = legal[Math.floor(Math.random() * legal.length)];
    s = applyMove(s, card, gameMode);
  }
  return s;
}

// Reward at a terminal state for the bot.
function mctsReward(terminalState, botIdx, gameMode) {
  const gameRules = GAMES[gameMode] || GAMES.sloppySeconds;
  const summary = gameRules.computeHandScores(
    terminalState.players,
    !!gameRules.floorSupported,
    { bids: terminalState.bids }
  );
  const raw = summary.handScores[botIdx];
  // For low-score-wins games (Hearts), invert: max possible - score taken.
  // Reward stays in [0, scale] so UCB1's normalization works correctly.
  if (gameRules.lowScoreWins) {
    return mctsRewardScale(gameMode) - raw;
  }
  // For games with negative scores possible (Wizard), shift up so reward is
  // non-negative. UCB1's normalization (mean / scale) assumes rewards in
  // [0, scale]; negative values break the exploration/exploitation balance
  // because exploit-term goes negative while explore-term stays positive.
  if (gameRules.negativeScoreShift) {
    return raw + gameRules.negativeScoreShift;
  }
  return raw;
}

// Reward scale per game — used to normalize values for UCB1's exploration
// constant. SS hand scores typically 0-30; Whist 0-13 tricks; Oh Hell 0-130;
// Hearts 0-26 (max possible points = 13 hearts + Q♠); Wizard 0-90 (max hit
// payoff = bid 7 = 90; min miss = -70 but we shift below).
function mctsRewardScale(gameMode) {
  switch (gameMode) {
    case 'sloppySeconds': return 30;
    case 'whist': return 13;
    case 'ohHell': return 100;
    case 'hearts': return 26;
    case 'wizard': return 160; // span = +90 - (-70) = 160; see mctsReward shift
    default: return 30;
  }
}

// UCB1 child selection — exploit + explore tradeoff.
// score(child) = (mean_value / scale) + C * sqrt(ln(parentVisits) / child.visits)
// Unvisited children always get top priority (they're the unexplored frontier).
function ucb1Best(children, parentVisits, c, scale) {
  let best = null;
  let bestScore = -Infinity;
  for (const child of children) {
    if (child.visits === 0) return child;
    const exploit = (child.valueSum / child.visits) / scale;
    const explore = c * Math.sqrt(Math.log(parentVisits) / child.visits);
    const score = exploit + explore;
    if (score > bestScore) {
      bestScore = score;
      best = child;
    }
  }
  return best;
}

function createMctsNode(parent, moveIn) {
  return {
    parent,
    moveIn,                // the card played to reach this node (null at root)
    visits: 0,
    valueSum: 0,
    children: new Map(),   // card.id -> Node
  };
}

// =====================================================
// TREE REUSE — preserve the search tree across turns within a hand
// =====================================================
//
// IS-MCTS builds a tree at every turn. Without reuse, that work is thrown
// away after the move is chosen. With reuse: the relevant subtree (after the
// moves played since last call) becomes the new root, and each turn's tree
// is informed by all prior turns' deliberation. Standard MCTS optimization.
//
// Architecture:
//   • Module-level cache: Map keyed by botIdx so multiple Strategist seats
//     in the same game (e.g., 2×Strat) don't clobber each other.
//   • All-or-nothing descent: only reuse if we can descend exactly to the
//     current information set. Partial descents would leave us one level too
//     shallow, which works but is wasteful; cleanest to just rebuild.
//   • New-hand invalidation is implicit. When a new hand starts, plays count
//     drops to 0 and the prefix-check fails (cached has more plays than
//     current), so we don't reuse a stale tree.
//   • Game-mode keyed: switching games invalidates the cache.

const mctsTreeCache = new Map();

// Last-deliberation reasoning for optional UI peek.
// Map<botIdx, { gameMode, timestamp, candidates: [{cardId, suit, rank, visits, meanValue}], chosen }>.
// Always populated when Strategist plays; UI renders conditionally on settings.showBotReasoning.
const mctsLastReasoning = new Map();

// Ordered list of all card.ids played in this hand (completed tricks first,
// then current trick in play order). Used to identify the precise position
// in the tree corresponding to the current state.
function getOrderedPlayIds(state) {
  const ids = [];
  for (const trick of (state.completedTricks || [])) {
    for (const play of trick.plays) ids.push(play.card.id);
  }
  for (const play of (state.trick?.plays || [])) ids.push(play.card.id);
  return ids;
}

// Try to descend the cached tree to match the current state. Returns the
// matching node (caller will detach from its parent) or null if reuse fails.
function tryReuseTree(cache, currentState, gameMode) {
  if (!cache || cache.gameMode !== gameMode) return null;
  const currentIds = getOrderedPlayIds(currentState);
  // Cached play sequence must be a strict prefix (or equal) of current.
  if (currentIds.length < cache.playIds.length) return null;
  for (let i = 0; i < cache.playIds.length; i++) {
    if (cache.playIds[i] !== currentIds[i]) return null;
  }
  // Descend tree by the moves played since cache.
  let node = cache.root;
  for (let i = cache.playIds.length; i < currentIds.length; i++) {
    if (!node.children.has(currentIds[i])) return null; // path not in tree
    node = node.children.get(currentIds[i]);
  }
  return node;
}

// The Strategist. Returns the most-visited move from the root after running
// `iterations` MCTS iterations. Game-agnostic: works for any GAMES registry
// entry that supports computeHandScores and onCardPlayed.
function ismctsChoose(botIdx, gameState, gameMode, config = {}) {
  // Normalize: live game state has currentPlayer; simulator state may not.
  // Set it to botIdx since this function is only called when it's botIdx's turn.
  // Also stash gameMode so getLegalMovesAtState can apply game-specific rules
  // (e.g., Hearts lead-restriction).
  const rootState = {
    ...gameState,
    currentPlayer: gameState.currentPlayer ?? botIdx,
    gameMode,
  };

  const cardsLeft = rootState.players[botIdx].hand.length;
  // Iteration budget scales inversely with hand depth — late hands have smaller
  // search trees so each iteration is cheaper, and we want better estimates.
  const ITERATIONS = config.iterations ||
    (cardsLeft >= 10 ? 200 : cardsLeft >= 5 ? 350 : 500);
  const C = config.exploration || 1.4;            // ~sqrt(2), classic value
  const SCALE = config.scale || mctsRewardScale(gameMode);

  // Single-card shortcut — no decision to make.
  // Reset cache to null marker so a future single-card turn doesn't leave
  // stale state in the cache.
  const legalAtRoot = getLegalMovesAtState(rootState);
  if (legalAtRoot.length === 0) return null;
  if (legalAtRoot.length === 1) {
    mctsTreeCache.delete(botIdx);
    return legalAtRoot[0];
  }

  // TREE REUSE: try to descend the cached tree to the current state.
  // If successful, we inherit accumulated stats from prior turns' deliberation.
  // If not (new hand, missing branch, etc.), build a fresh root.
  let root = tryReuseTree(mctsTreeCache.get(botIdx), rootState, gameMode);
  if (root) {
    // Detach from former parent — this is the new root.
    root.parent = null;
    root.moveIn = null;
  } else {
    root = createMctsNode(null, null);
  }

  for (let it = 0; it < ITERATIONS; it++) {
    let det;
    try {
      det = determinize(rootState, botIdx);
    } catch (e) {
      continue;
    }

    let node = root;
    let state = det;
    const path = [root];

    // SELECT + EXPAND phase
    while (!isHandTerminal(state)) {
      const legalMoves = getLegalMovesAtState(state);
      if (legalMoves.length === 0) break;

      const untried = legalMoves.filter(m => !node.children.has(m.id));

      if (untried.length > 0) {
        // EXPAND: add a new child for one untried legal move
        const move = untried[Math.floor(Math.random() * untried.length)];
        state = applyMove(state, move, gameMode);
        const child = createMctsNode(node, move);
        node.children.set(move.id, child);
        path.push(child);
        node = child;
        break; // proceed to simulation
      }

      // All legal moves at this node have been tried — SELECT via UCB1
      const choices = legalMoves.map(m => node.children.get(m.id));
      const selected = ucb1Best(choices, node.visits, C, SCALE);
      if (!selected) break;
      state = applyMove(state, selected.moveIn, gameMode);
      path.push(selected);
      node = selected;
    }

    // SIMULATE
    let reward;
    if (isHandTerminal(state)) {
      reward = mctsReward(state, botIdx, gameMode);
    } else {
      const finalState = randomRollout(state, gameMode);
      reward = mctsReward(finalState, botIdx, gameMode);
    }

    // BACKPROPAGATE
    for (const n of path) {
      n.visits++;
      n.valueSum += reward;
    }
  }

  // Cache the tree for the next turn. Store the play sequence at this point
  // (before our choice is applied) so next call's prefix-check can verify
  // the cache is still valid for the same hand.
  mctsTreeCache.set(botIdx, {
    gameMode,
    playIds: getOrderedPlayIds(rootState),
    root,
  });

  // Capture the top-N reasoning for optional UI display. Cheap (just sorting)
  // and game-agnostic. UI reads from mctsLastReasoning when a settings flag
  // is enabled. Stored per botIdx so multiple Strategist seats don't collide.
  const sortedChildren = [...root.children.values()].sort((a, b) => b.visits - a.visits);
  const reasoning = sortedChildren.slice(0, 5).map(child => ({
    cardId: child.moveIn.id,
    suit: child.moveIn.suit,
    rank: child.moveIn.rank,
    visits: child.visits,
    meanValue: child.visits > 0 ? child.valueSum / child.visits : 0,
  }));
  mctsLastReasoning.set(botIdx, {
    gameMode,
    timestamp: Date.now(),
    candidates: reasoning,
    chosen: sortedChildren.length > 0 ? sortedChildren[0].moveIn.id : null,
  });

  // Return the most-visited child of the root.
  // Most-visited (rather than highest-mean) is the standard recommendation for
  // imperfect-information MCTS — visit count reflects the algorithm's revealed
  // preference, integrating UCB1's accumulated confidence.
  if (sortedChildren.length === 0) return legalAtRoot[0];
  return sortedChildren[0].moveIn;
}

function simulateHand(state, myIdx, forcedMove) {
  // Back-compat: SS uses heuristicChoose as the simulator policy.
  return simulateHandWithPolicy(state, myIdx, forcedMove, heuristicChoose);
}

function simulateHandWithPolicy(state, myIdx, forcedMove, policy) {
  // Run the rest of the hand deterministically using `policy` for every seat
  // (forcedMove is played first when it's myIdx's turn). policy is a function
  // (botIdx, gameState) => card. SS Forecaster uses heuristicChoose; Whist
  // Forecaster uses whistTacticianChoose.
  let s = state;
  let didForce = false;
  let safety = 200;

  while (safety-- > 0) {
    // Resolve completed trick
    if (s.trick.plays.length === 4) {
      const winnerIdx = determineWinner(s.trick.plays, s.trick.leadSuit, s.trump.suit);
      const wonCards = s.trick.plays.map(p => p.card);
      // Append to completedTricks so policy bots called below can use memory.
      const newCompletedTricks = [...(s.completedTricks || []), {
        plays: s.trick.plays.map(p => ({ playerIdx: p.playerIdx, card: p.card })),
        leadSuit: s.trick.leadSuit,
        trumpSuit: s.trump.suit,
        winnerIdx,
      }];
      s = {
        ...s,
        players: s.players.map((p, i) => i === winnerIdx
          ? { ...p, wonCards: [...p.wonCards, ...wonCards] }
          : p),
        trick: { leadSuit: null, plays: [] },
        completedTricks: newCompletedTricks,
        currentPlayer: winnerIdx,
      };
      continue;
    }

    // Hand done
    if (s.players.every(p => p.hand.length === 0) && s.trick.plays.length === 0) break;
    if (s.players[s.currentPlayer].hand.length === 0) break;

    // Pick a card
    let card;
    if (!didForce && s.currentPlayer === myIdx && s.players[myIdx].hand.some(c => c.id === forcedMove.id)) {
      card = forcedMove;
      didForce = true;
    } else {
      card = policy(s.currentPlayer, s);
    }

    // Apply the play
    const newPlayers = s.players.map((p, i) =>
      i === s.currentPlayer ? { ...p, hand: p.hand.filter(c => c.id !== card.id) } : p
    );
    const newPlays = [...s.trick.plays, { playerIdx: s.currentPlayer, card }];
    const newLeadSuit = nextLeadSuit(s.trick.leadSuit, card);

    let newBreakStatus = { ...s.breakStatus };
    let newTrump = { ...s.trump };
    // SS-style emergent-trump logic. Hearts also has trump.suit === null but
    // uses { heartsBroken: false } for breakStatus — the strict `=== null` check
    // below USED to filter Hearts out incidentally (firstBrokenAt is undefined),
    // but that's a fragile accident. Explicit gameMode gate now (defensive).
    if (s.gameMode === 'sloppySeconds' && s.trump.suit === null && newPlays.length > 1 && card.suit !== newLeadSuit) {
      const brokenSuit = card.suit;
      if (newBreakStatus.firstBrokenAt === null) {
        newBreakStatus.firstBrokenAt = 'sim';
        newTrump.ineligible = brokenSuit;
      } else if (newBreakStatus.secondBrokenAt === null && brokenSuit !== newTrump.ineligible) {
        newBreakStatus.secondBrokenAt = 'sim';
        newTrump.suit = brokenSuit;
      }
    }

    s = {
      ...s,
      players: newPlayers,
      trick: { leadSuit: newLeadSuit, plays: newPlays },
      currentPlayer: (s.currentPlayer + 1) % 4,
      breakStatus: newBreakStatus,
      trump: newTrump,
    };
  }

  return s;
}

// Pure-JS single-hand simulator used by batched tournament runs (Run 1000).
// Bypasses React state entirely — runs ~30x faster than the render-loop path.
// Same scoring contract as the live game; result format matches handHistory.
function simulateOneHandPure(gameMode, strategies, applyFloor) {
  const gameRules = GAMES[gameMode] || GAMES.sloppySeconds;
  const handSize = gameRules.handSize;
  const deck = shuffle(makeDeck(gameMode));
  const hands = [[], [], [], []];
  for (let i = 0; i < handSize * 4; i++) hands[i % 4].push(deck[i]);
  const dealerIdx = Math.floor(Math.random() * 4);
  const dealerHandPreSort = [...hands[dealerIdx]];
  const players = hands.map((h, i) => ({
    name: `P${i}`,
    hand: sortHand(h),
    wonCards: [],
    gameScore: 0,
  }));
  const init = gameRules.initialHandState({ deck, hands, dealerHandPreSort, dealerIdx, players, handSize });
  let trump = init.trump;
  let breakStatus = init.breakStatus;
  let bids = null;
  if (gameRules.hasBiddingPhase) {
    const leader = (dealerIdx + 1) % 4;
    bids = [null, null, null, null];
    for (let i = 0; i < 4; i++) {
      const pi = (leader + i) % 4;
      // Pass current `bids` so the dealer (last bidder) gets hook-rule constraint.
      // Pass gameMode so pickBid routes to wizardBid* in Wizard mode (otherwise
      // it falls back to ohHellBid*, which silently mis-bids in Wizard).
      bids[pi] = pickBid(strategies[pi], pi, { players, trump, bids, gameMode });
    }
  }
  // Passing phase: registry-driven. Any game with `hasPassingPhase` plus a
  // `passChoose` function gets a random direction (left/right/across — 'none'
  // is one-of-four in real play but every-pass-counts mix in the simulator
  // reflects average-case influence on bot behavior).
  if (gameRules.hasPassingPhase && gameRules.passChoose) {
    const directions = ['left', 'right', 'across'];
    const direction = directions[Math.floor(Math.random() * 3)];
    const selections = [0, 1, 2, 3].map(i =>
      gameRules.passChoose(strategies[i], i, { players, passDirection: direction })
    );
    // Apply swap
    for (let i = 0; i < 4; i++) {
      const passed = selections[i];
      players[i].hand = players[i].hand.filter(c => !passed.some(p => p.id === c.id));
      const recv = passReceiverFor(i, direction);
      players[recv].hand = [...players[recv].hand, ...passed];
    }
    // Re-sort hands
    for (let i = 0; i < 4; i++) players[i].hand = sortHand(players[i].hand);
  }
  // First-trick leader, registry-driven. For Hearts this is the 2♣ holder
  // (after any pass swap); for other games it's dealer+1.
  let cp = firstLeaderFor(gameMode, { players, dealerIdx });
  const completedTricks = [];
  for (let t = 0; t < handSize; t++) {
    const trick = { leadSuit: null, plays: [] };
    for (let i = 0; i < 4; i++) {
      const pi = (cp + i) % 4;
      // Build gameState with completedTricks AND bids so memory-aware bots
      // (and Oh Hell bid-aware Forecaster scoring) get correct context.
      // Include gameMode and currentPlayer so Hearts lead-restriction works.
      const card = pickCard(strategies[pi], pi, {
        players, trick, trump, breakStatus, completedTricks, bids,
        currentPlayer: pi, gameMode,
      }, gameMode);
      players[pi].hand = players[pi].hand.filter(c => c.id !== card.id);
      trick.plays.push({ playerIdx: pi, card });
      // Use nextLeadSuit so Wizard's "lead fixes on first non-special" rule
      // is respected. For non-Wizard games (no specials), behaves identically
      // to the previous setter.
      trick.leadSuit = nextLeadSuit(trick.leadSuit, card);
      const upd = gameRules.onCardPlayed({ trump, breakStatus, handNumber: 1, plays: trick.plays, leadSuit: trick.leadSuit, card });
      trump = upd.trump;
      breakStatus = upd.breakStatus;
    }
    const w = determineWinner(trick.plays, trick.leadSuit, trump.suit);
    players[w].wonCards.push(...trick.plays.map(p => p.card));
    completedTricks.push({
      plays: trick.plays.map(p => ({ playerIdx: p.playerIdx, card: p.card })),
      leadSuit: trick.leadSuit,
      trumpSuit: trump.suit,
      winnerIdx: w,
    });
    cp = w;
  }
  const summary = gameRules.computeHandScores(players, gameRules.floorSupported && applyFloor, { bids });
  const handScores = summary.handScores;
  // Hand winner determination is game-aware. Most games: highest score wins.
  // Hearts (and any game with lowScoreWins): lowest score wins. A 0/0/0/0 is
  // possible (e.g., shoot-the-moon shooter and tied opponents); in those edge
  // cases there's no unique winner.
  let winner = null;
  if (gameRules.lowScoreWins) {
    const minScore = Math.min(...handScores);
    const tiedAtBottom = handScores.filter(s => s === minScore).length;
    winner = (tiedAtBottom === 1) ? handScores.indexOf(minScore) : null;
  } else {
    // Highest score wins. Some scoring systems credit 0 to mean "didn't score
    // anything" (Oh Hell missed bids, SS no-second-place hands) — there, an
    // all-zero hand has no real winner. Wizard's payoffs go negative, and the
    // least-bad miss IS a winner. The registry flag negativeScoresCanWin
    // separates these cases.
    const maxScore = Math.max(...handScores);
    const tiedAtTop = handScores.filter(s => s === maxScore).length;
    const validScore = gameRules.negativeScoresCanWin ? true : maxScore > 0;
    winner = (validScore && tiedAtTop === 1) ? handScores.indexOf(maxScore) : null;
  }
  return { handScores, winner };
}


function dealNewHand(prevState, gameMode = 'sloppySeconds') {
  const gameRules = GAMES[gameMode] || GAMES.sloppySeconds;
  const handSize = gameRules.handSize;
  const deck = shuffle(makeDeck(gameMode));
  const hands = [[], [], [], []];
  // Deal handSize cards per player (round-robin). Remaining cards stay undealt
  // and are accessible to initialHandState (used for Oh Hell trump indicator).
  for (let i = 0; i < handSize * 4; i++) hands[i % 4].push(deck[i]);
  const newDealer = prevState ? (prevState.dealerIndex + 1) % 4 : Math.floor(Math.random() * 4);
  // First-trick leader, registry-driven. Hearts: holder of 2♣. Others: dealer+1.
  const leader = firstLeaderFor(gameMode, { hands, dealerIdx: newDealer });
  // Capture pre-sort dealer hand for Whist (trump = dealer's last-dealt card).
  const dealerHandPreSort = [...hands[newDealer]];
  const players = (prevState?.players || [
    { name: 'You', gameScore: 0 },     // updated by useEffect when seat 0 is bot
    { name: BOT_NAMES[1], gameScore: 0 },
    { name: BOT_NAMES[2], gameScore: 0 },
    { name: BOT_NAMES[3], gameScore: 0 },
  ]).map((p, i) => ({
    ...p,
    hand: sortHand(hands[i]),
    wonCards: [],
  }));
  // Game-specific initial state (trump, break status, bids)
  const initial = gameRules.initialHandState({
    deck, hands, dealerHandPreSort, dealerIdx: newDealer, players, handSize,
  });
  // Phase resolution:
  //   • Games with bidding (Oh Hell) start in 'bidding'
  //   • Games with passing (Hearts) start in 'passing' — unless the rotation
  //     this hand says 'none' (every 4th hand), in which case skip straight to 'playing'
  //   • Otherwise straight to 'playing'
  const handNumber = prevState ? prevState.handNumber + 1 : 1;
  let startPhase;
  let passDirection = null;
  if (gameRules.hasBiddingPhase) {
    startPhase = 'bidding';
  } else if (gameRules.hasPassingPhase) {
    passDirection = gameRules.passDirectionForHand(handNumber);
    startPhase = passDirection === 'none' ? 'playing' : 'passing';
  } else {
    startPhase = 'playing';
  }
  return {
    phase: startPhase,
    handNumber,
    dealerIndex: newDealer,
    gameMode, // persisted on state so downstream consumers (pickBid, forbiddenHookBid, UI) can route correctly without separately threading gameMode from settings
    players,
    currentPlayer: leader,
    trick: { leadSuit: null, plays: [] },
    // Hand history: each entry is one completed trick. Populated by resolveTrick,
    // cleared on new hand deal. Used by computeTableMemory for void inference,
    // trump tracking, etc. Structured to be extensible for Hearts/Spades.
    completedTricks: [],
    lastTrick: null,
    trump: initial.trump,
    breakStatus: initial.breakStatus,
    bids: initial.bids,
    bidder: gameRules.hasBiddingPhase ? leader : null, // whose turn to bid
    // Passing-phase state. passSelections[i] is the array of 3 card objects
    // player i has committed to passing (null until they commit). Cleared after
    // the swap completes. passDirection is fixed for this hand.
    passSelections: gameRules.hasPassingPhase && passDirection !== 'none'
      ? [null, null, null, null]
      : null,
    passDirection,
    trickWinner: null,
    trickJustResolved: false,
    lastPlayedBy: {},
    message: startPhase === 'bidding'
      ? `Hand ${handNumber} — ${players[leader].name} bids first.`
      : startPhase === 'passing'
      ? `Hand ${handNumber} — pass 3 cards ${passDirection === 'left' ? 'left' : passDirection === 'right' ? 'right' : 'across'}.`
      : `Hand ${handNumber} — ${players[leader].name} leads.`,
    showSummary: false,
    summaryData: null,
  };
}

// =====================================================
// VISUAL COMPONENTS
// =====================================================

function PostHorn({ size = 28, className = '', muted = true }) {
  // Stylized muted post horn — the W.A.S.T.E. symbol
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" className={className} fill="none">
      {/* Horn bell */}
      <path
        d="M 12 32 Q 12 18 26 18 L 42 18 Q 56 18 56 30 L 56 36 Q 56 42 50 42 L 44 42 L 44 36 L 50 36 L 50 30 Q 50 24 42 24 L 26 24 Q 18 24 18 32 Q 18 40 26 40 L 32 40 L 32 46 L 26 46 Q 12 46 12 32 Z"
        fill="currentColor"
      />
      {/* Mute (the cross-bar that makes it muted) */}
      {muted && (
        <rect x="36" y="14" width="4" height="34" fill="currentColor" transform="rotate(35 38 31)" />
      )}
      {/* Mouthpiece */}
      <circle cx="14" cy="32" r="3" fill="currentColor" />
    </svg>
  );
}

function PlayingCard({ card, faceDown = false, onClick, disabled, highlighted, dimmed, size = 'md' }) {
  const dims = {
    sm: { w: 36, h: 50,  rank: 14, symBig: 18, corner: 3 },
    md: { w: 60, h: 84,  rank: 24, symBig: 32, corner: 4 },
    lg: { w: 72, h: 100, rank: 32, symBig: 42, corner: 5 },
    xl: { w: 88, h: 122, rank: 38, symBig: 52, corner: 6 },
  }[size];

  if (faceDown) {
    return (
      <div
        className="rounded-md border shrink-0"
        style={{
          width: dims.w, height: dims.h,
          background: 'linear-gradient(135deg, #131a2e 0%, #0a0e1a 100%)',
          borderColor: '#2a3550',
          boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
        }}
      >
        <div className="w-full h-full flex items-center justify-center" style={{ color: 'var(--t-gold)', opacity: 0.5 }}>
          <PostHorn size={Math.floor(dims.w * 0.45)} />
        </div>
      </div>
    );
  }

  const interactive = !!onClick && !disabled;
  const opacity = dimmed ? 0.35 : 1;
  const isWizard = card.suit === 'wizard';
  const isJester = card.suit === 'jester';

  // Wizard: deep purple field, gold star center, "W" corners.
  // Jester: pale cream field, muted slate diamond, "J" corners.
  // Their visual hierarchy mirrors their mechanical hierarchy.
  let background, color, borderColor, cornerLabel, centerSym, centerColor;
  if (isWizard) {
    background = 'linear-gradient(135deg, #2d1b4e 0%, #1a0f30 100%)';
    color = '#e9d27a';                // gold lettering on purple
    borderColor = highlighted ? 'var(--t-gold)' : '#5a3f8c';
    cornerLabel = 'W';
    centerSym = '★';
    centerColor = '#e9d27a';
  } else if (isJester) {
    background = 'linear-gradient(135deg, #efe7d4 0%, #ddd3bc 100%)';
    color = '#5e6275';                // muted slate on cream
    borderColor = highlighted ? 'var(--t-gold)' : '#bcb29b';
    cornerLabel = 'J';
    centerSym = '✦';
    centerColor = '#7a7f96';
  } else {
    background = '#f4ede0';
    color = IS_RED[card.suit] ? '#8b1a1a' : '#1a1a1a';
    borderColor = highlighted ? 'var(--t-gold)' : '#d8cfb8';
    cornerLabel = RANK_LABEL(card.rank);
    centerSym = SUIT_SYM[card.suit];
    centerColor = color;
  }

  const cornerStyle = {
    color,
    fontFamily: 'Outfit, sans-serif',
    fontSize: dims.rank,
    fontWeight: 700,
    lineHeight: 1,
    letterSpacing: '-0.02em',
  };

  return (
    <div
      onClick={interactive ? () => onClick(card) : undefined}
      className={`rounded-md border-2 shrink-0 transition-all duration-200 select-none relative ${interactive ? 'cursor-pointer hover:-translate-y-3 hover:shadow-2xl' : ''} ${highlighted ? 'ring-2' : ''}`}
      style={{
        width: dims.w, height: dims.h,
        background,
        borderColor,
        boxShadow: isWizard
          ? '0 2px 10px rgba(90,63,140,0.5), 0 0 18px rgba(233,210,122,0.18)'
          : '0 2px 6px rgba(0,0,0,0.35)',
        opacity,
        transform: highlighted ? 'translateY(-6px)' : 'translateY(0)',
      }}
    >
      {/* Big centered suit/special symbol */}
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <span style={{ fontSize: dims.symBig, color: centerColor, lineHeight: 1 }}>{centerSym}</span>
      </div>
      {/* Top-left corner: rank or W/J */}
      <div className="absolute" style={{ top: dims.corner, left: dims.corner + 2, ...cornerStyle }}>
        {cornerLabel}
      </div>
      {/* Bottom-right corner: rotated 180 */}
      <div className="absolute rotate-180" style={{ bottom: dims.corner, right: dims.corner + 2, ...cornerStyle }}>
        {cornerLabel}
      </div>
    </div>
  );
}

function MiniCard({ card, faded }) {
  const isWizard = card.suit === 'wizard';
  const isJester = card.suit === 'jester';
  let background, color, border;
  if (isWizard) {
    background = 'linear-gradient(135deg, #2d1b4e 0%, #1a0f30 100%)';
    color = '#e9d27a';
    border = '1px solid #5a3f8c';
  } else if (isJester) {
    background = 'linear-gradient(135deg, #efe7d4 0%, #ddd3bc 100%)';
    color = '#5e6275';
    border = '1px solid #bcb29b';
  } else {
    background = '#f4ede0';
    color = IS_RED[card.suit] ? '#8b1a1a' : '#1a1a1a';
    border = '1px solid #d8cfb8';
  }
  return (
    <div
      className="rounded shrink-0 relative"
      style={{
        width: 22, height: 30,
        background,
        border,
        boxShadow: '0 1px 2px rgba(0,0,0,0.4)',
        opacity: faded ? 0.45 : 1,
        marginLeft: -8,
      }}
    >
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none" style={{ color, fontFamily: 'Outfit, sans-serif' }}>
        <span style={{ fontSize: 11, fontWeight: 600 }}>{RANK_LABEL(card.rank, card.suit)}</span>
        <span style={{ fontSize: 11, marginTop: -1 }}>{SUIT_SYM[card.suit]}</span>
      </div>
    </div>
  );
}

// Bid status badge — for Oh Hell and Wizard. Shows current tricks vs bid with
// color coding for offensive play planning.
//
//   tricks  vs  bid
//   ────────────────
//   < bid       → "under" — neutral; player still chasing the bid
//   = bid       → "on-track" — gold; player is locked in if no more tricks
//   > bid       → "over" — red; player has busted (OH = 0, Wizard = −10/trick)
//   bid === 0   → special case: any trick taken at all = busted; "0 bid" badge
//                 reads dramatically when they're holding
//
// Variants: 'compact' (vertical W/E panels — minimal width) and 'wide' (N panel
// and seat-0 — room for "bid X · Y taken").
function BidBadge({ bid, tricks, variant = 'wide' }) {
  if (bid === null || bid === undefined) {
    // Bidding still in progress for this player
    return (
      <span className="text-[10px] uppercase tracking-widest italic" style={{
        color: 'var(--t-text-fade)',
        fontFamily: 'Outfit, sans-serif',
      }}>
        bidding…
      </span>
    );
  }
  const onTrack = tricks === bid;
  const over    = tricks > bid;
  const zeroBid = bid === 0;
  let color, bg, border;
  if (over) {
    color = '#e88';                    // red — busted
    bg = 'rgba(180, 50, 50, 0.18)';
    border = '1px solid rgba(180, 50, 50, 0.55)';
  } else if (onTrack) {
    color = 'var(--t-gold-bright)';    // gold — on bid
    bg = 'rgba(201, 169, 97, 0.18)';
    border = '1px solid rgba(201, 169, 97, 0.65)';
  } else {
    color = 'var(--t-text-muted)';     // dim — under
    bg = 'var(--t-border-soft)';
    border = '1px solid var(--t-border-mid)';
  }
  const compact = variant === 'compact';
  return (
    <span
      className="rounded inline-flex items-center"
      style={{
        background: bg,
        border,
        padding: compact ? '2px 5px' : '2px 7px',
        fontFamily: 'JetBrains Mono, monospace',
        fontSize: compact ? 11 : 12,
        fontWeight: 700,
        color,
        lineHeight: 1,
        whiteSpace: 'nowrap',
      }}
      title={over
        ? `OVER: bid ${bid}, took ${tricks}`
        : onTrack
          ? `On bid: ${tricks}/${bid}`
          : `Need ${bid - tricks} more (${tricks}/${bid})`}
    >
      {compact
        ? <>
            <span>{tricks}<span style={{ opacity: 0.5 }}>/</span>{bid}</span>
            {/* Tiny glyph for color-blind accessibility — the badge color is the
                primary signal but glyph backs it up at every width. */}
            {over && <span style={{ marginLeft: 3, opacity: 0.85, fontSize: 9 }}>⊕</span>}
            {onTrack && !zeroBid && <span style={{ marginLeft: 3, opacity: 0.85, fontSize: 9 }}>✓</span>}
            {zeroBid && tricks === 0 && <span style={{ marginLeft: 3, opacity: 0.85, fontSize: 9 }}>○</span>}
          </>
        : <>
            <span style={{ opacity: 0.6, fontWeight: 500, marginRight: 4, fontSize: compact ? 9 : 10, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
              bid
            </span>
            <span>{tricks}<span style={{ opacity: 0.5 }}>/</span>{bid}</span>
            {over && <span style={{ marginLeft: 4, opacity: 0.85 }}>⊕</span>}
            {onTrack && !zeroBid && <span style={{ marginLeft: 4, opacity: 0.85 }}>✓</span>}
            {zeroBid && tricks === 0 && <span style={{ marginLeft: 4, opacity: 0.85 }}>○</span>}
          </>
      }
    </span>
  );
}

function BotPanel({ player, isActive, isDealer, seat = 'top', strategy, showHand, seatLabel, speech, bid, tricks, hasBidding }) {
  const sortedHand = showHand ? sortHand(player.hand) : [];
  const isVerticalSeat = seat === 'left' || seat === 'right';
  // Speech freshness check — hide once stale, so the bubble fades naturally
  // even between this bot's own plays. Threshold matches a comfortable read.
  const SPEECH_TTL_MS = 4000;
  const speechFresh = speech && (Date.now() - speech.at) < SPEECH_TTL_MS ? speech : null;

  if (isVerticalSeat) {
    // Vertical layout — content in column-stack, aspect ratio inverse-mirror of N panel.
    // Width ~130px (parent-set), height 380. Aspect ratio matches N (380 × 130).
    return (
      <div
        className="rounded-xl transition-all duration-300 backdrop-blur-sm flex flex-col"
        style={{
          background: isActive ? 'var(--t-border-soft)' : 'var(--t-panel)',
          border: '1px solid',
          borderColor: isActive ? 'var(--t-gold)' : 'var(--t-border-mid)',
          boxShadow: isActive
            ? '0 0 22px rgba(201, 169, 97, 0.32), 0 4px 12px rgba(0,0,0,0.4)'
            : '0 4px 12px rgba(0,0,0,0.3)',
          padding: '0.8rem 0.7rem',
          height: 380,
        }}
      >
        {/* Header: seat label + score on top row */}
        <div className="flex items-center justify-between mb-2">
          {seatLabel && (
            <span className="text-[11px] uppercase tracking-[0.18em] font-semibold leading-none rounded shrink-0" style={{
              color: 'var(--t-gold-bright)',
              background: 'var(--t-border-soft)',
              border: '1px solid rgba(201,169,97,0.45)',
              fontFamily: 'Outfit, sans-serif',
              padding: '2px 5px',
            }}>
              {seatLabel}
            </span>
          )}
          <div className="text-2xl font-light leading-none" style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif' }}>
            {player.gameScore}
          </div>
        </div>
        {/* Player name */}
        <div
          className="text-lg leading-tight mb-1.5 break-words"
          style={{
            color: isActive ? 'var(--t-text)' : 'var(--t-text-3)',
            fontFamily: 'Cormorant Garamond, serif',
            fontStyle: 'italic',
            lineHeight: 1.1,
          }}
        >
          {player.name}
        </div>
        {/* Strategy + dealer + active badges */}
        <div className="flex items-center gap-1.5 mb-2 flex-wrap">
          {strategy && BOT_STRATEGIES[strategy] && (
            <span className="text-[10px] uppercase tracking-widest rounded" style={{
              color: 'var(--t-gold-mid)',
              background: 'var(--t-border-soft)',
              border: '1px solid var(--t-border-mid)',
              fontFamily: 'Outfit, sans-serif',
              padding: '2px 5px',
              fontWeight: 600,
            }}>
              {BOT_STRATEGIES[strategy].short}
            </span>
          )}
          {isDealer && (
            <span className="text-[11px] uppercase tracking-widest font-semibold" style={{ color: 'var(--t-text-dim)' }}>
              D
            </span>
          )}
          {isActive && (
            <span className="text-[11px] leading-none animate-pulse" style={{ color: 'var(--t-gold-mid)', fontFamily: 'Outfit, sans-serif' }}>
              ◆
            </span>
          )}
        </div>
        {/* Bid badge — Oh Hell / Wizard. Glanceable: gold=on track, red=over,
            dim=under. Shows what opponents are aiming for so the player can
            play offensively (force overshoots, deny under-target tricks). */}
        {hasBidding && (
          <div className="mb-1.5">
            <BidBadge bid={bid} tricks={tricks} variant="compact" />
          </div>
        )}
        {/* Speech bubble — short italic line, hidden when stale or absent.
            Reserves vertical space so cards don't jump on appearance/disappearance. */}
        <div
          className="text-[12px] leading-tight mb-1.5"
          style={{
            fontFamily: 'Cormorant Garamond, serif',
            fontStyle: 'italic',
            color: 'var(--t-text-2)',
            minHeight: '1.4em',
            opacity: speechFresh ? 1 : 0,
            transition: 'opacity 0.4s ease-out',
          }}
        >
          {speechFresh ? `“${speechFresh.text}”` : '\u00A0'}
        </div>
        {/* Cards or card-back stack — fills remaining height */}
        {showHand ? (
          <div className="flex flex-col items-center gap-0.5 flex-1 overflow-hidden">
            {sortedHand.slice(0, 13).map(card => (
              <MiniCard key={card.id} card={card} />
            ))}
            {sortedHand.length === 0 && (
              <span className="text-[12px] uppercase tracking-widest" style={{ color: 'var(--t-text-fade)' }}>played out</span>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center flex-1">
            <div className="flex flex-col items-center" style={{ marginTop: 4 }}>
              {Array.from({ length: Math.min(player.hand.length, 13) }).map((_, i) => (
                <div key={i} style={{
                  width: 70, height: 10, marginTop: i === 0 ? 0 : -2.5,
                  background: 'linear-gradient(135deg, #131a2e, #0a0e1a)',
                  border: '1px solid #2a3550', borderRadius: 1.5,
                }} />
              ))}
            </div>
            <span className="text-[13px] mt-1.5" style={{ color: 'var(--t-text-dim)', fontFamily: 'JetBrains Mono, monospace' }}>
              {player.hand.length}
            </span>
            {isActive && (
              <span className="text-[10px] uppercase tracking-widest animate-pulse mt-auto" style={{ color: 'var(--t-gold-mid)' }}>
                playing…
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  // Horizontal layout — top seat (N) and mobile fallback. h-full fills the
  // parent container (which fixes height for desktop N seat).
  return (
    <div
      className="rounded-xl transition-all duration-300 backdrop-blur-sm h-full flex flex-col"
      style={{
        background: isActive ? 'var(--t-border-soft)' : 'var(--t-panel)',
        border: '1px solid',
        borderColor: isActive ? 'var(--t-gold)' : 'var(--t-border-mid)',
        boxShadow: isActive
          ? '0 0 22px rgba(201, 169, 97, 0.32), 0 4px 12px rgba(0,0,0,0.4)'
          : '0 4px 12px rgba(0,0,0,0.3)',
        padding: '0.7rem 1rem',
      }}
    >
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-1.5 min-w-0">
          {seatLabel && (
            <span className="text-[11px] uppercase tracking-[0.18em] font-semibold leading-none rounded shrink-0" style={{
              color: 'var(--t-gold-bright)',
              background: 'var(--t-border-soft)',
              border: '1px solid rgba(201,169,97,0.45)',
              fontFamily: 'Outfit, sans-serif',
              padding: '2px 5px',
            }}>
              {seatLabel}
            </span>
          )}
          <div
            className="text-2xl leading-tight truncate"
            style={{
              color: isActive ? 'var(--t-text)' : 'var(--t-text-3)',
              fontFamily: 'Cormorant Garamond, serif',
              fontStyle: 'italic',
            }}
          >
            {player.name}
          </div>
          {strategy && BOT_STRATEGIES[strategy] && (
            <span className="text-[11px] uppercase tracking-widest rounded" style={{
              color: 'var(--t-gold-mid)',
              background: 'var(--t-border-soft)',
              border: '1px solid var(--t-border-mid)',
              fontFamily: 'Outfit, sans-serif',
              padding: '2px 6px',
              fontWeight: 600,
            }}>
              {BOT_STRATEGIES[strategy].short}
            </span>
          )}
          {isDealer && (
            <span className="text-[11px] uppercase tracking-widest font-semibold" style={{ color: 'var(--t-text-dim)' }}>
              D
            </span>
          )}
          {hasBidding && (
            <BidBadge bid={bid} tricks={tricks} variant="wide" />
          )}
        </div>
        <div className="text-2xl font-light leading-none" style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif' }}>
          {player.gameScore}
        </div>
      </div>
      {/* Speech bubble — only renders when fresh. Horizontal panel is height-
          constrained (130px) so we collapse the reservation when silent. */}
      {speechFresh && (
        <div
          className="text-[12px] leading-tight"
          style={{
            fontFamily: 'Cormorant Garamond, serif',
            fontStyle: 'italic',
            color: 'var(--t-text-2)',
            marginTop: 2,
            opacity: 1,
            transition: 'opacity 0.4s ease-out',
          }}
        >
          {`“${speechFresh.text}”`}
        </div>
      )}
      {showHand ? (
        <div className="flex items-center mt-2 flex-1" style={{ paddingLeft: 7 }}>
          {sortedHand.map(card => (
            <MiniCard key={card.id} card={card} />
          ))}
          {sortedHand.length === 0 && (
            <span className="text-[12px] uppercase tracking-widest" style={{ color: 'var(--t-text-fade)' }}>played out</span>
          )}
          {isActive && (
            <span className="text-[11px] uppercase tracking-widest ml-auto animate-pulse" style={{ color: 'var(--t-gold-mid)' }}>
              playing…
            </span>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-2 mt-3 flex-1">
          <div className="flex">
            {Array.from({ length: Math.min(player.hand.length, 13) }).map((_, i) => (
              <div key={i} style={{
                width: 14, height: 50, marginLeft: i === 0 ? 0 : -4,
                background: 'linear-gradient(135deg, #131a2e, #0a0e1a)',
                border: '1px solid #2a3550', borderRadius: 2,
              }} />
            ))}
          </div>
          <span className="text-[13px] ml-1" style={{ color: 'var(--t-text-dim)', fontFamily: 'JetBrains Mono, monospace' }}>
            {player.hand.length}
          </span>
          {isActive && (
            <span className="text-[11px] uppercase tracking-widest ml-auto animate-pulse" style={{ color: 'var(--t-gold-mid)' }}>
              playing…
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function TrickArea({ plays, players, leadSuit, justResolved, winnerIdx, trumpSuit, lastTrick }) {
  // Player 0 (you) = bottom, 1 = left, 2 = top, 3 = right
  const seatPosition = ['bottom', 'left', 'top', 'right'];
  const leadPlayerIdx = plays.length > 0 ? plays[0].playerIdx : null;

  return (
    <div className="relative w-full h-full">
      {plays.map((play, i) => {
        const pos = seatPosition[play.playerIdx];
        const style = {
          bottom: { left: '50%', bottom: 12, transform: 'translateX(-50%)' },
          top: { left: '50%', top: 12, transform: 'translateX(-50%)' },
          left: { left: 12, top: '50%', transform: 'translateY(-50%)' },
          right: { right: 12, top: '50%', transform: 'translateY(-50%)' },
        }[pos];
        const isWinner = justResolved && winnerIdx === play.playerIdx;
        const isLead = play.playerIdx === leadPlayerIdx;
        const isTrumpCard = trumpSuit && play.card.suit === trumpSuit;

        return (
          <div key={i} className="absolute transition-all duration-500" style={style}>
            <div className="relative">
              {/* Winner glow halo */}
              {isWinner && (
                <div className="absolute inset-0 rounded-md pointer-events-none" style={{
                  boxShadow: '0 0 0 3px var(--t-gold), 0 0 36px 14px var(--t-border-strong)',
                  animation: 'pulse 1.4s ease-in-out infinite',
                }} />
              )}
              <PlayingCard card={play.card} size="lg" highlighted={isWinner} />
            </div>
            <div className="text-center mt-1.5" style={{ fontFamily: 'Outfit, sans-serif' }}>
              {!justResolved && isLead && (
                <div className="text-xs uppercase tracking-widest font-semibold" style={{ color: 'var(--t-gold-bright)', letterSpacing: '0.18em' }}>
                  led
                </div>
              )}
              {!justResolved && isTrumpCard && !isLead && (
                <div className="text-xs uppercase tracking-widest font-semibold" style={{ color: 'var(--t-gold-bright)', letterSpacing: '0.18em' }}>
                  trump
                </div>
              )}
              {justResolved && isWinner && (
                <div className="text-xs uppercase tracking-widest font-semibold" style={{ color: 'var(--t-gold-bright)', letterSpacing: '0.18em' }}>
                  wins
                </div>
              )}
            </div>
          </div>
        );
      })}

      {plays.length === 0 && lastTrick && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 pointer-events-none">
          <div className="text-[11px] uppercase tracking-[0.25em]" style={{ color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif' }}>
            previous trick
          </div>
          <div className="flex items-end gap-2">
            {lastTrick.plays.map((p, i) => {
              const isWinner = p.playerIdx === lastTrick.winnerIdx;
              return (
                <div key={i} className="flex flex-col items-center gap-1" style={{ opacity: isWinner ? 1 : 0.55 }}>
                  <PlayingCard card={p.card} size="sm" highlighted={isWinner} />
                  <div className="text-[10px] uppercase tracking-wider" style={{
                    color: isWinner ? 'var(--t-gold-bright)' : 'var(--t-text-fade)',
                    fontFamily: 'Outfit, sans-serif',
                    fontWeight: isWinner ? 700 : 500,
                  }}>
                    {players[p.playerIdx].name.slice(0, 4)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {plays.length === 0 && !lastTrick && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <PostHorn size={180} className="opacity-[0.07]" />
        </div>
      )}
    </div>
  );
}

// TricksBoard — used in Whist, Oh Hell, and Wizard. Shows tricks won per
// player, trump suit, and (for bidding games) bid vs taken. Sibling of
// ScoreBoard which remains the SS-specific per-suit-captures table.
function TricksBoard({ players, trump, bids, gameMode }) {
  // Bid-aware games: Oh Hell and Wizard. Whist has no bids but shares the
  // tricks-board UI.
  const hasBidding = gameMode === 'ohHell' || gameMode === 'wizard';
  const flipped = trump.flippedCard;
  // Table-level bid summary: in Oh Hell/Wizard, sum(bids) vs handSize tells you
  // about the table's tension. <handSize → someone WILL overshoot (an extra
  // trick must land somewhere). >handSize → someone WILL undershoot. =handSize
  // → all bids could theoretically hit (impossible in Oh Hell due to hook rule,
  // possible in Wizard). The label helps frame offensive play.
  //
  // Source the per-game handSize from the registry rather than computing it
  // from player[0]'s hand+tricks — the player-derived form is wrong mid-trick
  // (after seat 0 plays but before others do, hand.length drops without
  // wonCards.length / 4 updating to compensate, giving handSize off-by-one).
  const allBidded = bids && bids.every(b => b !== null && b !== undefined);
  const handSize = (GAMES[gameMode] || GAMES.ohHell).handSize;
  const bidSum = allBidded ? bids.reduce((a, b) => a + b, 0) : null;
  const bidTension = bidSum === null ? null
    : bidSum === handSize ? { label: 'all bids could hit', color: 'var(--t-text-muted)' }
    : bidSum < handSize    ? { label: `${handSize - bidSum} extra trick${handSize - bidSum === 1 ? '' : 's'} unclaimed`, color: 'var(--t-gold-mid)' }
    :                        { label: `${bidSum - handSize} too many — someone must undershoot`, color: '#e88' };
  return (
    <div className="rounded-xl p-2" style={{
      background: 'var(--t-panel)',
      border: '1px solid rgba(201,169,97,0.28)',
      boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
    }}>
      <div className="flex items-baseline justify-between mb-1 pb-1 border-b" style={{ borderColor: 'var(--t-border-mid)' }}>
        <div className="text-xs uppercase tracking-widest font-semibold" style={{
          color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif',
          letterSpacing: '0.18em',
        }}>
          tricks
        </div>
        <div className="text-xs flex items-center gap-1.5" style={{ fontFamily: 'Outfit, sans-serif' }}>
          <span className="uppercase tracking-widest" style={{ color: 'var(--t-text-muted)', letterSpacing: '0.14em' }}>trump</span>
          <span className="leading-none" style={{
            fontSize: '1.4rem',
            color: trump.suit && IS_RED[trump.suit] ? 'var(--t-red)' : 'var(--t-gold-bright)',
          }}>
            {trump.suit ? SUIT_SYM[trump.suit] : '—'}
          </span>
          {flipped && (
            <span className="text-[10px]" style={{
              color: 'var(--t-text-fade)',
              fontFamily: 'JetBrains Mono, monospace',
            }}>
              {flipped.suit === 'wizard'
                ? '(W → dealer pick)'
                : flipped.suit === 'jester'
                  ? '(J → no trump)'
                  : `(${RANK_LABEL(flipped.rank, flipped.suit)})`}
            </span>
          )}
        </div>
      </div>
      {/* Bid tension — table-level summary of bid arithmetic. Tells the player
          what the math forces (overshoot or undershoot must happen). */}
      {hasBidding && bidTension && (
        <div className="text-[10px] italic mb-1 px-1" style={{
          color: bidTension.color,
          fontFamily: 'Cormorant Garamond, serif',
          letterSpacing: '0.02em',
        }}>
          bids total {bidSum} of {handSize} · {bidTension.label}
        </div>
      )}
      <div className="space-y-1">
        {players.map((p, i) => {
          const tricks = Math.floor(p.wonCards.length / 4);
          const bid = bids ? bids[i] : null;
          // For Oh Hell: highlight if currently meeting bid
          const onTrack = hasBidding && bid !== null && tricks === bid;
          const overshot = hasBidding && bid !== null && tricks > bid;
          return (
            <div key={i} className="flex items-center justify-between py-0.5 px-1 rounded">
              <div className="flex items-baseline gap-2">
                <span className="text-sm" style={{
                  fontFamily: 'Cormorant Garamond, serif',
                  fontStyle: 'italic',
                  color: i === 0 ? 'var(--t-text)' : 'var(--t-text-3)',
                }}>
                  {p.name}
                </span>
                {hasBidding && bid !== null && (
                  <span className="text-[10px] uppercase tracking-widest" style={{
                    color: overshot ? 'var(--t-red)' : onTrack ? 'var(--t-gold-bright)' : 'var(--t-text-muted)',
                    fontFamily: 'Outfit, sans-serif',
                  }}>
                    bid {bid}
                  </span>
                )}
                {hasBidding && bid === null && (
                  <span className="text-[10px] uppercase tracking-widest italic" style={{ color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif' }}>
                    bidding…
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-2" style={{ fontFamily: 'JetBrains Mono, monospace' }}>
                <span style={{
                  fontSize: '1.1rem',
                  color: overshot ? 'var(--t-red)' : onTrack ? 'var(--t-gold-bright)' : 'var(--t-text)',
                  fontWeight: 700,
                }}>
                  {tricks}
                </span>
                <span className="text-xs" style={{ color: 'var(--t-text-fade)' }}>
                  trick{tricks === 1 ? '' : 's'}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Hearts running scoreboard — shows hearts taken (1pt each), queen of spades
// status (13pt), and total points-so-far this hand per player. In Hearts the
// only number that matters mid-hand is points taken, not tricks won. Includes
// a tiny shoot-the-moon indicator when one player is on track for all 26.
function HeartsRunningBoard({ players }) {
  // For each player, compute hearts taken, whether they have Q♠, and total points.
  const stats = players.map(p => {
    let hearts = 0;
    let hasQueen = false;
    for (const c of p.wonCards) {
      if (c.suit === 'hearts') hearts++;
      else if (c.suit === 'spades' && c.rank === 12) hasQueen = true;
    }
    return { hearts, hasQueen, points: hearts + (hasQueen ? 13 : 0) };
  });
  // Shoot-the-moon watch: if all 13 hearts AND the Q♠ are accounted for and
  // concentrated in one player, that player is shooting.
  const totalCapturedPoints = stats.reduce((s, x) => s + x.points, 0);
  const concentrator = totalCapturedPoints > 0
    ? stats.findIndex(s => s.points === totalCapturedPoints)
    : -1;
  const possibleMoon = totalCapturedPoints >= 13 && concentrator >= 0;

  return (
    <div className="rounded-xl p-2" style={{
      background: 'var(--t-panel)',
      border: '1px solid rgba(201,169,97,0.28)',
      boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
    }}>
      <div className="flex items-baseline justify-between mb-1 pb-1 border-b" style={{ borderColor: 'var(--t-border-mid)' }}>
        <div className="text-xs uppercase tracking-widest font-semibold" style={{
          color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif',
          letterSpacing: '0.18em',
        }}>
          points this hand
        </div>
        <div className="text-[10px] uppercase tracking-widest" style={{
          color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif',
        }}>
          lower wins
        </div>
      </div>
      <div className="space-y-1">
        {players.map((p, i) => {
          const s = stats[i];
          return (
            <div key={i} className="flex items-center justify-between py-0.5 px-1 rounded">
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="text-sm truncate" style={{
                  fontFamily: 'Cormorant Garamond, serif',
                  fontStyle: 'italic',
                  color: i === 0 ? 'var(--t-text)' : 'var(--t-text-3)',
                }}>
                  {p.name}
                </span>
                {/* Hearts taken icon + count */}
                {s.hearts > 0 && (
                  <span className="text-[10px] flex items-baseline gap-0.5" style={{
                    color: 'var(--t-red)', fontFamily: 'JetBrains Mono, monospace',
                  }}>
                    <span style={{ fontSize: '0.85rem' }}>♥</span>
                    {s.hearts}
                  </span>
                )}
                {/* Q♠ caught */}
                {s.hasQueen && (
                  <span className="text-[10px]" style={{
                    color: 'var(--t-red)', fontFamily: 'JetBrains Mono, monospace',
                    fontWeight: 700,
                  }}>
                    ♠Q
                  </span>
                )}
              </div>
              <div className="flex items-baseline gap-2" style={{ fontFamily: 'JetBrains Mono, monospace' }}>
                <span style={{
                  fontSize: '1.1rem',
                  color: s.points === 0 ? 'var(--t-gold-bright)' : s.points >= 13 ? 'var(--t-red)' : 'var(--t-text)',
                  fontWeight: 700,
                }}>
                  {s.points}
                </span>
                <span className="text-xs" style={{ color: 'var(--t-text-fade)' }}>
                  pt{s.points === 1 ? '' : 's'}
                </span>
              </div>
            </div>
          );
        })}
      </div>
      {possibleMoon && stats[concentrator].points >= 20 && (
        <div className="mt-1.5 pt-1.5 border-t text-center text-[10px] uppercase tracking-widest" style={{
          color: 'var(--t-gold-mid)', fontFamily: 'Outfit, sans-serif',
          letterSpacing: '0.18em', borderColor: 'var(--t-border-soft)',
        }}>
          ✦ {players[concentrator].name} could shoot the moon
        </div>
      )}
    </div>
  );
}

function ScoreBoard({ players, trump }) {
  return (
    <div className="rounded-xl p-2" style={{
      background: 'var(--t-panel)',
      border: '1px solid rgba(201,169,97,0.28)',
      boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
    }}>
      <div className="text-xs uppercase tracking-widest mb-1 pb-1 border-b font-semibold" style={{
        color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif',
        borderColor: 'var(--t-border-mid)',
        letterSpacing: '0.18em',
      }}>
        suit standings
      </div>
      {/* Header row with player names */}
      <div className="grid grid-cols-[32px_1fr_1fr_1fr_1fr] gap-1 mb-1 px-0.5">
        <div></div>
        {players.map((p, i) => (
          <div key={i} className="text-xs uppercase tracking-wider text-center font-bold" style={{
            color: i === 0 ? 'var(--t-text)' : 'var(--t-text-3)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.12em',
          }}>
            {p.name.slice(0, 4)}
          </div>
        ))}
      </div>
      <div className="space-y-0">
        {SUITS.map(suit => {
          const scores = players.map((p, i) => ({ idx: i, name: p.name, pts: pointsInSuit(p.wonCards, suit) }));
          const max = Math.max(...scores.map(s => s.pts));
          const uniq = [...new Set(scores.map(s => s.pts))].sort((a, b) => b - a);
          const second = uniq[1];
          const isTrump = trump.suit === suit;
          const isOut = trump.ineligible === suit;
          return (
            <div key={suit} className="grid grid-cols-[32px_1fr_1fr_1fr_1fr] gap-1 items-center py-0.5 px-0.5 rounded"
                 style={{ background: isTrump ? 'var(--t-border-soft)' : 'transparent' }}>
              <div className="flex items-center gap-0.5">
                <span className="leading-none" style={{
                  fontSize: '1.7rem',
                  color: IS_RED[suit] ? 'var(--t-red)' : isTrump ? 'var(--t-gold-bright)' : 'var(--t-text)',
                  opacity: isOut ? 0.4 : 1,
                  textShadow: '0 1px 2px rgba(0,0,0,0.4)',
                }}>
                  {SUIT_SYM[suit]}
                </span>
                {isTrump && <span className="text-[10px] font-bold leading-none" style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif' }}>T</span>}
                {isOut && <span className="text-[10px] leading-none" style={{ color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif' }}>×</span>}
              </div>
              {scores.map(s => {
                const isFirst = s.pts === max && max > 0;
                const isSecond = second !== undefined && s.pts === second;
                return (
                  <div key={s.idx} className="text-center" style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '1.4rem', lineHeight: 1.05 }}>
                    <span style={{
                      color: isSecond ? 'var(--t-gold-bright)' : isFirst ? 'var(--t-red)' : 'var(--t-text)',
                      fontWeight: isSecond ? 800 : isFirst ? 700 : 600,
                      opacity: s.pts === 0 ? 0.42 : 1,
                    }}>
                      {s.pts}
                    </span>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// SUIT PULSE — bar chart showing how many of each suit's 104 points are still in play
// (in players' hands + current unresolved trick) vs already locked into trick winners.
// As the hand progresses, bars shrink: bigger bar = bigger remaining opportunity.
function SuitPulse({ players, trickPlays }) {
  const TOTAL_PER_SUIT = 104; // 2+3+...+14
  return (
    <div className="rounded-xl p-2 mt-2" style={{
      background: 'var(--t-panel)',
      border: '1px solid var(--t-border-mid)',
      boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
    }}>
      <div className="text-xs uppercase tracking-widest mb-1.5 pb-1 border-b font-semibold" style={{
        color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif',
        borderColor: 'var(--t-border-mid)',
        letterSpacing: '0.18em',
      }}>
        suit pulse
      </div>
      <div className="space-y-1.5">
        {SUITS.map(suit => {
          const inHands = players.reduce((sum, p) =>
            sum + p.hand.filter(c => c.suit === suit).reduce((s, c) => s + c.rank, 0), 0);
          const inTrick = (trickPlays || []).filter(p => p.card.suit === suit).reduce((s, p) => s + p.card.rank, 0);
          const alive = inHands + inTrick;
          const fillPct = (alive / TOTAL_PER_SUIT) * 100;
          return (
            <div key={suit} className="flex items-center gap-2" style={{ paddingRight: 8 }}>
              <span className="leading-none text-center" style={{
                fontSize: '1.2rem',
                color: IS_RED[suit] ? 'var(--t-red)' : 'var(--t-text)',
                width: 18,
                opacity: alive === 0 ? 0.35 : 1,
              }}>
                {SUIT_SYM[suit]}
              </span>
              <div className="flex-1 h-2.5 rounded-full overflow-hidden" style={{
                background: 'var(--t-border-soft)',
              }}>
                <div className="h-full rounded-full transition-all duration-300" style={{
                  width: `${fillPct}%`,
                  background: alive === 0
                    ? 'transparent'
                    : `linear-gradient(90deg, var(--t-gold-mid), var(--t-gold-bright))`,
                  boxShadow: alive > 0 ? '0 0 6px var(--t-border-strong)' : 'none',
                }} />
              </div>
              <div className="text-right" style={{
                fontFamily: 'JetBrains Mono, monospace',
                fontSize: '0.78rem',
                color: alive === 0 ? 'var(--t-text-fade)' : 'var(--t-text-2)',
                width: 42,
                lineHeight: 1.05,
              }}>
                <span style={{ fontWeight: 600 }}>{alive}</span>
                <span style={{ color: 'var(--t-text-fade)', fontSize: '0.7rem' }}>/{TOTAL_PER_SUIT}</span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-2 pt-1.5 border-t text-[10px] uppercase tracking-[0.2em] italic"
           style={{ color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif', borderColor: 'var(--t-border-soft)' }}>
        points still up for grabs
      </div>
    </div>
  );
}

// Tournament summary modal — shown after a tournament completes naturally.
// Receives two histories:
//   thisRunHistory  — just this tournament's `target` hands
//   cumulativeHistory — all hands across consecutive runs sharing the same
//                       seat strategies (for back-to-back N=200 → 400 → 600
//                       sample-size drives without losing data)
function TournamentSummary({ thisRunHistory, cumulativeHistory, players, strategies, target, gameMode, onClose, onRunAgain }) {
  // Compute stats for any history slice
  function statsFor(history) {
    const N = history.length;
    const wins = [0, 0, 0, 0];          // strict: only unique winner per hand
    const sharedBest = [0, 0, 0, 0];    // shared credit: every tied-at-best player counts
    const sharedWorst = [0, 0, 0, 0];   // shared credit: every tied-at-worst player counts
    const totals = [0, 0, 0, 0];
    // maxes starts at -Infinity so games with negative scoring (Wizard) report
    // the actual best hand. If history is empty, "max" renders as -∞ — caller
    // handles that case below.
    const maxes = [-Infinity, -Infinity, -Infinity, -Infinity];
    const zeros = [0, 0, 0, 0];
    const cur = [0, 0, 0, 0];
    const longest = [0, 0, 0, 0];
    let tiedHands = 0;
    const lowScoreWins = !!GAMES[gameMode]?.lowScoreWins;
    for (const h of history) {
      for (let i = 0; i < 4; i++) {
        totals[i] += h.scores[i];
        if (h.scores[i] > maxes[i]) maxes[i] = h.scores[i];
        if (h.scores[i] === 0) zeros[i]++;
        if (i === h.winner) {
          cur[i]++;
          if (cur[i] > longest[i]) longest[i] = cur[i];
        } else {
          cur[i] = 0;
        }
      }
      if (h.winner === null || h.winner === undefined) tiedHands++;
      else wins[h.winner]++;
      // Shared-credit metrics: every player tied at the "best" score gets credit;
      // same for the "worst." Useful for low-score-wins games (Hearts) where
      // many hands have multiple players tied at the lowest score.
      const lo = Math.min(...h.scores);
      const hi = Math.max(...h.scores);
      const bestVal = lowScoreWins ? lo : hi;
      const worstVal = lowScoreWins ? hi : lo;
      for (let i = 0; i < 4; i++) {
        if (h.scores[i] === bestVal) sharedBest[i]++;
        if (h.scores[i] === worstVal && bestVal !== worstVal) sharedWorst[i]++;
      }
    }
    const means = totals.map(t => N > 0 ? t / N : 0);
    const allScores = [[], [], [], []];
    for (const h of history) for (let i = 0; i < 4; i++) allScores[i].push(h.scores[i]);
    const medians = allScores.map(s => {
      if (s.length === 0) return 0;
      const sorted = [...s].sort((a, b) => a - b);
      return sorted[Math.floor(sorted.length / 2)];
    });
    return { N, wins, sharedBest, sharedWorst, means, medians, maxes, zeros, longest, tiedHands };
  }

  const cum = statsFor(cumulativeHistory);
  const thisRun = statsFor(thisRunHistory);

  // Use cumulative as the headline if it's bigger (multiple runs accrued).
  // Otherwise everything is just "this run."
  const showingCumulative = cum.N > thisRun.N;
  const primary = showingCumulative ? cum : thisRun;

  // Champion determination is game-aware. For low-score-wins games (Hearts),
  // many hands tie at the lowest score (0/0/13/13 etc), so the strict `wins`
  // count under-represents performance. Use `sharedBest` instead — every player
  // tied at the best score gets credit. For ultimate tiebreaks use avg points
  // (lower = better in Hearts, doesn't apply otherwise).
  const lowScoreWins = !!GAMES[gameMode]?.lowScoreWins;
  const championMetric = lowScoreWins ? primary.sharedBest : primary.wins;
  const maxWins = Math.max(...championMetric);
  const champCandidates = championMetric
    .map((w, i) => ({ w, i }))
    .filter(x => x.w === maxWins);
  // Final tiebreak in Hearts: lowest avg points wins; in others: just pick first.
  const champIdx = lowScoreWins && champCandidates.length > 1
    ? champCandidates.sort((a, b) => primary.means[a.i] - primary.means[b.i])[0].i
    : championMetric.indexOf(maxWins);
  // A "tied champion" message fires only when the metric AND the tiebreak agree.
  const champTied = champCandidates.length > 1 &&
    (!lowScoreWins || champCandidates.every(x => primary.means[x.i] === primary.means[champIdx]));
  const numRuns = Math.ceil(cum.N / target);  // approximate; assumes target was constant

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto"
         style={{ background: 'var(--t-modal-backdrop)' }}>
      <div className="rounded-lg w-full my-auto" style={{
        maxWidth: 760,
        background: 'var(--t-modal-bg)',
        border: '1px solid var(--t-gold)',
        boxShadow: '0 0 80px var(--t-border-strong), 0 0 30px var(--t-border-mid)',
      }}>
        <div className="px-8 pt-6 pb-6">

          {/* Header */}
          <div className="flex items-center gap-3 mb-3 pb-4 border-b" style={{ borderColor: 'var(--t-border-mid)' }}>
            <PostHorn size={36} muted={true} />
            <div className="flex-1">
              <div className="text-xs uppercase tracking-widest font-semibold" style={{
                color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.22em',
              }}>
                tournament complete
              </div>
              <div className="text-2xl mt-0.5" style={{
                color: 'var(--t-text)', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic',
              }}>
                {champTied
                  ? (lowScoreWins
                      ? `${champCandidates.length}-way tie · ${primary.means[champIdx].toFixed(1)} avg points`
                      : `${champCandidates.length}-way tie at ${maxWins} wins`)
                  : (lowScoreWins
                      ? `${players[champIdx].name} · best of hand ${maxWins} of ${primary.N} (${primary.means[champIdx].toFixed(1)} avg pts)`
                      : `${players[champIdx].name} wins · ${maxWins} of ${primary.N} hands`)}
              </div>
            </div>
            <div className="text-right" style={{ fontFamily: 'JetBrains Mono, monospace' }}>
              <div className="text-[10px] uppercase tracking-widest" style={{ color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif' }}>
                hands
              </div>
              <div className="text-2xl" style={{ color: 'var(--t-gold-bright)', fontWeight: 700, lineHeight: 1 }}>
                {primary.N}
              </div>
            </div>
          </div>

          {/* Cumulative banner — shown when stats span multiple runs */}
          {showingCumulative && (
            <div className="mb-4 pb-3 px-3 py-1.5 rounded text-center text-[11px] uppercase tracking-[0.2em]" style={{
              background: 'var(--t-border-soft)',
              color: 'var(--t-gold-mid)',
              fontFamily: 'Outfit, sans-serif',
              border: '1px solid var(--t-border-mid)',
            }}>
              cumulative across ~{numRuns} runs · this run: {thisRun.N}
            </div>
          )}

          {/* Win share bars — game-aware: in Hearts shows "best of hand" (lowest-or-tied)
              and a second "worst of hand" bar; in others shows strict unique wins. */}
          <div className="mb-4">
            <div className="text-[10px] uppercase tracking-widest mb-2 flex items-baseline justify-between" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.18em' }}>
              <span>{lowScoreWins ? 'best of hand' : 'win share'}</span>
              {lowScoreWins && (
                <span style={{ color: 'var(--t-text-fade)', letterSpacing: '0.12em', fontSize: '9px' }}>
                  lowest or tied · counts ties for each
                </span>
              )}
            </div>
            <div className="space-y-1.5">
              {players.map((p, i) => {
                const count = championMetric[i];
                const pct = primary.N > 0 ? (count / primary.N) * 100 : 0;
                const isChamp = count === maxWins && !champTied && (!lowScoreWins || i === champIdx);
                return (
                  <div key={i} className="flex items-center gap-3">
                    <div style={{
                      width: 130,
                      fontFamily: 'Cormorant Garamond, serif',
                      fontStyle: 'italic',
                      fontSize: '1.05rem',
                      color: i === 0 ? 'var(--t-text)' : 'var(--t-text-3)',
                    }}>
                      {p.name}
                    </div>
                    <div style={{
                      width: 50,
                      fontFamily: 'Outfit, sans-serif',
                      fontSize: '0.7rem',
                      color: 'var(--t-text-fade)',
                      letterSpacing: '0.06em',
                      textAlign: 'right',
                    }}>
                      {BOT_STRATEGIES[strategies[i]]?.short || strategies[i]}
                    </div>
                    <div className="flex-1 h-3 rounded-full overflow-hidden" style={{ background: 'var(--t-border-soft)' }}>
                      <div className="h-full rounded-full transition-all duration-500" style={{
                        width: `${pct}%`,
                        background: isChamp ? 'var(--t-gold-bright)' : 'var(--t-gold-mid)',
                        boxShadow: isChamp ? '0 0 8px var(--t-gold-bright)' : 'none',
                      }} />
                    </div>
                    <div style={{
                      width: 70,
                      textAlign: 'right',
                      fontFamily: 'JetBrains Mono, monospace',
                      color: 'var(--t-text-2)',
                    }}>
                      <span style={{ color: 'var(--t-gold-bright)', fontWeight: 700 }}>{count}</span>
                      <span style={{ color: 'var(--t-text-fade)', fontSize: '0.78rem' }}> · {pct.toFixed(0)}%</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Hearts: second bar showing "worst of hand" — who most often took the most points. */}
          {lowScoreWins && (
            <div className="mb-4">
              <div className="text-[10px] uppercase tracking-widest mb-2 flex items-baseline justify-between" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.18em' }}>
                <span>worst of hand</span>
                <span style={{ color: 'var(--t-text-fade)', letterSpacing: '0.12em', fontSize: '9px' }}>
                  highest or tied · the player who got saddled
                </span>
              </div>
              <div className="space-y-1.5">
                {players.map((p, i) => {
                  const count = primary.sharedWorst[i];
                  const pct = primary.N > 0 ? (count / primary.N) * 100 : 0;
                  return (
                    <div key={i} className="flex items-center gap-3">
                      <div style={{
                        width: 130,
                        fontFamily: 'Cormorant Garamond, serif',
                        fontStyle: 'italic',
                        fontSize: '1.05rem',
                        color: i === 0 ? 'var(--t-text)' : 'var(--t-text-3)',
                      }}>
                        {p.name}
                      </div>
                      <div style={{
                        width: 50,
                        fontFamily: 'Outfit, sans-serif',
                        fontSize: '0.7rem',
                        color: 'var(--t-text-fade)',
                        letterSpacing: '0.06em',
                        textAlign: 'right',
                      }}>
                        {BOT_STRATEGIES[strategies[i]]?.short || strategies[i]}
                      </div>
                      <div className="flex-1 h-3 rounded-full overflow-hidden" style={{ background: 'var(--t-border-soft)' }}>
                        <div className="h-full rounded-full transition-all duration-500" style={{
                          width: `${pct}%`,
                          background: 'var(--t-red)',
                          opacity: 0.7,
                        }} />
                      </div>
                      <div style={{
                        width: 70,
                        textAlign: 'right',
                        fontFamily: 'JetBrains Mono, monospace',
                        color: 'var(--t-text-2)',
                      }}>
                        <span style={{ color: 'var(--t-red)', fontWeight: 700 }}>{count}</span>
                        <span style={{ color: 'var(--t-text-fade)', fontSize: '0.78rem' }}> · {pct.toFixed(0)}%</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Stats table */}
          <div className="mb-5">
            <div className="text-[10px] uppercase tracking-widest mb-2 flex items-baseline justify-between" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.18em' }}>
              <span>per-hand statistics</span>
              {gameMode === 'hearts' && (
                <span style={{ color: 'var(--t-text-fade)', letterSpacing: '0.12em', fontSize: '9px' }}>
                  hearts: lower is better
                </span>
              )}
            </div>
            <div className="grid grid-cols-[1fr_repeat(5,_minmax(0,_1fr))] gap-1 items-baseline" style={{ fontFamily: 'JetBrains Mono, monospace' }}>
              <div></div>
              {['avg', 'median', 'max', '0-pt', 'streak'].map(h => (
                <div key={h} className="text-center text-[10px] uppercase tracking-widest" style={{
                  color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.14em',
                }}>
                  {h}
                </div>
              ))}
              {players.map((p, i) => (
                <React.Fragment key={i}>
                  <div className="pr-2" style={{
                    fontFamily: 'Cormorant Garamond, serif',
                    fontStyle: 'italic',
                    fontSize: '0.95rem',
                    color: i === 0 ? 'var(--t-text)' : 'var(--t-text-3)',
                  }}>
                    {p.name}
                  </div>
                  <div className="text-center" style={{ color: 'var(--t-text-2)', fontSize: '0.95rem' }}>{primary.means[i].toFixed(1)}</div>
                  <div className="text-center" style={{ color: 'var(--t-text-2)', fontSize: '0.95rem' }}>{primary.medians[i]}</div>
                  <div className="text-center" style={{ color: 'var(--t-text-2)', fontSize: '0.95rem' }}>{primary.maxes[i] === -Infinity ? '—' : primary.maxes[i]}</div>
                  <div className="text-center" style={{ color: 'var(--t-text-fade)', fontSize: '0.95rem' }}>{primary.zeros[i]}</div>
                  <div className="text-center" style={{ color: 'var(--t-gold-mid)', fontSize: '0.95rem', fontWeight: 600 }}>{primary.longest[i]}</div>
                </React.Fragment>
              ))}
            </div>
          </div>

          {/* Buttons */}
          <div className="flex justify-center gap-3 pt-2">
            <button onClick={onRunAgain}
              className="px-5 py-2.5 rounded uppercase tracking-widest transition-all"
              style={{
                background: 'var(--t-gold)', color: '#0a0e1a',
                border: '1px solid var(--t-gold)',
                fontFamily: 'Outfit, sans-serif',
                fontSize: '0.85rem', fontWeight: 700, letterSpacing: '0.12em',
                cursor: 'pointer',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--t-gold-bright)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--t-gold)'; }}
            >
              Run Again ({target})
            </button>
            <button onClick={onClose}
              className="px-5 py-2.5 rounded uppercase tracking-widest transition-colors"
              style={{
                background: 'transparent', color: 'var(--t-text-2)',
                border: '1px solid var(--t-border-mid)',
                fontFamily: 'Outfit, sans-serif',
                fontSize: '0.85rem', fontWeight: 500, letterSpacing: '0.12em',
                cursor: 'pointer',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'var(--t-gold)'; e.currentTarget.style.color = 'var(--t-gold-bright)'; }}
              onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'var(--t-border-mid)'; e.currentTarget.style.color = 'var(--t-text-2)'; }}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function HandSummaryModal({ summary, players, onContinue, gameOver, winnerIdx, gameMode, bids }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'var(--t-modal-backdrop)' }}>
      <div className="rounded-lg w-full p-8" style={{
        maxWidth: 720,
        background: 'var(--t-modal-bg)', border: '1px solid var(--t-gold)',
        boxShadow: '0 0 60px rgba(201,169,97,0.2)',
      }}>
        <div className="flex items-center gap-3 mb-6 pb-4 border-b" style={{ borderColor: 'var(--t-border-mid)' }}>
          <PostHorn size={36} className="text-amber-200" />
          <div>
            <div className="text-xs uppercase tracking-widest font-semibold" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.2em' }}>
              {gameOver ? 'game complete' : 'hand complete'}
            </div>
            <div className="text-3xl" style={{ color: 'var(--t-text)', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic' }}>
              {gameOver ? `${players[winnerIdx].name} ${winnerIdx === 0 ? 'win' : 'wins'}` : 'The hand is scored'}
            </div>
          </div>
        </div>

        <div className="space-y-1.5 mb-6">
          {gameMode === 'sloppySeconds' ? (
            <>
              {/* Per-suit, per-player */}
              <div className="grid grid-cols-5 gap-2 text-sm uppercase tracking-widest pb-2 border-b font-semibold"
                   style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', borderColor: 'var(--t-border-soft)', letterSpacing: '0.16em' }}>
                <div>suit</div>
                {players.map((p, i) => <div key={i} className="text-center" style={{ color: i === 0 ? 'var(--t-gold-bright)' : 'var(--t-text-3)' }}>{p.name}</div>)}
              </div>
              {SUITS.map(suit => {
                const scores = players.map((p, i) => ({ pts: pointsInSuit(p.wonCards, suit), credited: summary.breakdown[i][suit] }));
                return (
                  <div key={suit} className="grid grid-cols-5 gap-2 items-center py-1">
                    <div className="flex items-center gap-2">
                      <span style={{ color: IS_RED[suit] ? 'var(--t-red)' : 'var(--t-gold-bright)', fontSize: '1.5rem', lineHeight: 1 }}>{SUIT_SYM[suit]}</span>
                      <span style={{ color: 'var(--t-text-3)', fontFamily: 'Outfit, sans-serif', fontSize: '0.95rem' }}>{SUIT_NAME[suit]}</span>
                    </div>
                    {scores.map((s, i) => (
                      <div key={i} className="text-center" style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '1.15rem' }}>
                        {s.credited !== undefined ? (
                          <span style={{ color: 'var(--t-gold-bright)', fontWeight: 800 }}>{s.credited}</span>
                        ) : (
                          <span style={{ color: 'var(--t-text-fade)', fontWeight: 500 }}>{s.pts}</span>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })}
            </>
          ) : gameMode === 'ohHell' ? (
            <>
              {/* Oh Hell: bid vs taken per player */}
              <div className="grid grid-cols-5 gap-2 text-sm uppercase tracking-widest pb-2 border-b font-semibold"
                   style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', borderColor: 'var(--t-border-soft)', letterSpacing: '0.16em' }}>
                <div></div>
                {players.map((p, i) => <div key={i} className="text-center" style={{ color: i === 0 ? 'var(--t-gold-bright)' : 'var(--t-text-3)' }}>{p.name}</div>)}
              </div>
              <div className="grid grid-cols-5 gap-2 items-center py-1">
                <div className="uppercase tracking-widest text-xs" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>bid</div>
                {players.map((p, i) => (
                  <div key={i} className="text-center" style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '1.15rem', color: 'var(--t-text-3)' }}>
                    {summary.breakdown[i]?.bid ?? '—'}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-5 gap-2 items-center py-1">
                <div className="uppercase tracking-widest text-xs" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>took</div>
                {players.map((p, i) => {
                  const took = summary.breakdown[i]?.tricks ?? 0;
                  const hit = (summary.breakdown[i]?.bid ?? -1) === took;
                  return (
                    <div key={i} className="text-center" style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '1.15rem', color: hit ? 'var(--t-gold-bright)' : 'var(--t-red)', fontWeight: hit ? 700 : 500 }}>
                      {took}
                    </div>
                  );
                })}
              </div>
            </>
          ) : gameMode === 'wizard' ? (
            <>
              {/* Wizard: bid / took / diff per player. Like Oh Hell but with diff
                  shown because misses cost real points proportional to magnitude. */}
              <div className="grid grid-cols-5 gap-2 text-sm uppercase tracking-widest pb-2 border-b font-semibold"
                   style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', borderColor: 'var(--t-border-soft)', letterSpacing: '0.16em' }}>
                <div></div>
                {players.map((p, i) => <div key={i} className="text-center" style={{ color: i === 0 ? 'var(--t-gold-bright)' : 'var(--t-text-3)' }}>{p.name}</div>)}
              </div>
              <div className="grid grid-cols-5 gap-2 items-center py-1">
                <div className="uppercase tracking-widest text-xs" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>bid</div>
                {players.map((p, i) => (
                  <div key={i} className="text-center" style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '1.15rem', color: 'var(--t-text-3)' }}>
                    {summary.breakdown[i]?.bid ?? '—'}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-5 gap-2 items-center py-1">
                <div className="uppercase tracking-widest text-xs" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>took</div>
                {players.map((p, i) => {
                  const took = summary.breakdown[i]?.tricks ?? 0;
                  const hit = (summary.breakdown[i]?.bid ?? -1) === took;
                  return (
                    <div key={i} className="text-center" style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '1.15rem', color: hit ? 'var(--t-gold-bright)' : 'var(--t-red)', fontWeight: hit ? 700 : 500 }}>
                      {took}
                    </div>
                  );
                })}
              </div>
              <div className="grid grid-cols-5 gap-2 items-center py-1">
                <div className="uppercase tracking-widest text-xs" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>diff</div>
                {players.map((p, i) => {
                  const took = summary.breakdown[i]?.tricks ?? 0;
                  const bid  = summary.breakdown[i]?.bid ?? 0;
                  const diff = took - bid;
                  const hit  = diff === 0;
                  return (
                    <div key={i} className="text-center" style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '1rem', color: hit ? 'var(--t-gold-mid)' : 'var(--t-red)', opacity: 0.9 }}>
                      {hit ? '✓' : (diff > 0 ? `+${diff}` : `${diff}`)}
                    </div>
                  );
                })}
              </div>
            </>
          ) : gameMode === 'hearts' ? (
            <>
              {/* Hearts: hearts taken + queen of spades indicator per player */}
              <div className="grid grid-cols-5 gap-2 text-sm uppercase tracking-widest pb-2 border-b font-semibold"
                   style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', borderColor: 'var(--t-border-soft)', letterSpacing: '0.16em' }}>
                <div></div>
                {players.map((p, i) => <div key={i} className="text-center" style={{ color: i === 0 ? 'var(--t-gold-bright)' : 'var(--t-text-3)' }}>{p.name}</div>)}
              </div>
              <div className="grid grid-cols-5 gap-2 items-center py-1">
                <div className="flex items-center gap-1.5">
                  <span style={{ color: 'var(--t-red)', fontSize: '1.2rem', lineHeight: 1 }}>♥</span>
                  <span className="uppercase tracking-widest text-xs" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>hearts</span>
                </div>
                {players.map((p, i) => (
                  <div key={i} className="text-center" style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '1.15rem', color: 'var(--t-text-3)' }}>
                    {summary.breakdown[i]?.hearts ?? 0}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-5 gap-2 items-center py-1">
                <div className="flex items-center gap-1.5">
                  <span style={{ color: 'var(--t-text-2)', fontSize: '1.2rem', lineHeight: 1 }}>♠Q</span>
                  <span className="uppercase tracking-widest text-xs" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>queen</span>
                </div>
                {players.map((p, i) => (
                  <div key={i} className="text-center" style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '1.15rem', color: summary.breakdown[i]?.queen ? 'var(--t-red)' : 'var(--t-text-fade)' }}>
                    {summary.breakdown[i]?.queen ? '✗' : '—'}
                  </div>
                ))}
              </div>
              {summary.shotTheMoon !== undefined && (
                <div className="text-center pt-2" style={{ color: 'var(--t-gold-bright)', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: '1.05rem' }}>
                  ✦ {players[summary.shotTheMoon].name} shot the moon
                </div>
              )}
            </>
          ) : (
            // Whist: tricks won per player
            <>
              <div className="grid grid-cols-5 gap-2 text-sm uppercase tracking-widest pb-2 border-b font-semibold"
                   style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', borderColor: 'var(--t-border-soft)', letterSpacing: '0.16em' }}>
                <div></div>
                {players.map((p, i) => <div key={i} className="text-center" style={{ color: i === 0 ? 'var(--t-gold-bright)' : 'var(--t-text-3)' }}>{p.name}</div>)}
              </div>
              <div className="grid grid-cols-5 gap-2 items-center py-1">
                <div className="uppercase tracking-widest text-xs" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>tricks</div>
                {players.map((p, i) => (
                  <div key={i} className="text-center" style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '1.4rem', color: 'var(--t-gold-bright)', fontWeight: 700 }}>
                    {Math.floor(p.wonCards.length / 4)}
                  </div>
                ))}
              </div>
            </>
          )}
          <div className="grid grid-cols-5 gap-2 items-center pt-3 mt-2 border-t"
               style={{ borderColor: 'var(--t-border-mid)' }}>
            <div className="uppercase tracking-widest text-xs font-semibold" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.18em' }}>hand</div>
            {summary.handScores.map((s, i) => {
              // Color hint: positive scores in gold, negatives in red (Wizard
              // miss penalty), zero in dim. For low-score-wins games (Hearts),
              // every score is a "penalty," so use red throughout.
              const lowScoreWins = !!GAMES[gameMode]?.lowScoreWins;
              const color = lowScoreWins
                ? (s === 0 ? 'var(--t-gold-bright)' : 'var(--t-red)')
                : (s > 0 ? 'var(--t-gold-bright)' : s < 0 ? 'var(--t-red)' : 'var(--t-text-fade)');
              return (
                <div key={i} className="text-center" style={{ fontFamily: 'JetBrains Mono, monospace', color, fontSize: '1.4rem', fontWeight: 700 }}>
                  {s}{summary.floored[i] && <span className="text-[10px] ml-1 font-normal" style={{ color: 'var(--t-text-fade)' }}>min</span>}
                </div>
              );
            })}
          </div>
          <div className="grid grid-cols-5 gap-2 items-center pt-1.5">
            <div className="uppercase tracking-widest text-xs font-semibold" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.18em' }}>game</div>
            {players.map((p, i) => (
              <div key={i} className="text-center" style={{ fontFamily: 'Outfit, sans-serif', color: 'var(--t-gold-bright)', fontSize: '1.85rem', fontWeight: 600, lineHeight: 1.05 }}>
                {p.gameScore}
              </div>
            ))}
          </div>
        </div>

        <button
          onClick={onContinue}
          className="w-full py-3 rounded-md uppercase tracking-widest text-sm font-semibold transition-colors"
          style={{
            background: 'transparent',
            color: 'var(--t-gold-bright)',
            border: '1px solid var(--t-gold)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.18em',
          }}
          onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--t-gold)'; e.currentTarget.style.color = '#0a0e1a'; }}
          onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--t-gold-bright)'; }}
        >
          {gameOver ? 'New Game' : 'Next Hand'}
        </button>
      </div>
    </div>
  );
}

// =====================================================
// SETTINGS
// =====================================================

function GearIcon({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

function HelpIcon({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
      <line x1="12" y1="17" x2="12.01" y2="17" />
    </svg>
  );
}

function WelcomeModal({ gameMode = 'sloppySeconds', onClose, onOpenRules, onPickGame }) {
  // v3.0 splash: the cover is the Trystero brand + 5 game buttons. Picking a
  // game opens its intro panel below (expanding the modal); from there the
  // user can Begin or step back to the picker.
  //
  // Per-game intro content. Title is the game name; intro is a one-line tagline;
  // concepts is the three numbered cards.
  const content = {
    sloppySeconds: {
      tagline: 'Score second.',
      intro: (
        <>
          <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: '1.25rem', color: 'var(--t-gold-bright)' }}>Sloppy Seconds</span>
          {' '}is a trick-taking game with one twist: you score the
          {' '}<span style={{ color: 'var(--t-gold-bright)', fontWeight: 600 }}>second-most</span>{' '}
          points in each suit. Not the most. Not the least.
          {' '}<span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', color: 'var(--t-text)' }}>Second.</span>
        </>
      ),
      concepts: [
        { num: '01', text: 'Win some tricks. Never the most.' },
        { num: '02', text: 'Trump emerges mid-hand from the second suit broken.' },
        { num: '03', text: 'First to 300 wins. A scoring hand floors at 5.' },
      ],
    },
    whist: {
      tagline: 'The classical pure trick-taker.',
      intro: (
        <>
          <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: '1.25rem', color: 'var(--t-gold-bright)' }}>Whist</span>
          {' '}is the simplest classic trick-taker. Win as many tricks as you can. Score equals tricks won.
        </>
      ),
      concepts: [
        { num: '01', text: '13 cards each. Dealer flips their last card — its suit is trump.' },
        { num: '02', text: 'Follow suit if you can. Highest of led suit takes the trick — unless trumped.' },
        { num: '03', text: 'First to 30 cumulative tricks wins.' },
      ],
    },
    ohHell: {
      tagline: 'Bid exactly. Or zero.',
      intro: (
        <>
          <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: '1.25rem', color: 'var(--t-gold-bright)' }}>Oh Hell</span>
          {' '}rewards bidding the
          {' '}<span style={{ color: 'var(--t-gold-bright)', fontWeight: 600 }}>exact</span>{' '}
          number of tricks you'll take. Hit your bid: scored. Miss by even one: zero.
        </>
      ),
      concepts: [
        { num: '01', text: '7 cards each. The next deck card is flipped — its suit is trump.' },
        { num: '02', text: 'Each player bids their exact tricks before play. Dealer bids last and can\u2019t make the bids total to hand size (the hook).' },
        { num: '03', text: 'Hit: bid × 10 + 10. Miss: 0. First to 100.' },
      ],
    },
    hearts: {
      tagline: 'Avoid the queen. Or take her all.',
      intro: (
        <>
          <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: '1.25rem', color: 'var(--t-gold-bright)' }}>Hearts</span>
          {' '}is the inverse trick-taker: you want to
          {' '}<span style={{ color: 'var(--t-gold-bright)', fontWeight: 600 }}>avoid</span>{' '}
          points, not collect them. Each heart costs 1, the queen of spades costs 13. Lowest score wins.
        </>
      ),
      concepts: [
        { num: '01', text: '13 cards each. No trump. The 2♣ leads first trick.' },
        { num: '02', text: 'Hearts can\u2019t be led until "broken" — played off-suit on a non-hearts trick.' },
        { num: '03', text: 'Before each hand (except every 4th), pass 3 cards: hand 1 left, 2 right, 3 across, 4 hold.' },
        { num: '04', text: 'Shoot the moon: take ALL 26 points and your opponents each get 26. First to 100 LOSES; lowest wins.' },
      ],
    },
    wizard: {
      tagline: 'Wizards win. Jesters lose.',
      intro: (
        <>
          <span style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: '1.25rem', color: 'var(--t-gold-bright)' }}>Wizard</span>
          {' '}is Oh Hell with two new cards: four
          {' '}<span style={{ color: '#c9b67e', fontWeight: 600 }}>Wizards</span>{' '}that always win the trick they\u2019re played in, and four
          {' '}<span style={{ color: 'var(--t-text-dim)', fontWeight: 600 }}>Jesters</span>{' '}that always lose.
        </>
      ),
      concepts: [
        { num: '01', text: '7 cards from a 60-card deck (52 + 4 Wizards + 4 Jesters). Next card flipped sets trump.' },
        { num: '02', text: 'Bid exact tricks. No hook rule. Wizards/Jesters always legal to play.' },
        { num: '03', text: 'First Wizard played wins the trick. Jester led? The next non-Jester sets the lead.' },
        { num: '04', text: 'Hit bid: 20 + 10 × bid. Miss: −10 per trick off. First to 200.' },
      ],
    },
  };

  // Two-stage: 'picker' (game list) or 'intro' (selected game). Default to picker
  // unless the caller passed a gameMode that's already been seen (returning user).
  const [stage, setStage] = useState('picker');
  const [selectedMode, setSelectedMode] = useState(gameMode);

  const games = [
    { id: 'sloppySeconds', name: 'Sloppy Seconds', tagline: content.sloppySeconds.tagline, era: '1996' },
    { id: 'whist',         name: 'Whist',          tagline: content.whist.tagline,          era: '1742' },
    { id: 'ohHell',        name: 'Oh Hell',        tagline: content.ohHell.tagline,         era: '1930s' },
    { id: 'hearts',        name: 'Hearts',         tagline: content.hearts.tagline,         era: '1850s' },
    { id: 'wizard',        name: 'Wizard',         tagline: content.wizard.tagline,         era: '1984' },
  ];

  if (stage === 'intro') {
    const c = content[selectedMode] || content.sloppySeconds;
    const gameName = (GAMES[selectedMode] || GAMES.sloppySeconds).name;
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto"
           style={{ background: 'var(--t-modal-backdrop)' }}>
        <div className="rounded-lg w-full my-auto" style={{
          maxWidth: 580,
          background: 'var(--t-modal-bg)',
          border: '1px solid var(--t-gold)',
          boxShadow: '0 0 80px var(--t-border-strong), 0 0 30px var(--t-border-mid)',
        }}>
          <div className="px-8 pt-7 pb-6 text-center relative">
            <button onClick={onClose}
              className="absolute top-3 right-3 p-1 rounded transition-colors"
              style={{ color: 'var(--t-text-fade)' }}
              onMouseEnter={(e) => e.currentTarget.style.color = 'var(--t-gold)'}
              onMouseLeave={(e) => e.currentTarget.style.color = 'var(--t-text-fade)'}
              title="Close"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>

            {/* Back to picker — top left */}
            <button onClick={() => setStage('picker')}
              className="absolute top-3 left-3 px-2 py-1 rounded transition-colors text-[11px] uppercase tracking-widest"
              style={{ color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif' }}
              onMouseEnter={(e) => e.currentTarget.style.color = 'var(--t-gold)'}
              onMouseLeave={(e) => e.currentTarget.style.color = 'var(--t-text-fade)'}
              title="Back to game picker"
            >
              ← Games
            </button>

            <div className="flex justify-center mb-3 mt-3" style={{ color: 'var(--t-gold)' }}>
              <PostHorn size={48} muted={true} />
            </div>

            <div style={{
              fontFamily: 'Cormorant Garamond, serif',
              fontStyle: 'italic',
              fontSize: '2.7rem',
              fontWeight: 600,
              color: 'var(--t-text)',
              lineHeight: 1.05,
              letterSpacing: '0.005em',
            }}>
              {gameName}
            </div>

            <div className="mt-1.5 mb-5" style={{
              fontFamily: 'Outfit, sans-serif',
              fontSize: '0.74rem',
              letterSpacing: '0.28em',
              textTransform: 'uppercase',
              color: 'var(--t-text-fade)',
            }}>
              on <span style={{ color: 'var(--t-gold-bright)', fontWeight: 700, letterSpacing: '0.32em' }}>Trystero</span>
            </div>

            <div className="text-left mb-6 px-2" style={{
              fontFamily: 'Outfit, sans-serif',
              fontSize: '0.98rem',
              color: 'var(--t-text-2)',
              lineHeight: 1.65,
            }}>
              {c.intro}
            </div>

            <div className={`grid gap-2.5 mb-6 ${c.concepts.length === 4 ? 'grid-cols-2' : 'grid-cols-3'}`}>
              {c.concepts.map((item, i) => (
                <div key={i} style={{
                  background: 'var(--t-panel)',
                  border: '1px solid var(--t-border-soft)',
                  borderRadius: 6,
                  padding: '0.7rem 0.65rem',
                }}>
                  <div className="mb-1.5" style={{
                    fontFamily: 'JetBrains Mono, monospace',
                    fontSize: '0.7rem',
                    color: 'var(--t-gold)',
                    letterSpacing: '0.15em',
                    fontWeight: 600,
                  }}>{item.num}</div>
                  <div style={{
                    fontFamily: 'Cormorant Garamond, serif',
                    fontStyle: 'italic',
                    fontSize: '0.92rem',
                    color: 'var(--t-text-2)',
                    lineHeight: 1.35,
                    textAlign: 'left',
                  }}>
                    {item.text}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-center gap-2.5 mb-2">
              <button
                onClick={() => { if (onPickGame) onPickGame(selectedMode); onClose(); }}
                className="px-5 py-2.5 rounded uppercase tracking-widest transition-all"
                style={{
                  background: 'var(--t-gold)',
                  color: '#0a0e1a',
                  border: '1px solid var(--t-gold)',
                  fontFamily: 'Outfit, sans-serif',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  letterSpacing: '0.12em',
                  cursor: 'pointer',
                  boxShadow: '0 0 20px var(--t-border-strong)',
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--t-gold-bright)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--t-gold)'; }}
              >
                Begin →
              </button>
              <button onClick={() => {
                // Commit the game before opening rules — otherwise SettingsModal's
                // rules tab reads settings.gameMode which is still the PREVIOUS
                // game (typically Sloppy Seconds default), and shows wrong rules.
                if (onPickGame) onPickGame(selectedMode);
                onClose();
                onOpenRules();
              }}
                className="px-5 py-2.5 rounded uppercase tracking-widest transition-colors"
                style={{
                  background: 'transparent',
                  color: 'var(--t-text-2)',
                  border: '1px solid var(--t-border-mid)',
                  fontFamily: 'Outfit, sans-serif',
                  fontSize: '0.85rem',
                  fontWeight: 500,
                  letterSpacing: '0.12em',
                  cursor: 'pointer',
                }}
                onMouseEnter={(e) => { e.currentTarget.style.borderColor = 'var(--t-gold)'; e.currentTarget.style.color = 'var(--t-gold-bright)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.borderColor = 'var(--t-border-mid)'; e.currentTarget.style.color = 'var(--t-text-2)'; }}
              >
                Full Rules
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // PICKER stage (default). Trystero brand prominent; the games are tiles below.
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto"
         style={{ background: 'var(--t-modal-backdrop)' }}>
      <div className="rounded-lg w-full my-auto" style={{
        maxWidth: 620,
        background: 'var(--t-modal-bg)',
        border: '1px solid var(--t-gold)',
        boxShadow: '0 0 80px var(--t-border-strong), 0 0 30px var(--t-border-mid)',
      }}>
        <div className="px-8 pt-8 pb-7 text-center relative">

          {/* Close X */}
          <button onClick={onClose}
            className="absolute top-3 right-3 p-1 rounded transition-colors"
            style={{ color: 'var(--t-text-fade)' }}
            onMouseEnter={(e) => e.currentTarget.style.color = 'var(--t-gold)'}
            onMouseLeave={(e) => e.currentTarget.style.color = 'var(--t-text-fade)'}
            title="Close"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>

          {/* Post horn — large brand mark */}
          <div className="flex justify-center mb-4" style={{ color: 'var(--t-gold)' }}>
            <PostHorn size={84} muted={true} />
          </div>

          {/* Trystero — primary brand, very large */}
          <div style={{
            fontFamily: 'Cormorant Garamond, serif',
            fontStyle: 'italic',
            fontSize: '3.2rem',
            fontWeight: 600,
            color: 'var(--t-gold-bright)',
            lineHeight: 1.0,
            letterSpacing: '0.01em',
          }}>
            Trystero
          </div>

          {/* Subtitle — version + room descriptor */}
          <div className="mt-2 mb-2" style={{
            fontFamily: 'Outfit, sans-serif',
            fontSize: '0.74rem',
            letterSpacing: '0.32em',
            textTransform: 'uppercase',
            color: 'var(--t-text-fade)',
          }}>
            v3.0 · a trick-taking cardroom
          </div>

          {/* Tagline */}
          <div className="italic mb-6" style={{
            fontFamily: 'Cormorant Garamond, serif',
            fontSize: '1rem',
            color: 'var(--t-text-3)',
            letterSpacing: '0.02em',
          }}>
            we await silent tristero's empire
          </div>

          {/* Pick a game — section label */}
          <div className="mb-3" style={{
            fontFamily: 'Outfit, sans-serif',
            fontSize: '0.7rem',
            letterSpacing: '0.32em',
            textTransform: 'uppercase',
            color: 'var(--t-gold)',
            fontWeight: 600,
          }}>
            pick a game
          </div>

          {/* Game tiles — five buttons, 2 across (last row spans full width via grid). */}
          <div className="grid grid-cols-2 gap-2.5 mb-6">
            {games.map((g, i) => {
              const isLast = i === games.length - 1 && games.length % 2 === 1;
              return (
                <button
                  key={g.id}
                  onClick={() => { setSelectedMode(g.id); setStage('intro'); }}
                  className={`text-left px-4 py-3 rounded transition-all ${isLast ? 'col-span-2' : ''}`}
                  style={{
                    background: 'var(--t-panel)',
                    border: '1px solid var(--t-border-mid)',
                    cursor: 'pointer',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = 'var(--t-gold)';
                    e.currentTarget.style.background = 'var(--t-border-soft)';
                    e.currentTarget.style.boxShadow = '0 0 18px rgba(201, 169, 97, 0.18)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = 'var(--t-border-mid)';
                    e.currentTarget.style.background = 'var(--t-panel)';
                    e.currentTarget.style.boxShadow = 'none';
                  }}
                >
                  <div className="flex items-baseline justify-between">
                    <div style={{
                      fontFamily: 'Cormorant Garamond, serif',
                      fontStyle: 'italic',
                      fontSize: '1.4rem',
                      fontWeight: 600,
                      color: 'var(--t-text)',
                      lineHeight: 1.1,
                    }}>
                      {g.name}
                    </div>
                    <div style={{
                      fontFamily: 'JetBrains Mono, monospace',
                      fontSize: '0.65rem',
                      color: 'var(--t-text-fade)',
                      letterSpacing: '0.08em',
                    }}>
                      {g.era}
                    </div>
                  </div>
                  <div className="mt-1.5" style={{
                    fontFamily: 'Outfit, sans-serif',
                    fontSize: '0.78rem',
                    color: 'var(--t-text-3)',
                    letterSpacing: '0.01em',
                  }}>
                    {g.tagline}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Coming next */}
          <div className="pb-4 mb-4 border-b text-center" style={{
            borderColor: 'var(--t-border-soft)',
          }}>
            <div className="text-[10px] uppercase tracking-[0.25em] mb-1.5" style={{
              color: 'var(--t-text-fade)',
              fontFamily: 'Outfit, sans-serif',
            }}>
              coming next
            </div>
            <div className="text-sm" style={{
              fontFamily: 'Cormorant Garamond, serif',
              fontStyle: 'italic',
              color: 'var(--t-text-3)',
              letterSpacing: '0.04em',
            }}>
              Spades · Euchre · 500 · Pinochle
            </div>
          </div>

          {/* Pynchon credit */}
          <div className="pt-2" style={{
            borderColor: 'var(--t-border-soft)',
            fontFamily: 'Cormorant Garamond, serif',
            fontSize: '0.85rem',
            fontStyle: 'italic',
            color: 'var(--t-text-fade)',
            lineHeight: 1.5,
          }}>
            <span style={{ color: 'var(--t-text-dim)' }}>Trystero</span> takes its name from the secret postal network in Thomas Pynchon's
            {' '}<span style={{ color: 'var(--t-text-dim)' }}>The Crying of Lot 49</span>.
            <br />
            Look for the muted post horn.
          </div>
        </div>
      </div>
    </div>
  );
}

function SettingsModal({ settings, onChange, onClose }) {
  const [tab, setTab] = useState('rules');
  const tabs = [
    { id: 'rules', label: 'Rules' },
    { id: 'game', label: 'Game' },
    { id: 'bots', label: 'Bots' },
    { id: 'visual', label: 'Visual' },
    // { id: 'audio', label: 'Audio' },  // Audio module: stub kept below for future implementation
  ];

  const labelStyle = { color: 'var(--t-gold)', fontFamily: 'Outfit, sans-serif', fontSize: '0.82rem', textTransform: 'uppercase', letterSpacing: '0.16em', fontWeight: 600 };
  const subtextStyle = { color: 'var(--t-text-dim)', fontFamily: 'Outfit, sans-serif', fontSize: '0.78rem', fontStyle: 'italic' };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'var(--t-modal-backdrop)' }} onClick={onClose}>
      <div className="rounded-lg w-full" style={{
        maxWidth: 900,
        background: 'var(--t-modal-bg)', border: '1px solid var(--t-gold)',
        boxShadow: '0 0 60px rgba(201,169,97,0.2)',
        maxHeight: '90vh', display: 'flex', flexDirection: 'column',
      }} onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center gap-3 px-6 py-4 border-b" style={{ borderColor: 'var(--t-border-mid)' }}>
          <PostHorn size={28} />
          <div className="flex-1">
            <div className="text-xs uppercase tracking-widest" style={{ color: 'var(--t-text-dim)', fontFamily: 'Outfit, sans-serif' }}>
              trystero
            </div>
            <div className="text-xl" style={{ color: 'var(--t-text-2)', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic' }}>
              Settings
            </div>
          </div>
          <button onClick={onClose} className="text-2xl px-2" style={{ color: 'var(--t-text-dim)', fontFamily: 'Outfit, sans-serif' }}>×</button>
        </div>

        {/* Tabs */}
        <div className="flex px-6 pt-4 gap-1 border-b" style={{ borderColor: 'var(--t-border-soft)' }}>
          {tabs.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className="px-4 py-2 text-sm uppercase tracking-widest transition-colors"
              style={{
                color: tab === t.id ? 'var(--t-gold-bright)' : 'var(--t-text-fade)',
                fontFamily: 'Outfit, sans-serif',
                borderBottom: '2px solid',
                borderColor: tab === t.id ? 'var(--t-gold)' : 'transparent',
                marginBottom: '-1px',
                fontWeight: tab === t.id ? 600 : 400,
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="px-6 py-5 overflow-y-auto" style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif', fontSize: '0.98rem', lineHeight: 1.6 }}>

          {/* RULES */}
          {tab === 'rules' && (
            <div className="space-y-4">
              {settings.gameMode !== 'sloppySeconds' ? (
                // Whist / Oh Hell — render rulesText from the registry
                <div>
                  <div className="text-2xl mb-1" style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', color: 'var(--t-text-2)' }}>
                    {GAMES[settings.gameMode].name}
                  </div>
                  <div className="mt-3 whitespace-pre-line" style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif', lineHeight: 1.65 }}>
                    {GAMES[settings.gameMode].rulesText}
                  </div>
                  <div className="pt-4 mt-4 border-t" style={{ borderColor: 'var(--t-border-soft)' }}>
                    <div style={subtextStyle}>
                      Switch back to Sloppy Seconds in the Game tab for the full rules deep-dive.
                    </div>
                  </div>
                </div>
              ) : (
              <>
              <div>
                <div className="text-2xl mb-1" style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', color: 'var(--t-text-2)' }}>
                  Sloppy Seconds
                </div>
                <div style={{ color: 'var(--t-gold)', fontStyle: 'italic' }}>
                  Score the second-most points in each suit. Not the most. Not the least. Second.
                </div>
              </div>

              <div className="space-y-3">
                <div>
                  <div style={labelStyle} className="mb-1">setup</div>
                  <div>4 players, standard 52-card deck. Each player gets 13 cards. Dealer's left leads first.</div>
                </div>

                <div>
                  <div style={labelStyle} className="mb-1">tricks</div>
                  <div>Follow suit if you can; otherwise play any card. Highest card of the led suit takes the trick — unless trump is in play, in which case highest trump wins. Aces rank highest for taking tricks.</div>
                </div>

                <div>
                  <div style={labelStyle} className="mb-1">trump</div>
                  <div>No trump at the start. The <span style={{ color: 'var(--t-gold)' }}>first</span> off-suit card played "breaks" that suit and locks it out of trump for the hand. The <span style={{ color: 'var(--t-gold)' }}>second</span> different suit to be broken becomes trump immediately — even mid-trick.</div>
                </div>

                <div>
                  <div style={labelStyle} className="mb-1">card values</div>
                  <div style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.85rem' }}>
                    2–10 face value · J = 11 · Q = 12 · K = 13 · A = 1
                  </div>
                  <div style={{ ...subtextStyle, marginTop: 4 }}>Aces rank high for taking tricks but score only 1 point.</div>
                </div>

                <div>
                  <div style={labelStyle} className="mb-1">scoring</div>
                  <div>At hand's end, sum your points per suit. For each suit:</div>
                  <ul className="list-none pl-0 mt-1 space-y-0.5">
                    <li>· Highest score (or tied for highest): <span style={{ color: '#a04040' }}>0 points</span></li>
                    <li>· Second-highest (or tied for second): <span style={{ color: 'var(--t-gold)' }}>keep the points you won</span></li>
                    <li>· Lower: <span style={{ color: 'var(--t-text-fade)' }}>0 points</span></li>
                  </ul>
                  <div style={{ ...subtextStyle, marginTop: 6 }}>Hand totals under 5 round up to 5 (toggleable in Game settings).</div>
                </div>

                <div>
                  <div style={labelStyle} className="mb-1">winning</div>
                  <div>First player to {settings.targetScore} points wins the game.</div>
                </div>

                <div className="pt-3 border-t" style={{ borderColor: 'var(--t-border-soft)' }}>
                  <div style={labelStyle} className="mb-1">strategy in one breath</div>
                  <div style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', fontSize: '1.1rem', color: 'var(--t-gold)' }}>
                    Win some tricks. Never the most.
                  </div>
                </div>
              </div>
              </>
              )}
            </div>
          )}

          {/* GAME */}
          {tab === 'game' && (
            <div className="space-y-5">
              <SettingRow label="game" hint="five games on the unified engine. All include their canonical phases — bidding for Oh Hell and Wizard, card-passing for Hearts.">
                <div className="flex gap-2 flex-wrap">
                  {Object.values(GAMES).map(g => (
                    <ToggleButton key={g.id} active={settings.gameMode === g.id} onClick={() => onChange({ gameMode: g.id, targetScore: g.defaultTargetScore })}>
                      {g.name}
                    </ToggleButton>
                  ))}
                </div>
              </SettingRow>

              <SettingRow label="target score" hint={GAMES[settings.gameMode]?.lowScoreWins ? 'first to this score LOSES — lowest score wins' : 'how many points to win the game'}>
                <div className="flex gap-2">
                  {(GAMES[settings.gameMode]?.targetScorePresets || [100, 200, 300, 364]).map(v => (
                    <ToggleButton key={v} active={settings.targetScore === v} onClick={() => onChange({ targetScore: v })}>
                      {v}
                    </ToggleButton>
                  ))}
                </div>
              </SettingRow>

              {GAMES[settings.gameMode]?.floorSupported && (
                <SettingRow label="hand floor" hint="hands under 5 points round up to 5 (classic rule)">
                  <div className="flex gap-2">
                    <ToggleButton active={settings.handFloor === true} onClick={() => onChange({ handFloor: true })}>On</ToggleButton>
                    <ToggleButton active={settings.handFloor === false} onClick={() => onChange({ handFloor: false })}>Off</ToggleButton>
                  </div>
                </SettingRow>
              )}

              <SettingRow label="bot speed" hint="how long bots pause before playing">
                <div className="flex gap-2">
                  {['fast', 'normal', 'slow'].map(v => (
                    <ToggleButton key={v} active={settings.botSpeed === v} onClick={() => onChange({ botSpeed: v })}>
                      {v}
                    </ToggleButton>
                  ))}
                </div>
              </SettingRow>
            </div>
          )}

          {/* BOTS — testbed configuration */}
          {tab === 'bots' && (
            <div className="space-y-5">
              <div className="text-xs italic mb-2" style={{ color: 'var(--t-text-dim)', lineHeight: 1.5 }}>
                Configure each seat. Set seat S to a non-Human strategy to enter <span style={{ color: 'var(--t-gold)' }}>observation mode</span> — all four seats play themselves so you can compare bots head-to-head.
              </div>

              {/* Per-seat selectors */}
              {[0, 1, 2, 3].map(seatIdx => {
                const isMySeat = seatIdx === 0;
                const seat0IsHumanNow = settings.seatStrategies[0] === 'human';
                // N/S/E/W — seat 0 = S (you), 1 = W, 2 = N, 3 = E
                const seatPos = ['S', 'W', 'N', 'E'][seatIdx];
                const seatName = isMySeat
                  ? (seat0IsHumanNow ? `Seat ${seatPos} (you)` : `Seat ${seatPos} · ${BOT_NAMES[0]}`)
                  : `Seat ${seatPos} · ${BOT_NAMES[seatIdx]}`;
                const allowedStrategies = isMySeat
                  ? ['human', 'random', 'saboteur', 'heuristic', 'heuristic2', 'lookahead', 'ismcts']
                  : ['random', 'saboteur', 'heuristic', 'heuristic2', 'lookahead', 'ismcts'];
                return (
                  <SettingRow key={seatIdx} label={seatName} hint={BOT_STRATEGIES[settings.seatStrategies[seatIdx]]?.description}>
                    <div className="flex gap-2 flex-wrap">
                      {allowedStrategies.map(stratId => (
                        <ToggleButton
                          key={stratId}
                          active={settings.seatStrategies[seatIdx] === stratId}
                          onClick={() => {
                            const newStrats = [...settings.seatStrategies];
                            newStrats[seatIdx] = stratId;
                            onChange({ seatStrategies: newStrats });
                          }}
                        >
                          {BOT_STRATEGIES[stratId].name}
                        </ToggleButton>
                      ))}
                    </div>
                  </SettingRow>
                );
              })}

              {/* Strategy descriptions */}
              <div className="pt-3 border-t" style={{ borderColor: 'var(--t-border-soft)' }}>
                <div className="text-xs uppercase tracking-widest mb-2" style={{ color: 'var(--t-gold)' }}>strategies</div>
                <div className="space-y-2">
                  {['random', 'saboteur', 'heuristic', 'heuristic2', 'lookahead', 'ismcts'].map(s => (
                    <div key={s} className="flex gap-3 items-baseline">
                      <span className="text-[10px] uppercase tracking-widest px-1.5 py-0.5 rounded shrink-0" style={{
                        color: 'var(--t-gold)',
                        background: 'var(--t-border-soft)',
                        border: '1px solid rgba(201,169,97,0.3)',
                        fontFamily: 'Outfit, sans-serif',
                        minWidth: 50,
                        textAlign: 'center',
                      }}>
                        {BOT_STRATEGIES[s].short}
                      </span>
                      <span className="text-xs italic" style={{ color: 'var(--t-text-dim)', lineHeight: 1.5 }}>
                        {BOT_STRATEGIES[s].description}
                      </span>
                    </div>
                  ))}
                </div>
                {settings.gameMode === 'whist' && (
                  <div className="mt-3 pt-2 border-t text-[11px] italic" style={{
                    color: 'var(--t-text-fade)',
                    fontFamily: 'Outfit, sans-serif',
                    lineHeight: 1.5,
                    borderColor: 'var(--t-border-soft)',
                  }}>
                    In Whist, Tactician and Specialist run identical play logic — the Specialist's two-suit commitment is a Sloppy Seconds concept. Tactician is memory-aware: it consults remaining-trumps and per-opponent voids. Forecaster runs Monte Carlo with the Tactician policy. Saboteur plays the lowest legal card.
                  </div>
                )}
                {settings.gameMode === 'ohHell' && (
                  <div className="mt-3 pt-2 border-t text-[11px] italic" style={{
                    color: 'var(--t-text-fade)',
                    fontFamily: 'Outfit, sans-serif',
                    lineHeight: 1.5,
                    borderColor: 'var(--t-border-soft)',
                  }}>
                    In Oh Hell, Tactician and Specialist share the memory-aware Whist play logic. Forecaster and Strategist use Monte Carlo bid optimization (simulating tricks-to-be-won across many futures and picking the bid with the highest expected payoff). Saboteur deliberately bids extreme values.
                  </div>
                )}
                {settings.gameMode === 'hearts' && (
                  <div className="mt-3 pt-2 border-t text-[11px] italic" style={{
                    color: 'var(--t-text-fade)',
                    fontFamily: 'Outfit, sans-serif',
                    lineHeight: 1.5,
                    borderColor: 'var(--t-border-soft)',
                  }}>
                    Hearts has the inverted objective — minimize points. Tactician avoids points and dumps the queen on opponents when possible. Saboteur deliberately TAKES points (the inverse). Forecaster runs Monte Carlo with the Hearts Tactician policy. Strategist's tree search uses the registry's lowScoreWins flag and rewards itself for ending the hand with fewer points.
                  </div>
                )}
                {settings.gameMode === 'wizard' && (
                  <div className="mt-3 pt-2 border-t text-[11px] italic" style={{
                    color: 'var(--t-text-fade)',
                    fontFamily: 'Outfit, sans-serif',
                    lineHeight: 1.5,
                    borderColor: 'var(--t-border-soft)',
                  }}>
                    Wizard reuses the Whist play family — the special cards are handled by the registry's getLegalMoves (wizards/jesters always legal) and the engine's determineWinner (first wizard wins; jester-led tricks "fix" on the next non-special). Bid logic uses a Wizard-specific heuristic that weights wizards at 0.95 and jesters at 0 expected tricks; Forecaster and Strategist run MC bid optimization with the Wizard payoff function (+20 + 10×bid hit; −10 per trick off when missing).
                  </div>
                )}
              </div>
            </div>
          )}

          {/* VISUAL */}
          {tab === 'visual' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-5">
              <SettingRow label="theme" hint="dark navy felt or warm parchment">
                <div className="flex gap-2">
                  <ToggleButton active={settings.theme === 'night'} onClick={() => onChange({ theme: 'night' })}>Night</ToggleButton>
                  <ToggleButton active={settings.theme === 'light'} onClick={() => onChange({ theme: 'light' })}>Light</ToggleButton>
                </div>
              </SettingRow>

              <SettingRow label="card style" hint="card design variants">
                <div className="flex gap-2">
                  <ToggleButton active={true}>Classic</ToggleButton>
                  <ToggleButton active={false} disabled>Minimal</ToggleButton>
                </div>
              </SettingRow>

              <SettingRow label="reduced motion" hint="disable card hover and transitions">
                <div className="flex gap-2">
                  <ToggleButton active={settings.reducedMotion === false} onClick={() => onChange({ reducedMotion: false })}>Off</ToggleButton>
                  <ToggleButton active={settings.reducedMotion === true} onClick={() => onChange({ reducedMotion: true })}>On</ToggleButton>
                </div>
              </SettingRow>

              <SettingRow label="show running scores" hint="the per-suit panel on the right">
                <div className="flex gap-2">
                  <ToggleButton active={settings.showScoreboard === true} onClick={() => onChange({ showScoreboard: true })}>On</ToggleButton>
                  <ToggleButton active={settings.showScoreboard === false} onClick={() => onChange({ showScoreboard: false })}>Off</ToggleButton>
                </div>
              </SettingRow>

              <SettingRow label="show all hands face-up" hint="reveal opponents' cards — useful for observation and bot debugging">
                <div className="flex gap-2">
                  <ToggleButton active={settings.showAllHands === false} onClick={() => onChange({ showAllHands: false })}>Off</ToggleButton>
                  <ToggleButton active={settings.showAllHands === true} onClick={() => onChange({ showAllHands: true })}>On</ToggleButton>
                </div>
              </SettingRow>

              <SettingRow label="show Strategist reasoning" hint="surface top-3 candidate moves with visit counts when Strategist plays — peek into the search tree">
                <div className="flex gap-2">
                  <ToggleButton active={settings.showBotReasoning === false} onClick={() => onChange({ showBotReasoning: false })}>Off</ToggleButton>
                  <ToggleButton active={settings.showBotReasoning === true} onClick={() => onChange({ showBotReasoning: true })}>On</ToggleButton>
                </div>
              </SettingRow>

              <SettingRow label="bot speech" hint="bots emit short one-line reactions when they play — accessible deliberation transparency in voice form">
                <div className="flex gap-2">
                  <ToggleButton active={settings.showBotSpeech === false} onClick={() => onChange({ showBotSpeech: false })}>Off</ToggleButton>
                  <ToggleButton active={settings.showBotSpeech === true} onClick={() => onChange({ showBotSpeech: true })}>On</ToggleButton>
                </div>
              </SettingRow>
            </div>
          )}

          {/* AUDIO */}
          {/* AUDIO — STUB ONLY, NOT IN TAB BAR. Re-enable by adding to `tabs` array above. */}
          {tab === 'audio' && (
            <div className="space-y-5">
              <div className="text-xs italic" style={{ color: 'var(--t-text-dim)' }}>
                Audio not implemented yet — these controls are placeholders for v0.3.
              </div>

              <SettingRow label="master volume" hint="overall audio level">
                <input
                  type="range" min="0" max="100" value={settings.masterVolume}
                  onChange={(e) => onChange({ masterVolume: parseInt(e.target.value) })}
                  className="w-48"
                  disabled
                />
                <span className="ml-3 text-xs" style={{ fontFamily: 'JetBrains Mono, monospace', color: 'var(--t-text-dim)' }}>
                  {settings.masterVolume}
                </span>
              </SettingRow>

              <SettingRow label="sound effects" hint="card placement, trick collection, trump set">
                <div className="flex gap-2">
                  <ToggleButton active={true} disabled>Off</ToggleButton>
                  <ToggleButton active={false} disabled>On</ToggleButton>
                </div>
              </SettingRow>

              <SettingRow label="ambient music" hint="cardroom atmosphere — laszlo jamf collab tbd">
                <div className="flex gap-2">
                  <ToggleButton active={true} disabled>Off</ToggleButton>
                  <ToggleButton active={false} disabled>On</ToggleButton>
                </div>
              </SettingRow>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t flex justify-between items-center" style={{ borderColor: 'var(--t-border-soft)' }}>
          <div className="text-[10px] uppercase tracking-widest" style={{ color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif' }}>
            <span style={{ color: 'var(--t-text-fade)' }}>esc</span> close · <span style={{ color: 'var(--t-text-fade)' }}>?</span> about trystero
          </div>
          <button
            onClick={onClose}
            className="px-6 py-2 rounded-md uppercase tracking-widest text-xs"
            style={{
              background: 'transparent', color: 'var(--t-gold)',
              border: '1px solid var(--t-gold)', fontFamily: 'Outfit, sans-serif',
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--t-gold)'; e.currentTarget.style.color = '#0a0e1a'; }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = 'var(--t-gold)'; }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function SettingRow({ label, hint, children }) {
  return (
    <div>
      <div className="flex items-end justify-between mb-2">
        <div>
          <div className="uppercase tracking-widest" style={{ color: 'var(--t-gold)', fontFamily: 'Outfit, sans-serif', fontSize: '0.82rem', letterSpacing: '0.16em', fontWeight: 600 }}>
            {label}
          </div>
          {hint && (
            <div className="italic mt-0.5" style={{ color: 'var(--t-text-dim)', fontFamily: 'Outfit, sans-serif', fontSize: '0.78rem' }}>
              {hint}
            </div>
          )}
        </div>
      </div>
      <div className="flex items-center">{children}</div>
    </div>
  );
}

function ToggleButton({ active, onClick, disabled, children }) {
  return (
    <button
      onClick={disabled ? undefined : onClick}
      disabled={disabled}
      className="px-3 py-1.5 rounded uppercase tracking-widest transition-all"
      style={{
        background: active ? 'var(--t-gold)' : 'transparent',
        color: active ? '#0a0e1a' : disabled ? 'var(--t-text-fader)' : 'var(--t-text-2)',
        border: '1px solid',
        borderColor: active ? 'var(--t-gold)' : disabled ? '#2a261c' : 'var(--t-border-mid)',
        fontFamily: 'Outfit, sans-serif',
        fontSize: '0.8rem',
        fontWeight: active ? 700 : 500,
        letterSpacing: '0.1em',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.5 : 1,
        boxShadow: active ? '0 0 0 1px var(--t-gold), 0 2px 10px var(--t-border-strong)' : 'none',
      }}
    >
      {children}
    </button>
  );
}

function StatsPanel({ handHistory, strategies, playerNames, onReset }) {
  // Aggregate
  const N = handHistory.length;
  const totals = [0, 0, 0, 0];
  const wins = [0, 0, 0, 0];
  for (const h of handHistory) {
    for (let i = 0; i < 4; i++) totals[i] += h.scores[i];
    if (h.winner !== null && h.winner !== undefined) wins[h.winner]++;
  }
  const avgs = totals.map(t => t / N);

  return (
    <div className="rounded-xl p-3" style={{
      background: 'var(--t-panel-soft)',
      border: '1px solid rgba(201,169,97,0.2)',
      boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
    }}>
      <div className="flex items-center justify-between mb-2 pb-2 border-b" style={{ borderColor: 'var(--t-border-mid)' }}>
        <div className="text-sm uppercase tracking-widest font-semibold" style={{ color: 'var(--t-gold)', fontFamily: 'Outfit, sans-serif' }}>
          stats · {N} {N === 1 ? 'hand' : 'hands'}
        </div>
        <button onClick={onReset} className="text-[10px] uppercase tracking-widest hover:text-amber-300 transition-colors" style={{ color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif' }}>
          reset
        </button>
      </div>

      {/* Header row */}
      <div className="grid grid-cols-[44px_1fr_1fr_1fr_1fr] gap-1 mb-1.5 text-[11px] uppercase tracking-wider font-semibold" style={{ fontFamily: 'Outfit, sans-serif' }}>
        <div></div>
        {playerNames.map((n, i) => (
          <div key={i} className="text-center" style={{ color: i === 0 ? 'var(--t-gold-mid)' : 'var(--t-text-3)' }}>
            {n.slice(0, 4)}
          </div>
        ))}
      </div>

      {/* Strategies row */}
      <div className="grid grid-cols-[44px_1fr_1fr_1fr_1fr] gap-1 mb-2 items-center" style={{ fontFamily: 'Outfit, sans-serif' }}>
        <div className="text-[10px] uppercase tracking-widest" style={{ color: 'var(--t-text-muted)' }}>strat</div>
        {strategies.map((s, i) => (
          <div key={i} className="text-center text-[10px] uppercase tracking-widest" style={{ color: 'var(--t-gold-mid)' }}>
            {BOT_STRATEGIES[s]?.short || s}
          </div>
        ))}
      </div>

      {/* Hand wins row */}
      <div className="grid grid-cols-[44px_1fr_1fr_1fr_1fr] gap-1 mb-1.5 items-baseline">
        <div className="text-[11px] uppercase tracking-widest" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>wins</div>
        {wins.map((w, i) => {
          const maxWins = Math.max(...wins);
          const isLeader = w === maxWins && w > 0;
          return (
            <div key={i} className="text-center" style={{ fontFamily: 'JetBrains Mono, monospace', color: isLeader ? 'var(--t-gold-mid)' : 'var(--t-text-2)', fontWeight: isLeader ? 700 : 500, lineHeight: 1.05 }}>
              <div style={{ fontSize: '1.1rem' }}>{w}</div>
              <div className="text-[10px]" style={{ color: 'var(--t-text-fade)' }}>
                {Math.round(w / N * 100)}%
              </div>
            </div>
          );
        })}
      </div>

      {/* Avg score row */}
      <div className="grid grid-cols-[44px_1fr_1fr_1fr_1fr] gap-1 mb-1.5 items-baseline">
        <div className="text-[11px] uppercase tracking-widest" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>avg</div>
        {avgs.map((a, i) => {
          const maxAvg = Math.max(...avgs);
          const isLeader = a === maxAvg && a > 0;
          return (
            <div key={i} className="text-center" style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '1rem', color: isLeader ? 'var(--t-gold-mid)' : 'var(--t-text-2)', fontWeight: isLeader ? 700 : 500 }}>
              {a.toFixed(1)}
            </div>
          );
        })}
      </div>

      {/* Total points row */}
      <div className="grid grid-cols-[44px_1fr_1fr_1fr_1fr] gap-1 items-baseline">
        <div className="text-[11px] uppercase tracking-widest" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>total</div>
        {totals.map((t, i) => (
          <div key={i} className="text-center" style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: '0.85rem', color: 'var(--t-text-muted)' }}>
            {t}
          </div>
        ))}
      </div>

      {/* Win bars (visual) */}
      <div className="mt-2.5 pt-2 border-t" style={{ borderColor: 'var(--t-border-mid)' }}>
        <div className="text-[10px] uppercase tracking-widest mb-1.5" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>
          win share
        </div>
        <div className="flex h-2.5 rounded-full overflow-hidden" style={{ background: 'var(--t-border-soft)' }}>
          {wins.map((w, i) => {
            const pct = (w / N) * 100;
            const bgColors = ['var(--t-gold-mid)', '#a89060', '#7a6a48', '#4a4030'];
            return pct > 0 ? (
              <div key={i} style={{ width: `${pct}%`, background: bgColors[i], transition: 'width 0.3s' }} title={`${playerNames[i]}: ${w}`} />
            ) : null;
          })}
        </div>
      </div>
    </div>
  );
}


// =====================================================
// MAIN APP
// =====================================================
function App() {
  const [game, setGame] = useState(() => dealNewHand(null, 'sloppySeconds'));
  const [trumpFlash, setTrumpFlash] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showWelcome, setShowWelcome] = useState(true);     // first-session welcome / re-openable via header help button
  const [settings, setSettings] = useState({
    gameMode: 'sloppySeconds',  // 'sloppySeconds' | 'whist' | 'ohHell' | 'hearts'
    targetScore: 300,
    handFloor: true,
    botSpeed: 'normal',
    reducedMotion: false,
    showScoreboard: true,
    showBotReasoning: false,    // when on, surfaces Strategist's top candidates
    showBotSpeech: true,        // when on, bots emit one-line reactions per play
    masterVolume: 50,
    seatStrategies: ['human', 'heuristic', 'heuristic', 'heuristic'],
    showAllHands: false,
    paused: false,
    theme: 'night', // 'night' | 'light'
  });
  const updateSettings = (patch) => setSettings(s => ({ ...s, ...patch }));
  const timeoutRef = useRef(null);
  const stepOnceRef = useRef(false);
  const tournamentRef = useRef(null);
  const lastRecordedSummaryRef = useRef(null);
  const [handHistory, setHandHistory] = useState([]); // [{handNumber, scores: [4], winner: idx}, ...]
  const [tournamentState, setTournamentState] = useState(null); // {target, completed} | null
  // Snapshot shown when a tournament completes naturally. null = no modal.
  // {handHistory, target, strategies, players}
  const [tournamentSummaryData, setTournamentSummaryData] = useState(null);
  // Last Strategist deliberation, for optional reasoning peek UI.
  // {playerIdx, gameMode, candidates: [{cardId, suit, rank, visits, meanValue}], chosen, timestamp} | null.
  const [lastBotReasoning, setLastBotReasoning] = useState(null);
  // Per-seat speech bubble — one entry per seat, {text, at} or null.
  // Refreshed whenever that bot commits a play. The BotPanel checks freshness
  // (< 4 seconds) at render time and hides stale entries.
  const [botSpeech, setBotSpeech] = useState([null, null, null, null]);
  // Hearts passing: temporary selection of 3 cards before commit.
  // Set of card ids the human has clicked. Reset when phase leaves 'passing'.
  const [humanPassSelection, setHumanPassSelection] = useState(new Set());

  // Inject Google Fonts
  useEffect(() => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,600;1,400;1,600&family=Outfit:wght@300;400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap';
    document.head.appendChild(link);
    return () => { document.head.removeChild(link); };
  }, []);

  // Sync seat 0 display name with its current strategy: "You" when human, a Pynchon
  // name when bot. The underlying player object stays stable; we just patch the name
  // when the strategy changes (e.g. user toggles to all-bot observation mode) OR
  // when a fresh deal resets the name to the hardcoded "You" default.
  useEffect(() => {
    const desiredName = settings.seatStrategies[0] === 'human' ? 'You' : BOT_NAMES[0];
    setGame(g => g.players[0].name === desiredName ? g : {
      ...g,
      players: g.players.map((p, i) => i === 0 ? { ...p, name: desiredName } : p),
    });
  }, [settings.seatStrategies[0], game.players[0].name, game.handNumber]);

  // Theme variables — applied inline on App root for guaranteed cascade & live updates.
  // (Tested approach: avoids any timing/parse issues with global <style> CSS variable blocks.)
  const themeVars = settings.theme === 'light' ? {
    // TRYSTERO LIGHT — warm parchment + soft green felt + deep amber accents
    '--t-bg': '#ede4cf',
    '--t-modal-bg': '#f5edd8',
    '--t-modal-backdrop': 'rgba(40, 30, 15, 0.55)',
    '--t-panel': 'rgba(255, 250, 240, 0.92)',     // bumped from 0.75 — was disappearing into felt
    '--t-panel-soft': 'rgba(255, 250, 240, 0.78)', // bumped from 0.45
    '--t-hand-bar': 'rgba(60, 40, 20, 0.05)',
    '--t-text': '#1a1408',
    '--t-text-2': '#2a2418',
    '--t-text-3': '#4a4232',
    '--t-text-muted': '#6a6450',
    '--t-text-dim': '#8a8470',
    '--t-text-fade': '#9a8c70',
    '--t-text-fader': '#b8ad94',
    // Gold tokens — deeper amber for cream contrast
    '--t-gold': '#8a6920',                   // primary gold accent (was #c9a961 in dark)
    '--t-gold-bright': '#a8843c',            // bright accent (was #f4dc8e)
    '--t-gold-mid': '#967520',               // mid (was #e8c971)
    // Gold-tinted borders — stronger alphas on cream
    '--t-border-soft': 'rgba(140, 100, 30, 0.20)',     // was rgba(201,169,97,0.10-0.15)
    '--t-border-mid': 'rgba(140, 100, 30, 0.35)',      // was rgba(201,169,97,0.20-0.28)
    '--t-border-strong': 'rgba(140, 100, 30, 0.55)',   // was rgba(201,169,97,0.35-0.55)
    // Felt
    '--t-felt-grad-1': '#d8d0bc',
    '--t-felt-grad-2': '#c0b89e',
    '--t-felt-1': 'rgba(170, 195, 158, 0.65)',
    '--t-felt-2': 'rgba(180, 175, 145, 0.40)',
    '--t-felt-3': 'rgba(220, 215, 195, 0.15)',
    '--t-felt-shadow': 'rgba(60, 50, 30, 0.18)',
    '--t-felt-pattern': 'rgba(140, 100, 30, 0.06)',
    '--t-felt-border': 'rgba(140, 100, 40, 0.45)',
    // Warm red — for red suit symbols, score warnings
    '--t-red': '#a04040',           // deeper red for cream contrast (was #e87070 in dark)
  } : {
    // TRYSTERO NIGHT (default) — dark navy + gold + cream
    '--t-bg': '#06080f',
    '--t-modal-bg': '#0e1426',
    '--t-modal-backdrop': 'rgba(0, 0, 0, 0.85)',
    '--t-panel': 'rgba(10, 14, 25, 0.65)',
    '--t-panel-soft': 'rgba(10, 14, 25, 0.55)',
    '--t-hand-bar': 'rgba(255, 255, 255, 0.03)',
    '--t-text': '#fff8e0',
    '--t-text-2': '#e8e2d5',
    '--t-text-3': '#d8cfb8',
    '--t-text-muted': '#b8ac90',
    '--t-text-dim': '#9a9078',
    '--t-text-fade': '#7a7460',
    '--t-text-fader': '#605a48',
    // Gold tokens — original night values
    '--t-gold': '#c9a961',
    '--t-gold-bright': '#f4dc8e',
    '--t-gold-mid': '#e8c971',
    // Gold-tinted borders — original night alphas (gold over dark)
    '--t-border-soft': 'rgba(201, 169, 97, 0.15)',
    '--t-border-mid': 'rgba(201, 169, 97, 0.25)',
    '--t-border-strong': 'rgba(201, 169, 97, 0.45)',
    // Felt
    '--t-felt-grad-1': '#131a2e',
    '--t-felt-grad-2': '#0a0e1a',
    '--t-felt-1': 'rgba(56, 78, 66, 0.50)',
    '--t-felt-2': 'rgba(20, 28, 42, 0.7)',
    '--t-felt-3': 'rgba(10, 14, 25, 0.9)',
    '--t-felt-shadow': 'rgba(0, 0, 0, 0.55)',
    '--t-felt-pattern': 'rgba(201, 169, 97, 0.035)',
    '--t-felt-border': 'rgba(201, 169, 97, 0.25)',
    // Warm red — for red suit symbols, score warnings
    '--t-red': '#e87070',
  };

  // Bot turn driver — handles passing (Hearts), bidding (Oh Hell), and playing phases
  useEffect(() => {
    if (game.phase !== 'passing' && humanPassSelection.size > 0) {
      setHumanPassSelection(new Set());
    }
  }, [game.phase]);

  useEffect(() => {
    if (game.phase !== 'playing' && game.phase !== 'bidding' && game.phase !== 'passing') return;
    if (showWelcome) return;     // hold bots while welcome modal is up
    const tournamentActive = !!tournamentRef.current?.active;
    const isObsModePaused = settings.paused && !seat0IsHuman && !tournamentActive;

    // Passing phase (Hearts): all players simultaneously pick 3 cards. Bots
    // commit theirs after a brief delay; the human commits via UI selection.
    // When all 4 are committed, applyPassSwap rearranges hands and transitions
    // to 'playing'.
    if (game.phase === 'passing') {
      // Find a bot who hasn't committed yet
      const pendingBots = [0, 1, 2, 3].filter(i =>
        settings.seatStrategies[i] !== 'human' && !game.passSelections[i]
      );
      if (pendingBots.length === 0) {
        // All bots done; if all 4 selections are committed (human inclusive
        // or no-human), apply the swap after a short reveal pause.
        // During tournaments (Run 10/50/200) the reveal pause is skipped for speed.
        const allDone = game.passSelections.every(s => s !== null);
        if (allDone) {
          const revealDelay = tournamentActive ? 0 : 400;
          timeoutRef.current = setTimeout(() => {
            setGame(prev => applyPassSwap(prev, settings.gameMode));
          }, revealDelay);
        }
        return () => clearTimeout(timeoutRef.current);
      }
      // Have a bot commit — dispatch through registry so the engine isn't
      // tied to any particular game.
      if (isObsModePaused && !stepOnceRef.current) return;
      const botIdx = pendingBots[0];
      const delay = tournamentActive ? 0 : Math.max(150, BOT_SPEED_MS[settings.botSpeed] / 2);
      const gameRules = GAMES[settings.gameMode];
      timeoutRef.current = setTimeout(() => {
        if (stepOnceRef.current) stepOnceRef.current = false;
        const passStrategy = settings.seatStrategies[botIdx];
        const picks = gameRules.passChoose(passStrategy, botIdx, game);
        setGame(prev => {
          const newSelections = [...prev.passSelections];
          newSelections[botIdx] = picks;
          return { ...prev, passSelections: newSelections };
        });
        // Pass-phase speech — the Hearts pass is a meaningful moment, so the
        // bot voices it. Strategist/Forecaster mention the MC eval mechanics;
        // Tactician mentions its heuristic; Random shrugs.
        if (!tournamentActive) {
          const line = pickBotSpeech(passStrategy, 'pass');
          if (line) {
            setBotSpeech(prev => {
              const next = [...prev];
              next[botIdx] = { text: line, at: Date.now() };
              return next;
            });
          }
        }
      }, delay);
      return () => clearTimeout(timeoutRef.current);
    }

    // Bidding phase: each player bids in turn (currentPlayer === bidder).
    if (game.phase === 'bidding') {
      const biddingStrategy = settings.seatStrategies[game.bidder];
      if (biddingStrategy === 'human') return; // wait for UI input
      if (isObsModePaused && !stepOnceRef.current) return;
      const delay = tournamentActive ? 0 : Math.max(120, BOT_SPEED_MS[settings.botSpeed] / 2);
      timeoutRef.current = setTimeout(() => {
        if (stepOnceRef.current) stepOnceRef.current = false;
        const bid = pickBid(biddingStrategy, game.bidder, game);
        applyBid(game.bidder, bid);
        // Bid-phase speech — Oh Hell only. The bid is a public commitment so
        // hearing the bot's reasoning is satisfying. Bots can incorporate the
        // bid value in their line via context (e.g., "Bid four. Confident.").
        if (!tournamentActive) {
          const line = pickBotSpeech(biddingStrategy, 'bid', { bid });
          if (line) {
            const bidderIdx = game.bidder;
            setBotSpeech(prev => {
              const next = [...prev];
              next[bidderIdx] = { text: line, at: Date.now() };
              return next;
            });
          }
        }
      }, delay);
      return () => clearTimeout(timeoutRef.current);
    }

    // Playing phase
    if (game.trick.plays.length === 4) {
      if (isObsModePaused) return; // stay paused between tricks too
      const trickResolveDelay = tournamentActive ? 0 : 1400;
      // Pre-compute trick-won speech for the winning seat (if a bot) — fires
      // concurrent with resolveTrick. Queen-of-spades drop in Hearts gets its
      // own line bucket because the moment deserves a sharper reaction.
      let trickSpeech = null;
      if (!tournamentActive) {
        const winnerIdx = determineWinner(game.trick.plays, game.trick.leadSuit, game.trump.suit);
        const winnerStrategy = settings.seatStrategies[winnerIdx];
        if (winnerStrategy && winnerStrategy !== 'human') {
          const queenInTrick = settings.gameMode === 'hearts' && game.trick.plays.some(p =>
            p.card.suit === 'spades' && p.card.rank === 12
          );
          const event = queenInTrick ? 'queenDrop' : 'trickWon';
          const line = pickBotSpeech(winnerStrategy, event);
          if (line) trickSpeech = { winnerIdx, line };
        }
      }
      timeoutRef.current = setTimeout(() => {
        if (trickSpeech) {
          setBotSpeech(prev => {
            const next = [...prev];
            next[trickSpeech.winnerIdx] = { text: trickSpeech.line, at: Date.now() };
            return next;
          });
        }
        resolveTrick();
      }, trickResolveDelay);
      return () => clearTimeout(timeoutRef.current);
    }
    const currentStrategy = settings.seatStrategies[game.currentPlayer];
    if (currentStrategy !== 'human') {
      if (isObsModePaused && !stepOnceRef.current) return;
      const delay = tournamentActive ? 0 : BOT_SPEED_MS[settings.botSpeed];
      timeoutRef.current = setTimeout(() => {
        if (stepOnceRef.current) stepOnceRef.current = false;
        const playerIdx = game.currentPlayer;
        // Pass game with gameMode included so Hearts lead-restriction etc fire correctly.
        const card = pickCard(currentStrategy, playerIdx, { ...game, gameMode: settings.gameMode }, settings.gameMode);
        // If Strategist just played, capture its reasoning for optional UI display.
        // We always populate this; the UI conditionally renders based on settings.showBotReasoning.
        if (currentStrategy === 'ismcts') {
          const reasoning = mctsLastReasoning.get(playerIdx);
          if (reasoning) {
            setLastBotReasoning({ playerIdx, ...reasoning });
          }
        }
        // Personality layer: pick a speech line for the bot. May be null (silence).
        // Skipped during tournament runs to avoid pointless work on the hot path.
        // Event selection: Wizard mode promotes wizard/jester plays to their own
        // event types so the line buckets fire — these are big moments and the
        // generic "play" bucket doesn't have material for them.
        if (!tournamentActive) {
          let event = 'play';
          if (card.suit === 'wizard')      event = 'wizardPlay';
          else if (card.suit === 'jester') event = 'jesterPlay';
          const line = pickBotSpeech(currentStrategy, event);
          if (line) {
            setBotSpeech(prev => {
              const next = [...prev];
              next[playerIdx] = { text: line, at: Date.now() };
              return next;
            });
          }
        }
        playCard(playerIdx, card);
      }, delay);
      return () => clearTimeout(timeoutRef.current);
    }
  }, [game, settings.paused, showWelcome]);

  // Apply a bid for one player; if all four bids are in, transition to playing.
  function applyBid(playerIdx, bid) {
    setGame(prev => {
      if (prev.phase !== 'bidding') return prev;
      const newBids = [...(prev.bids || [null, null, null, null])];
      newBids[playerIdx] = bid;
      const allBidded = newBids.every(b => b !== null);
      if (allBidded) {
        return {
          ...prev,
          bids: newBids,
          phase: 'playing',
          bidder: null,
          message: `All bids in. ${prev.players[prev.currentPlayer].name} leads.`,
        };
      }
      const nextBidder = (playerIdx + 1) % 4;
      return {
        ...prev,
        bids: newBids,
        bidder: nextBidder,
        message: `${prev.players[playerIdx].name} bids ${bid}. ${prev.players[nextBidder].name} bids next.`,
      };
    });
  }

  function playCard(playerIdx, card) {
    setGame(prev => {
      const newPlayers = prev.players.map((p, i) =>
        i === playerIdx ? { ...p, hand: p.hand.filter(c => c.id !== card.id) } : p
      );
      const newPlays = [...prev.trick.plays, { playerIdx, card }];
      const newLeadSuit = nextLeadSuit(prev.trick.leadSuit, card);

      // Game-specific trump/break update (SS: emergence from second-suit-broken;
      // Whist: no-op since trump fixed at deal)
      const gameRules = GAMES[settings.gameMode] || GAMES.sloppySeconds;
      const stateUpdate = gameRules.onCardPlayed({
        trump: prev.trump,
        breakStatus: prev.breakStatus,
        handNumber: prev.handNumber,
        plays: newPlays,
        leadSuit: newLeadSuit,
        card,
      });
      const newTrump = stateUpdate.trump;
      const newBreakStatus = stateUpdate.breakStatus;
      const trumpJustSet = stateUpdate.trumpJustSet;

      return {
        ...prev,
        players: newPlayers,
        trick: { leadSuit: newLeadSuit, plays: newPlays },
        currentPlayer: (prev.currentPlayer + 1) % 4,
        trump: newTrump,
        breakStatus: newBreakStatus,
        message: trumpJustSet ? `${SUIT_NAME[newTrump.suit]} are now trump.` : prev.message,
        _trumpJustSet: trumpJustSet,
      };
    });
  }

  function resolveTrick() {
    setGame(prev => {
      const winnerIdx = determineWinner(prev.trick.plays, prev.trick.leadSuit, prev.trump.suit);
      const wonCards = prev.trick.plays.map(p => p.card);
      const newPlayers = prev.players.map((p, i) =>
        i === winnerIdx ? { ...p, wonCards: [...p.wonCards, ...wonCards] } : p
      );

      const handDone = newPlayers[0].hand.length === 0;
      // Snapshot of just-resolved trick for the "last trick" peek display.
      const lastTrick = {
        plays: prev.trick.plays.map(p => ({ playerIdx: p.playerIdx, card: p.card })),
        leadSuit: prev.trick.leadSuit,
        trumpSuit: prev.trump.suit,
        winnerIdx,
      };
      // Append to permanent hand history (consumed by computeTableMemory).
      // Same shape as lastTrick — extensible: future games (Hearts, Spades) can
      // add fields without changing the schema for existing games.
      const newCompletedTricks = [...prev.completedTricks, lastTrick];

      if (handDone) {
        // Game-specific scoring (SS: second-place rule + optional floor;
        // Whist: tricks won; Oh Hell: bid-vs-actual; Hearts: hearts + Q♠).
        const gameRules = GAMES[settings.gameMode] || GAMES.sloppySeconds;
        const summary = gameRules.computeHandScores(
          newPlayers,
          gameRules.floorSupported && settings.handFloor,
          { bids: prev.bids }
        );
        const finalPlayers = newPlayers.map((p, i) => ({
          ...p, gameScore: p.gameScore + summary.handScores[i],
        }));
        // Game-over and winner determination is game-aware:
        //   • Most games: first to targetScore wins (highest score = winner).
        //   • Hearts (lowScoreWins): first to targetScore LOSES — lowest score wins.
        let gameOver = false;
        let winnerIdx2 = -1;
        if (gameRules.lowScoreWins) {
          const maxScore = Math.max(...finalPlayers.map(p => p.gameScore));
          gameOver = maxScore >= settings.targetScore;
          if (gameOver) {
            const minScore = Math.min(...finalPlayers.map(p => p.gameScore));
            winnerIdx2 = finalPlayers.findIndex(p => p.gameScore === minScore);
          }
        } else {
          const maxScore = Math.max(...finalPlayers.map(p => p.gameScore));
          gameOver = maxScore >= settings.targetScore;
          if (gameOver) winnerIdx2 = finalPlayers.findIndex(p => p.gameScore === maxScore);
        }

        // Note: stat-recording is done by a separate useEffect (see below).
        const inTournament = !!tournamentRef.current?.active;
        const suppressModal = inTournament;
        return {
          ...prev,
          players: finalPlayers,
          trick: { leadSuit: null, plays: [] },
          completedTricks: newCompletedTricks,
          lastTrick: null, // hand done — clear; lastTrick is only useful within a hand
          currentPlayer: winnerIdx,
          trickWinner: winnerIdx,
          phase: gameOver ? 'gameover' : 'handend',
          showSummary: !suppressModal,
          summaryData: summary,
          gameWinnerIdx: gameOver ? winnerIdx2 : null,
          message: `${prev.players[winnerIdx].name} takes the trick.`,
        };
      }

      return {
        ...prev,
        players: newPlayers,
        trick: { leadSuit: null, plays: [] },
        completedTricks: newCompletedTricks,
        lastTrick,
        currentPlayer: winnerIdx,
        trickWinner: winnerIdx,
        message: `${prev.players[winnerIdx].name} takes the trick. ${prev.players[winnerIdx].name} leads.`,
      };
    });
  }

  function nextHand() {
    setGame(prev => prev.phase === 'gameover'
      ? dealNewHand(null, settings.gameMode)
      : dealNewHand(prev, settings.gameMode));
  }

  // Tournament: auto-play N hands at 0 delay, no modals
  function startTournament(numHands) {
    tournamentRef.current = { active: true, completed: 0, target: numHands };
    setTournamentState({ target: numHands, completed: 0 });
    // Don't reset handHistory — accumulate across consecutive runs that share
    // the same seat strategies. The summary filters by matching strategies, so
    // changes in seat config don't pollute the cumulative stats.
    // Force a fresh game with current settings
    setGame(dealNewHand(null, settings.gameMode));
  }

  // Batched / fast tournament: simulate hands in pure JS (no React state per hand),
  // yielding to the event loop between batches so progress can render. Used by
  // Run 1000 since the React-driven path is rendering-bottlenecked.
  // Requires observation mode (no human in seat 0); the caller gates the button.
  function startBatchTournament(numHands) {
    tournamentRef.current = { active: true, completed: 0, target: numHands, batched: true };
    setTournamentState({ target: numHands, completed: 0, eta: null });

    // Cancel any queued bot turn from prior state
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }

    const startTime = Date.now();
    const accumulatedRunHistory = [];
    const gameMode = settings.gameMode;
    const strategies = [...settings.seatStrategies];
    const stratSig = JSON.stringify(strategies);
    const playerNames = game.players.map(p => ({ name: p.name }));
    const applyFloor = settings.handFloor;
    const target = numHands;
    let handsRemaining = numHands;
    const BATCH_SIZE = 10;

    function runBatch() {
      // Allow external stop via stopTournament()
      if (!tournamentRef.current?.active || !tournamentRef.current?.batched) return;
      const thisBatch = Math.min(BATCH_SIZE, handsRemaining);
      for (let i = 0; i < thisBatch; i++) {
        const handNum = numHands - handsRemaining + i + 1;
        const r = simulateOneHandPure(gameMode, strategies, applyFloor);
        accumulatedRunHistory.push({
          handNumber: handNum,
          scores: r.handScores,
          winner: r.winner,
          strategies,
        });
      }
      handsRemaining -= thisBatch;
      const completed = numHands - handsRemaining;
      tournamentRef.current.completed = completed;
      const elapsed = Date.now() - startTime;
      const etaSec = handsRemaining > 0 && completed > 0
        ? Math.ceil((elapsed / completed) * handsRemaining / 1000)
        : 0;
      setTournamentState(t => t ? { ...t, completed, eta: etaSec } : null);

      if (handsRemaining > 0) {
        setTimeout(runBatch, 0);
      } else {
        // Commit history and surface the summary modal
        setHandHistory(prev => {
          const newAccumulated = [...prev, ...accumulatedRunHistory];
          const matchingCumulative = newAccumulated.filter(h => JSON.stringify(h.strategies) === stratSig);
          setTournamentSummaryData({
            thisRunHistory: accumulatedRunHistory,
            cumulativeHistory: matchingCumulative,
            players: playerNames,
            strategies,
            target,
          });
          return newAccumulated;
        });
        tournamentRef.current = null;
        setTournamentState(null);
        // Reset for clean state when summary closes
        setGame(dealNewHand(null, gameMode));
      }
    }

    // Yield once so the initial tournamentState renders before computation begins
    setTimeout(runBatch, 0);
  }

  function stopTournament({ skipModalRestore = false } = {}) {
    tournamentRef.current = null;
    setTournamentState(null);
    if (skipModalRestore) return;
    // If we stopped while at hand-end or game-over, the summary modal was suppressed —
    // restore it now so the user has feedback and a way to continue. If summaryData
    // is missing for some reason, deal a fresh hand instead of leaving state stuck.
    setGame(g => {
      if (g.phase !== 'handend' && g.phase !== 'gameover') return g;
      if (g.summaryData) return { ...g, showSummary: true };
      // No summaryData — recover by dealing a fresh hand
      return g.phase === 'gameover' ? dealNewHand(null, settings.gameMode) : dealNewHand(g, settings.gameMode);
    });
  }

  // Game-switch hard reset: when settings.gameMode changes, wipe history,
  // stop any tournament, dismiss any tournament summary, cancel any queued
  // bot timeouts, reset all refs that hold stale references, and deal a
  // fresh hand in the new game. Different games have apples-and-oranges
  // scoring, so cumulative stats can't be meaningfully shared across them.
  const prevGameModeRef = useRef(settings.gameMode);
  useEffect(() => {
    if (prevGameModeRef.current === settings.gameMode) return;
    prevGameModeRef.current = settings.gameMode;
    // Cancel any pending bot timeout from the old game
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    // Stop any in-flight tournament
    if (tournamentRef.current?.active) {
      tournamentRef.current = null;
      setTournamentState(null);
    }
    // Reset refs that may hold stale references
    lastRecordedSummaryRef.current = null;
    stepOnceRef.current = false;
    // Clear modals and history
    setTournamentSummaryData(null);
    setHandHistory([]);
    setTrumpFlash(false);
    setBotSpeech([null, null, null, null]); // don't bleed Hearts lines into Whist, etc.
    setLastBotReasoning(null);  // Strategist's reasoning panel — stale data on
    // mode change shows Hearts moves while you're in Wizard. Clear it.
    // Deal fresh hand in new mode
    setGame(dealNewHand(null, settings.gameMode));
  }, [settings.gameMode]);

  // Keyboard shortcuts: Esc closes modals, ? or , opens settings
  useEffect(() => {
    function handleKey(e) {
      // Don't intercept when typing in an input
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (e.key === 'Escape') {
        if (showWelcome) { setShowWelcome(false); return; }
        if (showSettings) { setShowSettings(false); return; }
        if (tournamentSummaryData) { /* leave it — explicit Close required */ return; }
        if (game.showSummary) { /* leave it — summary requires explicit continue */ return; }
      }
      if (showWelcome || showSettings || game.showSummary || tournamentSummaryData) return;
      if (e.key === '?') {
        setShowWelcome(true);
      } else if (e.key === ',') {
        setShowSettings(true);
      }
    }
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [showSettings, game.showSummary, showWelcome, tournamentSummaryData]);

  // Auto-advance hands in tournament mode
  useEffect(() => {
    if (!tournamentRef.current?.active) return;
    if (game.phase !== 'handend' && game.phase !== 'gameover') return;
    // We just finished a hand
    tournamentRef.current.completed++;
    // Capture values BEFORE the setter runs and BEFORE stopTournament nulls the ref.
    // The setter function is processed asynchronously by React; if we read
    // tournamentRef.current.completed inside it, we crash because stopTournament
    // (called below) sets tournamentRef.current = null.
    const completed = tournamentRef.current.completed;
    const target = tournamentRef.current.target;
    setTournamentState(t => t ? { ...t, completed } : null);
    if (completed >= target) {
      // Tournament natural completion. Build summaries:
      //   thisRunHistory = last `target` matching entries (this tournament's hands)
      //   cumulativeHistory = ALL matching entries (across consecutive runs)
      // Construct the full N-entry history by appending the in-flight summary
      // if the recorder hasn't yet processed it. Apply the same winner rule as
      // the recorder so the data is consistent (game-aware: low-score-wins for
      // Hearts, otherwise high-score-wins).
      let finalHandWinner = null;
      if (game.summaryData) {
        const fs = game.summaryData.handScores;
        const gameRules = GAMES[settings.gameMode] || GAMES.sloppySeconds;
        if (gameRules.lowScoreWins) {
          const fmin = Math.min(...fs);
          const tiedAtBottom = fs.filter(s => s === fmin).length;
          if (tiedAtBottom === 1) finalHandWinner = fs.indexOf(fmin);
        } else {
          const fmax = Math.max(...fs);
          const tiedAtTop = fs.filter(s => s === fmax).length;
          if (fmax > 0 && tiedAtTop === 1) finalHandWinner = fs.indexOf(fmax);
        }
      }
      const lastEntryAlreadyRecorded = lastRecordedSummaryRef.current === game.summaryData;
      const stratSig = JSON.stringify(settings.seatStrategies);
      const accumulated = lastEntryAlreadyRecorded
        ? handHistory
        : [...handHistory, {
            handNumber: game.handNumber,
            scores: game.summaryData ? game.summaryData.handScores : [0, 0, 0, 0],
            winner: finalHandWinner,
            strategies: [...settings.seatStrategies],
          }];
      const matching = accumulated.filter(h => JSON.stringify(h.strategies) === stratSig);
      const thisRun = matching.slice(-target);
      setTournamentSummaryData({
        thisRunHistory: thisRun,
        cumulativeHistory: matching,
        target,
        strategies: [...settings.seatStrategies],
        players: game.players.map(p => ({ name: p.name })),
      });
      stopTournament({ skipModalRestore: true });
      return;
    }
    // Next hand
    const t = setTimeout(() => {
      // Re-check: tournament might have been stopped between scheduling and firing
      if (!tournamentRef.current?.active) return;
      setGame(prev => prev.phase === 'gameover' ? dealNewHand(null, settings.gameMode) : dealNewHand(prev, settings.gameMode));
    }, 0);
    return () => clearTimeout(t);
  }, [game.phase, game.handNumber]);

  // Record per-hand stats when a hand finishes. Deduplicated by summaryData
  // reference (lastRecordedSummaryRef declared at top with other refs), which
  // is a fresh object per hand and survives game resets during tournaments
  // where handNumber would otherwise collide.
  useEffect(() => {
    if (game.phase !== 'handend' && game.phase !== 'gameover') return;
    if (!game.summaryData) return;
    if (lastRecordedSummaryRef.current === game.summaryData) return;
    lastRecordedSummaryRef.current = game.summaryData;
    const handScores = game.summaryData.handScores;
    // Hand winner is determined by game scoring direction:
    //   • Most games: unique HIGHEST scorer wins. If tied at top or top=0
    //     (everyone whiffed in Oh Hell), no winner credited.
    //   • Hearts (lowScoreWins): unique LOWEST scorer wins. If tied at bottom,
    //     no winner credited. Score 0 IS valid (shoot-the-moon shooter).
    const gameRules = GAMES[settings.gameMode] || GAMES.sloppySeconds;
    let handWinner = null;
    if (gameRules.lowScoreWins) {
      const minScore = Math.min(...handScores);
      const tiedAtBottom = handScores.filter(s => s === minScore).length;
      handWinner = (tiedAtBottom === 1) ? handScores.indexOf(minScore) : null;
    } else {
      const maxScore = Math.max(...handScores);
      const tiedAtTop = handScores.filter(s => s === maxScore).length;
      // Same logic as simulator: negativeScoresCanWin (Wizard) allows
      // least-bad-miss to win; default behavior gates on maxScore > 0.
      const validScore = gameRules.negativeScoresCanWin ? true : maxScore > 0;
      handWinner = (validScore && tiedAtTop === 1) ? handScores.indexOf(maxScore) : null;
    }
    setHandHistory(h => [...h, {
      handNumber: game.handNumber,
      scores: handScores,
      winner: handWinner,
      strategies: [...settings.seatStrategies],
    }]);
  }, [game.phase, game.summaryData]);

  // SAFETY NET: if we end up at hand-end / game-over with no modal and no active
  // tournament, force the modal so the user has a way to continue.
  // Belt-and-suspenders: if we're somehow at handend/gameover with no summaryData
  // (state corruption), recover by dealing a fresh hand after a short delay.
  useEffect(() => {
    if (game.phase !== 'handend' && game.phase !== 'gameover') return;
    if (game.showSummary) return;
    if (tournamentRef.current?.active) return;
    if (tournamentSummaryData) return; // tournament summary is showing — leave it
    if (game.summaryData) {
      // Normal case: data is present, just need to surface the modal
      setGame(g => ({ ...g, showSummary: true }));
      return;
    }
    // Recovery: phase says hand/game ended but we have no scores. Re-deal.
    const t = setTimeout(() => {
      if (tournamentRef.current?.active) return;
      setGame(prev => prev.phase === 'gameover' ? dealNewHand(null, settings.gameMode) : dealNewHand(prev, settings.gameMode));
    }, 250);
    return () => clearTimeout(t);
  }, [game.phase, game.showSummary, game.handNumber, game.summaryData, tournamentSummaryData]);

  function resetStats() {
    setHandHistory([]);
  }

  function pauseToggle() {
    updateSettings({ paused: !settings.paused });
  }
  function stepOnce() {
    stepOnceRef.current = true;
    // Re-trigger the bot effect by toggling something; pause stays on
    setGame(g => ({ ...g })); // shallow re-trigger
  }

  // ---- HUMAN PLAY ----
  const seat0IsHuman = settings.seatStrategies[0] === 'human';
  // For Hearts, also enforce the lead-restriction (no leading hearts before broken).
  const humanLegal = seat0IsHuman && game.currentPlayer === 0 && game.trick.plays.length < 4
    ? new Set(getLegalMovesFor(game, 0, settings.gameMode).map(c => c.id))
    : new Set();

  // Hearts passing: is seat 0 the human, in passing phase, not yet committed?
  const isHumanPassing = seat0IsHuman && game.phase === 'passing' &&
    game.passSelections && !game.passSelections[0];
  // After commit, show a "waiting on other players" state until phase advances.
  const humanPassCommitted = seat0IsHuman && game.phase === 'passing' &&
    game.passSelections && !!game.passSelections[0];

  function handleHumanCardClick(card) {
    if (isHumanPassing) {
      // Toggle pass selection (up to 3)
      setHumanPassSelection(prev => {
        const next = new Set(prev);
        if (next.has(card.id)) {
          next.delete(card.id);
        } else if (next.size < 3) {
          next.add(card.id);
        }
        return next;
      });
      return;
    }
    if (!humanLegal.has(card.id)) return;
    playCard(0, card);
  }

  // Commit the human's pass selection. Picks the 3 selected cards by id.
  function commitHumanPass() {
    if (!isHumanPassing || humanPassSelection.size !== 3) return;
    const cards = game.players[0].hand.filter(c => humanPassSelection.has(c.id));
    setGame(prev => {
      const newSelections = [...prev.passSelections];
      newSelections[0] = cards;
      return { ...prev, passSelections: newSelections };
    });
    setHumanPassSelection(new Set());
  }

  const isMyTurn = seat0IsHuman && game.currentPlayer === 0 && game.trick.plays.length < 4 && game.phase === 'playing';
  const isObserving = !seat0IsHuman;
  const trickFull = game.trick.plays.length === 4;
  const trickWinnerIdx = trickFull ? determineWinner(game.trick.plays, game.trick.leadSuit, game.trump.suit) : null;
  const trickExplanation = trickFull ? explainTrickWinner(game.trick.plays, game.trick.leadSuit, game.trump.suit) : null;
  const trickWinnerCard = trickFull ? game.trick.plays[trickWinnerIdx].card : null;

  // Compute current trick number (1..handSize)
  const handSize = GAMES[settings.gameMode]?.handSize || 13;
  const cardsWonTotal = game.players.reduce((s, p) => s + p.wonCards.length, 0);
  const tricksDone = Math.floor(cardsWonTotal / 4);
  const currentTrickNumber = Math.min(tricksDone + 1, handSize);

  return (
    <div className="h-screen w-full flex flex-col overflow-hidden" style={{
      ...themeVars,
      background: 'radial-gradient(ellipse at top, var(--t-felt-grad-1) 0%, var(--t-felt-grad-2) 60%, var(--t-bg) 100%)',
      color: 'var(--t-text-2)',
      fontFamily: 'Outfit, sans-serif',
      transition: 'background 0.5s ease',
    }}>
      {settings.reducedMotion && (
        <style>{`
          * { transition-duration: 0s !important; animation-duration: 0s !important; }
          .hover\\:-translate-y-3:hover { transform: none !important; }
        `}</style>
      )}
      <div className="max-w-[1900px] w-full mx-auto px-4 py-2 flex-1 flex flex-col min-h-0">

        {/* HEADER */}
        <header className="flex items-center justify-between mb-1.5 pb-1.5 border-b shrink-0" style={{ borderColor: 'var(--t-border-soft)' }}>
          <div className="flex items-center gap-3">
            <div style={{ color: 'var(--t-gold)' }}>
              <PostHorn size={26} />
            </div>
            <div className="flex items-baseline gap-3">
              <div className="leading-none" style={{
                fontFamily: 'Cormorant Garamond, serif',
                fontStyle: 'italic',
                fontWeight: 600,
                fontSize: '1.55rem',
                color: 'var(--t-text)',
                letterSpacing: '0.01em',
              }}>
                {GAMES[settings.gameMode]?.name || 'Sloppy Seconds'}
              </div>
              <div className="text-[10px] uppercase tracking-[0.28em]" style={{ color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif' }}>
                powered by <span style={{ color: 'var(--t-gold)', fontWeight: 600, letterSpacing: '0.22em' }}>Trystero</span> · v2.7
              </div>
            </div>
          </div>
          <div className="flex items-center gap-4">
            {/* RECOVERY: always-visible Continue button when phase is handend/gameover.
                If the modal somehow doesn't show, the user can still advance the game. */}
            {(game.phase === 'handend' || game.phase === 'gameover') && (
              <button
                onClick={() => {
                  // If a tournament's still running, kill it; then show modal or advance
                  if (tournamentRef.current?.active) {
                    stopTournament();
                  } else if (!game.showSummary && game.summaryData) {
                    setGame(g => ({ ...g, showSummary: true }));
                  } else {
                    nextHand();
                  }
                }}
                className="px-3 py-1.5 rounded-md uppercase tracking-widest text-xs transition-colors"
                style={{
                  background: 'var(--t-gold)', color: '#0a0e1a',
                  border: '1px solid var(--t-gold)',
                  fontFamily: 'Outfit, sans-serif',
                  fontWeight: 600,
                  letterSpacing: '0.14em',
                }}
                title="Continue to next hand"
              >
                {game.phase === 'gameover' ? 'New Game →' : 'Continue →'}
              </button>
            )}
            <div className="text-right">
              <div className="text-[11px] uppercase tracking-widest" style={{ color: 'var(--t-text-dim)' }}>hand</div>
              <div className="text-2xl leading-none" style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', color: 'var(--t-gold)' }}>
                № {game.handNumber}
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setShowWelcome(true)}
                className="p-1.5 rounded-md transition-colors"
                style={{ color: 'var(--t-text-dim)', border: '1px solid var(--t-border-mid)' }}
                onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--t-gold)'; e.currentTarget.style.borderColor = 'var(--t-gold)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--t-text-dim)'; e.currentTarget.style.borderColor = 'var(--t-border-mid)'; }}
                title="About Trystero · How to Play"
              >
                <HelpIcon size={18} />
              </button>
              <button
                onClick={() => setShowSettings(true)}
                className="p-1.5 rounded-md transition-colors"
                style={{ color: 'var(--t-text-dim)', border: '1px solid var(--t-border-mid)' }}
                onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--t-gold)'; e.currentTarget.style.borderColor = 'var(--t-gold)'; }}
                onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--t-text-dim)'; e.currentTarget.style.borderColor = 'var(--t-border-mid)'; }}
                title="Settings"
              >
                <GearIcon size={18} />
              </button>
            </div>
          </div>
        </header>

        {/* MAIN LAYOUT — outer 2-col [left-major | scoreboard]; left-major has stats+table on top, hand bar on bottom */}
        <div className={`flex-1 grid grid-cols-1 ${settings.showScoreboard ? 'lg:grid-cols-[1fr_270px]' : ''} gap-4 min-h-0`}>

          {/* LEFT-MAJOR: stats + table on top, hand bar on bottom (so the hand spans full width below them) */}
          <div className="flex flex-col gap-3 min-h-0">

            {/* TOP ROW: meta panel + felt table */}
            <div className={`flex-1 grid grid-cols-1 ${settings.showScoreboard ? 'lg:grid-cols-[290px_1fr]' : ''} gap-3 min-h-0`}>

          {/* LEFT: META PANEL — observation controls, stats */}
          {settings.showScoreboard && (
            <div className="hidden lg:flex flex-col gap-3 min-h-0 overflow-y-auto">
              {/* Observation controls — visible only in observation mode */}
              {!seat0IsHuman && (
                <div className="rounded-xl p-3" style={{
                  background: 'var(--t-panel-soft)',
                  border: '1px solid rgba(201,169,97,0.2)',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
                }}>
                  <div className="text-xs uppercase tracking-widest mb-2.5 pb-1.5 border-b" style={{
                    color: 'var(--t-gold)', borderColor: 'var(--t-border-mid)', fontFamily: 'Outfit, sans-serif',
                  }}>
                    observation
                  </div>
                  <div className="flex gap-1.5 mb-2">
                    <button onClick={pauseToggle} className="flex-1 py-1.5 text-[11px] uppercase tracking-widest rounded transition-colors"
                      style={{
                        background: settings.paused ? 'var(--t-gold)' : 'transparent',
                        color: settings.paused ? '#0a0e1a' : 'var(--t-gold)',
                        border: '1px solid var(--t-gold)',
                        fontFamily: 'Outfit, sans-serif',
                      }}>
                      {settings.paused ? '▶ Resume' : '⏸ Pause'}
                    </button>
                    {settings.paused && (
                      <button onClick={stepOnce} className="flex-1 py-1.5 text-[11px] uppercase tracking-widest rounded transition-colors"
                        style={{
                          background: 'transparent', color: 'var(--t-gold)',
                          border: '1px solid var(--t-gold)', fontFamily: 'Outfit, sans-serif',
                        }}>
                        Step ▷
                      </button>
                    )}
                  </div>
                  {!tournamentState ? (
                    <div className="flex flex-col gap-1.5">
                      <div className="flex gap-1.5">
                        <button onClick={() => startTournament(10)} className="flex-1 py-1.5 text-[11px] uppercase tracking-widest rounded"
                          style={{ background: 'transparent', color: 'var(--t-text-dim)', border: '1px solid rgba(201,169,97,0.3)', fontFamily: 'Outfit, sans-serif' }}>
                          Run 10
                        </button>
                        <button onClick={() => startTournament(50)} className="flex-1 py-1.5 text-[11px] uppercase tracking-widest rounded"
                          style={{ background: 'transparent', color: 'var(--t-text-dim)', border: '1px solid rgba(201,169,97,0.3)', fontFamily: 'Outfit, sans-serif' }}>
                          Run 50
                        </button>
                        <button onClick={() => startTournament(200)} className="flex-1 py-1.5 text-[11px] uppercase tracking-widest rounded"
                          style={{ background: 'transparent', color: 'var(--t-text-dim)', border: '1px solid rgba(201,169,97,0.3)', fontFamily: 'Outfit, sans-serif' }}>
                          Run 200
                        </button>
                      </div>
                      <button
                        onClick={() => seat0IsHuman ? null : startBatchTournament(1000)}
                        disabled={seat0IsHuman}
                        title={seat0IsHuman ? 'Run 1000 is observation-only — set seat S to a bot strategy' : 'Fast batch simulation (no per-hand rendering)'}
                        className="w-full py-1.5 text-[11px] uppercase tracking-widest rounded transition-colors"
                        style={{
                          background: 'transparent',
                          color: seat0IsHuman ? 'var(--t-text-fade)' : 'var(--t-gold-mid)',
                          border: `1px solid ${seat0IsHuman ? 'var(--t-border-soft)' : 'rgba(201,169,97,0.55)'}`,
                          fontFamily: 'Outfit, sans-serif',
                          cursor: seat0IsHuman ? 'not-allowed' : 'pointer',
                          opacity: seat0IsHuman ? 0.5 : 1,
                        }}
                      >
                        Run 1000 <span style={{ fontSize: '0.65rem', letterSpacing: '0.1em', opacity: 0.7, marginLeft: 4 }}>(fast)</span>
                      </button>
                    </div>
                  ) : (
                    <div>
                      <div className="text-[10px] uppercase tracking-widest mb-1 flex items-center justify-between" style={{ color: 'var(--t-text-dim)', fontFamily: 'Outfit, sans-serif' }}>
                        <span>tournament: {tournamentState.completed} / {tournamentState.target}</span>
                        {tournamentState.eta != null && tournamentState.eta > 0 && (
                          <span style={{ color: 'var(--t-text-fade)' }}>~{tournamentState.eta}s</span>
                        )}
                      </div>
                      <div className="h-1 rounded-full overflow-hidden mb-2" style={{ background: 'var(--t-border-soft)' }}>
                        <div className="h-full transition-all duration-100" style={{
                          width: `${(tournamentState.completed / tournamentState.target) * 100}%`,
                          background: 'var(--t-gold)',
                        }} />
                      </div>
                      <button onClick={stopTournament} className="w-full py-1 text-[10px] uppercase tracking-widest rounded"
                        style={{ background: 'transparent', color: '#a04040', border: '1px solid rgba(160,64,64,0.5)', fontFamily: 'Outfit, sans-serif' }}>
                        Stop
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Stats panel */}
              {handHistory.length > 0 && (
                <StatsPanel
                  handHistory={handHistory}
                  strategies={settings.seatStrategies}
                  playerNames={game.players.map(p => p.name)}
                  onReset={resetStats}
                />
              )}

              {/* Empty-state placeholder when no stats yet and not observing */}
              {handHistory.length === 0 && seat0IsHuman && (
                <div className="px-2 py-6 text-center" style={{ color: 'var(--t-text-fade)' }}>
                  <div style={{ fontSize: '0.95rem', fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', lineHeight: 1.5 }}>
                    we await silent<br/>tristero's empire
                  </div>
                  <div className="text-[10px] uppercase tracking-[0.25em] mt-3" style={{ color: 'var(--t-text-fader)', fontFamily: 'Outfit, sans-serif' }}>
                    stats appear after one hand
                  </div>
                </div>
              )}
            </div>
          )}

          {/* CENTER: TABLE */}
          <div className="flex flex-col gap-2 min-h-0">

            {/* THE FELT TABLE — flexes to fill available space */}
            <div className="relative rounded-3xl flex-1 min-h-[320px]" style={{
              background: `
                radial-gradient(circle at 25% 25%, var(--t-felt-pattern) 1px, transparent 1.5px),
                radial-gradient(circle at 75% 75%, var(--t-felt-pattern) 1px, transparent 1.5px),
                radial-gradient(ellipse at center, var(--t-felt-1) 0%, var(--t-felt-1) 25%, var(--t-felt-2) 55%, var(--t-felt-3) 80%, transparent 100%),
                radial-gradient(ellipse 90% 70% at 50% 50%, transparent 0%, transparent 50%, rgba(0,0,0,0.15) 85%, rgba(0,0,0,0.30) 100%),
                linear-gradient(135deg, var(--t-felt-grad-1) 0%, var(--t-felt-grad-2) 100%)
              `,
              backgroundSize: '28px 28px, 28px 28px, 100% 100%, 100% 100%, 100% 100%',
              backgroundPosition: '0 0, 14px 14px, 0 0, 0 0, 0 0',
              border: '1px solid var(--t-felt-border)',
              boxShadow: 'inset 0 0 140px var(--t-felt-shadow), inset 0 0 50px rgba(0,0,0,0.25), 0 8px 24px rgba(0, 0, 0, 0.4)',
            }}>

              {/* Trick counter — top-left */}
              <div className="absolute top-3 left-4 text-xs uppercase tracking-widest" style={{
                color: 'var(--t-text-dim)', fontFamily: 'Outfit, sans-serif',
              }}>
                trick {currentTrickNumber} / {handSize}
              </div>

              {/* Lead suit reminder — top-right */}
              {game.trick.leadSuit && game.trick.plays.length > 0 && !trickFull && (
                <div className="absolute top-3 right-4 text-xs uppercase tracking-widest" style={{
                  color: 'var(--t-text-dim)', fontFamily: 'Outfit, sans-serif',
                }}>
                  led: <span className="text-lg ml-1" style={{ color: IS_RED[game.trick.leadSuit] ? '#a04040' : 'var(--t-gold)' }}>
                    {SUIT_SYM[game.trick.leadSuit]}
                  </span>
                </div>
              )}

              {/* Strategist reasoning peek — top-right, when enabled.
                  Surfaces the search tree's top candidates after each Strategist
                  play. Lets you see what the bot was actually deliberating: which
                  cards got the most attention (visit count) and which lines paid
                  off (mean value). */}
              {settings.showBotReasoning && lastBotReasoning && lastBotReasoning.candidates.length > 0 && (
                <div className="absolute top-12 right-4 hidden lg:block" style={{
                  width: 232,
                  background: 'var(--t-panel)',
                  border: '1px solid var(--t-border-mid)',
                  borderRadius: 8,
                  padding: '8px 10px',
                  fontFamily: 'Outfit, sans-serif',
                }}>
                  <div className="flex items-baseline justify-between mb-1.5">
                    <span className="text-[10px] uppercase tracking-widest" style={{ color: 'var(--t-gold)' }}>
                      Strategist · {game.players[lastBotReasoning.playerIdx].name}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {lastBotReasoning.candidates.slice(0, 5).map((c, i) => {
                      const isChosen = c.cardId === lastBotReasoning.chosen;
                      const totalVisits = lastBotReasoning.candidates.reduce((s, x) => s + x.visits, 0) || 1;
                      const pct = (c.visits / totalVisits * 100).toFixed(0);
                      return (
                        <div key={c.cardId} className="flex items-baseline gap-2 text-[11px]" style={{
                          color: isChosen ? 'var(--t-gold-bright)' : 'var(--t-text-3)',
                          fontFamily: 'JetBrains Mono, monospace',
                        }}>
                          <span style={{ width: 16, opacity: 0.6 }}>{isChosen ? '▶' : ' '}</span>
                          <span style={{ width: 32, color:
                            c.suit === 'wizard' ? '#c9b67e' :    // gold for wizard
                            c.suit === 'jester' ? 'var(--t-text-fade)' :  // dim for jester
                            IS_RED[c.suit] ? '#c04040' :
                            (isChosen ? 'var(--t-gold-bright)' : 'var(--t-text-3)') }}>
                            {RANK_LABEL(c.rank, c.suit)}{SUIT_SYM[c.suit]}
                          </span>
                          <span style={{ width: 38, color: 'var(--t-text-dim)' }}>
                            {c.visits}v
                          </span>
                          <span style={{ width: 32, color: 'var(--t-text-dim)' }}>
                            {pct}%
                          </span>
                          <span style={{ color: 'var(--t-text-dim)' }}>
                            {c.meanValue >= 0 ? '+' : ''}{c.meanValue.toFixed(1)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  <div className="text-[9px] mt-1.5 pt-1 border-t" style={{
                    color: 'var(--t-text-fade)',
                    borderColor: 'var(--t-border-soft)',
                  }}>
                    visits · selected % · {GAMES[settings.gameMode]?.mctsRewardLabel || 'mean reward'}
                  </div>
                </div>
              )}

              {/* Top bot — Pierce (player 2 = North) */}
              <div className="absolute top-3 left-1/2 -translate-x-1/2 w-[380px] hidden lg:block" style={{ height: 130 }}>
                <BotPanel
                  player={game.players[2]}
                  seat="top"
                  seatLabel="N"
                  strategy={settings.seatStrategies[2]}
                  showHand={settings.showAllHands}
                  isActive={game.currentPlayer === 2 && game.phase === 'playing' && !trickFull}
                  isDealer={game.dealerIndex === 2}
                  speech={settings.showBotSpeech ? botSpeech[2] : null}

                  hasBidding={GAMES[settings.gameMode]?.hasBiddingPhase && game.bids}

                  bid={game.bids ? game.bids[2] : null}

                  tricks={Math.floor((game.players[2].wonCards.length || 0) / 4)}
                />
              </div>

              {/* Left bot — Oedipa (player 1 = West) */}
              <div className="absolute left-3 top-1/2 -translate-y-1/2 w-[130px] hidden lg:block">
                <BotPanel
                  player={game.players[1]}
                  seat="left"
                  seatLabel="W"
                  strategy={settings.seatStrategies[1]}
                  showHand={settings.showAllHands}
                  isActive={game.currentPlayer === 1 && game.phase === 'playing' && !trickFull}
                  isDealer={game.dealerIndex === 1}
                  speech={settings.showBotSpeech ? botSpeech[1] : null}

                  hasBidding={GAMES[settings.gameMode]?.hasBiddingPhase && game.bids}

                  bid={game.bids ? game.bids[1] : null}

                  tricks={Math.floor((game.players[1].wonCards.length || 0) / 4)}
                />
              </div>

              {/* Right bot — Mucho (player 3 = East) */}
              <div className="absolute right-3 top-1/2 -translate-y-1/2 w-[130px] hidden lg:block">
                <BotPanel
                  player={game.players[3]}
                  seat="right"
                  seatLabel="E"
                  strategy={settings.seatStrategies[3]}
                  showHand={settings.showAllHands}
                  isActive={game.currentPlayer === 3 && game.phase === 'playing' && !trickFull}
                  isDealer={game.dealerIndex === 3}
                  speech={settings.showBotSpeech ? botSpeech[3] : null}

                  hasBidding={GAMES[settings.gameMode]?.hasBiddingPhase && game.bids}

                  bid={game.bids ? game.bids[3] : null}

                  tricks={Math.floor((game.players[3].wonCards.length || 0) / 4)}
                />
              </div>

              {/* Mobile fallback — bots in a row at top */}
              <div className="lg:hidden absolute top-3 left-3 right-3 grid grid-cols-3 gap-2">
                {[
                  { idx: 1, label: 'W' },
                  { idx: 2, label: 'N' },
                  { idx: 3, label: 'E' },
                ].map(({ idx, label }) => (
                  <BotPanel
                    key={idx}
                    player={game.players[idx]}
                    seat="top"
                    seatLabel={label}
                    strategy={settings.seatStrategies[idx]}
                    showHand={settings.showAllHands}
                    isActive={game.currentPlayer === idx && game.phase === 'playing' && !trickFull}
                    isDealer={game.dealerIndex === idx}
                    speech={settings.showBotSpeech ? botSpeech[idx] : null}
                    hasBidding={GAMES[settings.gameMode]?.hasBiddingPhase && game.bids}
                    bid={game.bids ? game.bids[idx] : null}
                    tricks={Math.floor((game.players[idx].wonCards.length || 0) / 4)}
                  />
                ))}
              </div>

              {/* TRICK CENTER */}
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
                   style={{ width: 380, height: 280 }}>
                <TrickArea
                  plays={game.trick.plays}
                  players={game.players}
                  leadSuit={game.trick.leadSuit}
                  justResolved={trickFull}
                  winnerIdx={trickWinnerIdx}
                  trumpSuit={game.trump.suit}
                  lastTrick={game.lastTrick}
                />
              </div>

              {/* Bottom strip: trump/hearts-broken indicators + status/winner all in one band.
                  SS: emergent-trump tracking ('ineligible' / 'no breaks yet').
                  Whist & Oh Hell: trump is fixed at deal, just show the suit.
                  Hearts: no trump — show hearts-broken state instead. */}
              <div className="absolute bottom-3 left-0 right-0 flex flex-col items-center gap-1.5">
                <div className="flex items-center justify-center gap-5 text-sm">
                  {GAMES[settings.gameMode]?.hasEmergentTrump ? (
                    <>
                      {game.trump.ineligible ? (
                        <div className="flex items-center gap-2" style={{ color: 'var(--t-text-dim)', fontFamily: 'Outfit, sans-serif' }}>
                          <span className="uppercase tracking-widest text-[10px]">ineligible</span>
                          <span className="text-xl" style={{ color: IS_RED[game.trump.ineligible] ? '#a04040' : 'var(--t-text-fade)' }}>
                            {SUIT_SYM[game.trump.ineligible]}
                          </span>
                        </div>
                      ) : (
                        <div style={{ color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif' }} className="text-[11px] uppercase tracking-widest">no breaks yet</div>
                      )}
                      <div className="w-px h-4" style={{ background: 'var(--t-border-mid)' }} />
                      {game.trump.suit ? (
                        <div className="flex items-center gap-2">
                          <span className="uppercase tracking-widest text-[10px]" style={{ color: 'var(--t-gold)', fontFamily: 'Outfit, sans-serif' }}>trump</span>
                          <span className="text-2xl" style={{ color: IS_RED[game.trump.suit] ? '#a04040' : 'var(--t-gold)' }}>
                            {SUIT_SYM[game.trump.suit]}
                          </span>
                        </div>
                      ) : (
                        <div style={{ color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif' }} className="text-[11px] uppercase tracking-widest">trump not set</div>
                      )}
                    </>
                  ) : settings.gameMode === 'hearts' ? (
                    // Hearts: no trump; instead track hearts-broken state (the
                    // analogous game-state condition — when hearts can be led).
                    game.breakStatus?.heartsBroken ? (
                      <div className="flex items-center gap-2">
                        <span className="uppercase tracking-widest text-[10px]" style={{ color: 'var(--t-gold)', fontFamily: 'Outfit, sans-serif' }}>hearts broken</span>
                        <span className="text-2xl" style={{ color: '#a04040' }}>♥</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2" style={{ color: 'var(--t-text-fade)', fontFamily: 'Outfit, sans-serif' }}>
                        <span className="uppercase tracking-widest text-[10px]">hearts</span>
                        <span className="text-[11px] uppercase tracking-widest">not yet broken</span>
                      </div>
                    )
                  ) : (
                    // Whist & Oh Hell: trump is fixed at deal — just show it
                    game.trump.suit && (
                      <div className="flex items-center gap-2">
                        <span className="uppercase tracking-widest text-[10px]" style={{ color: 'var(--t-gold)', fontFamily: 'Outfit, sans-serif' }}>trump</span>
                        <span className="text-2xl" style={{ color: IS_RED[game.trump.suit] ? '#a04040' : 'var(--t-gold)' }}>
                          {SUIT_SYM[game.trump.suit]}
                        </span>
                      </div>
                    )
                  )}
                </div>

                {/* Status / winner readout */}
                {trickFull && trickWinnerCard ? (
                  <div className="text-center" style={{ fontFamily: 'Outfit, sans-serif' }}>
                    <div>
                      <span style={{
                        fontFamily: 'Cormorant Garamond, serif',
                        fontStyle: 'italic',
                        fontSize: '1.25rem',
                        color: 'var(--t-text-2)',
                      }}>
                        {game.players[trickWinnerIdx].name}
                      </span>
                      <span style={{ color: 'var(--t-text-dim)', fontSize: '0.95rem' }}> {trickWinnerIdx === 0 && seat0IsHuman ? 'take' : 'takes'} the trick</span>
                      <span style={{ color: 'var(--t-text-fade)', margin: '0 10px' }}>·</span>
                      <span style={{
                        fontFamily: 'JetBrains Mono, monospace',
                        color: IS_RED[trickWinnerCard.suit] ? '#a04040' : 'var(--t-text-2)',
                        fontSize: '0.85rem',
                      }}>
                        {RANK_LABEL(trickWinnerCard.rank, trickWinnerCard.suit)}{SUIT_SYM[trickWinnerCard.suit]}
                      </span>
                      <span style={{ color: 'var(--t-text-fade)', margin: '0 8px' }}>·</span>
                      <span className="uppercase tracking-widest text-xs" style={{ color: trickExplanation.reason === 'trump' ? 'var(--t-gold)' : 'var(--t-text-dim)' }}>
                        {trickExplanation.label}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="text-lg" style={{
                    color: isMyTurn ? 'var(--t-gold-bright)' : 'var(--t-text-muted)',
                    fontFamily: 'JetBrains Mono, monospace',
                    fontWeight: isMyTurn ? 600 : 400,
                  }}>
                    {isMyTurn
                      ? '— your turn —'
                      : game.trick.plays.length === 0
                        ? `${game.players[game.currentPlayer].name} leads`
                        : `${game.players[game.currentPlayer].name} is playing…`}
                  </div>
                )}
              </div>
            </div>
          </div>
            </div>
            {/* end TOP ROW (inner grid) */}

            {/* HAND BAR — spans full width of LEFT-MAJOR (i.e. stats + table columns) */}
            <div className="rounded-xl px-4 py-2 shrink-0" style={{
              background: 'var(--t-hand-bar)',
              border: '1px solid',
              borderColor: (isMyTurn || (isObserving && game.currentPlayer === 0 && !trickFull && game.phase === 'playing')) ? 'var(--t-gold)' : 'var(--t-border-soft)',
              boxShadow: isMyTurn
                ? '0 0 28px rgba(201,169,97,0.28), 0 4px 12px rgba(0,0,0,0.3)'
                : (isObserving && game.currentPlayer === 0 && !trickFull && game.phase === 'playing')
                  ? '0 0 18px rgba(201,169,97,0.18), 0 4px 12px rgba(0,0,0,0.3)'
                  : '0 4px 12px rgba(0,0,0,0.2)',
              transition: 'all 0.3s',
            }}>
              {/* Bid prompt — appears ABOVE the hand bar so cards stay visible */}
              {game.phase === 'bidding' && game.bidder === 0 && seat0IsHuman && (() => {
                // Hook rule: if seat 0 is the last bidder, certain bids are illegal.
                const forbidden = forbiddenHookBid(0, game);
                return (
                  <div className="flex items-center gap-3 mb-2 pb-2 border-b" style={{ borderColor: 'var(--t-border-soft)' }}>
                    <div className="text-[11px] uppercase tracking-[0.22em] font-semibold shrink-0" style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif' }}>
                      bid<span className="ml-1.5" style={{ color: 'var(--t-text-muted)', letterSpacing: '0.04em', textTransform: 'none', fontWeight: 400 }}>
                        (tricks you'll take{forbidden !== null ? ` — ${forbidden} would total to hand size, hook rule forbids` : ''}):
                      </span>
                    </div>
                    <div className="flex gap-1.5 flex-wrap flex-1">
                      {Array.from({ length: game.players[0].hand.length + 1 }, (_, n) => {
                        const isForbidden = n === forbidden;
                        return (
                          <button key={n}
                            onClick={isForbidden ? undefined : () => applyBid(0, n)}
                            disabled={isForbidden}
                            className="px-2.5 py-1 rounded text-sm font-bold transition-colors"
                            style={{
                              background: 'var(--t-panel)',
                              border: '1px solid ' + (isForbidden ? 'var(--t-border-mid)' : 'var(--t-gold)'),
                              color: isForbidden ? 'var(--t-text-fade)' : 'var(--t-gold-bright)',
                              fontFamily: 'JetBrains Mono, monospace',
                              cursor: isForbidden ? 'not-allowed' : 'pointer',
                              opacity: isForbidden ? 0.4 : 1,
                              textDecoration: isForbidden ? 'line-through' : 'none',
                              minWidth: 32,
                            }}
                            onMouseEnter={isForbidden ? undefined : (e) => { e.currentTarget.style.background = 'var(--t-gold)'; e.currentTarget.style.color = '#0a0e1a'; }}
                            onMouseLeave={isForbidden ? undefined : (e) => { e.currentTarget.style.background = 'var(--t-panel)'; e.currentTarget.style.color = 'var(--t-gold-bright)'; }}
                          >
                            {n}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Pass prompt — Hearts. Appears ABOVE the hand bar; cards selected by clicking. */}
              {isHumanPassing && (
                <div className="flex items-center gap-3 mb-2 pb-2 border-b" style={{ borderColor: 'var(--t-border-soft)' }}>
                  <div className="text-[11px] uppercase tracking-[0.22em] font-semibold shrink-0" style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif' }}>
                    pass {game.passDirection}<span className="ml-1.5" style={{ color: 'var(--t-text-muted)', letterSpacing: '0.04em', textTransform: 'none', fontWeight: 400 }}>
                      — click 3 cards ({humanPassSelection.size}/3 selected)
                    </span>
                  </div>
                  <button
                    onClick={commitHumanPass}
                    disabled={humanPassSelection.size !== 3}
                    className="px-3 py-1 rounded text-sm font-bold transition-colors"
                    style={{
                      background: humanPassSelection.size === 3 ? 'var(--t-gold)' : 'var(--t-panel)',
                      border: '1px solid var(--t-gold)',
                      color: humanPassSelection.size === 3 ? '#0a0e1a' : 'var(--t-gold-bright)',
                      fontFamily: 'Outfit, sans-serif',
                      cursor: humanPassSelection.size === 3 ? 'pointer' : 'not-allowed',
                      opacity: humanPassSelection.size === 3 ? 1 : 0.55,
                      letterSpacing: '0.15em',
                      fontSize: '0.8rem',
                    }}
                  >
                    Pass
                  </button>
                </div>
              )}

              {/* Pass waiting — Hearts. After human commits, wait for the bots. */}
              {humanPassCommitted && (
                <div className="flex items-center gap-3 mb-2 pb-2 border-b" style={{ borderColor: 'var(--t-border-soft)' }}>
                  <div className="text-[11px] uppercase tracking-[0.22em] font-semibold shrink-0" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>
                    your pick ready — waiting for the others
                  </div>
                  <div className="flex gap-1 ml-auto">
                    {[1, 2, 3].map(i => (
                      <span key={i} className="text-[10px] uppercase tracking-widest" style={{
                        color: game.passSelections?.[i] ? 'var(--t-gold-mid)' : 'var(--t-text-fade)',
                        fontFamily: 'Outfit, sans-serif',
                      }}>
                        {game.players[i].name.slice(0, 4)} {game.passSelections?.[i] ? '✓' : '…'}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex items-center gap-3">
                {/* Left: identity column */}
                <div className="flex flex-col shrink-0" style={{ minWidth: 130 }}>
                  <div className="flex items-baseline gap-2">
                    <span className="text-[11px] uppercase tracking-[0.18em] font-semibold leading-none rounded" style={{
                      color: 'var(--t-gold-bright)',
                      background: 'var(--t-border-soft)',
                      border: '1px solid rgba(201,169,97,0.45)',
                      fontFamily: 'Outfit, sans-serif',
                      padding: '2px 5px',
                    }}>
                      S
                    </span>
                    <div className="text-2xl leading-none" style={{ fontFamily: 'Cormorant Garamond, serif', fontStyle: 'italic', color: 'var(--t-text)' }}>
                      {game.players[0].name}
                    </div>
                    <div className="text-2xl font-light leading-none" style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif' }}>
                      {game.players[0].gameScore}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                    {!seat0IsHuman && (
                      <span className="text-[11px] uppercase tracking-widest rounded font-semibold leading-none" style={{
                        color: 'var(--t-gold-mid)',
                        background: 'var(--t-border-soft)',
                        border: '1px solid rgba(201,169,97,0.35)',
                        fontFamily: 'Outfit, sans-serif',
                        padding: '2px 6px',
                      }}>
                        {BOT_STRATEGIES[settings.seatStrategies[0]].short}
                      </span>
                    )}
                    {game.dealerIndex === 0 && (
                      <span className="text-[12px] uppercase tracking-widest font-semibold leading-none" style={{ color: 'var(--t-text-muted)' }}>dealer</span>
                    )}
                    {isMyTurn && (
                      <span className="text-[12px] uppercase tracking-widest animate-pulse font-semibold leading-none" style={{ color: 'var(--t-gold-mid)', fontFamily: 'Outfit, sans-serif' }}>
                        ◆ your turn
                      </span>
                    )}
                    {GAMES[settings.gameMode]?.hasBiddingPhase && game.bids && (
                      <BidBadge
                        bid={game.bids[0]}
                        tricks={Math.floor((game.players[0].wonCards.length || 0) / 4)}
                        variant="wide"
                      />
                    )}
                  </div>
                  {/* Seat 0 speech bubble — observation mode only (when seat 0 is a
                      bot). The human at seat 0 doesn't get speech (they have their
                      own mind). */}
                  {!seat0IsHuman && settings.showBotSpeech && botSpeech[0] &&
                    (Date.now() - botSpeech[0].at) < 4000 && (
                    <div
                      className="text-[12px] leading-tight mt-1.5"
                      style={{
                        fontFamily: 'Cormorant Garamond, serif',
                        fontStyle: 'italic',
                        color: 'var(--t-text-2)',
                      }}
                    >
                      {`“${botSpeech[0].text}”`}
                    </div>
                  )}
                </div>
                {/* Right: cards (always visible) */}
                <div className="flex gap-1.5 justify-center flex-nowrap overflow-x-auto flex-1">
                  {game.players[0].hand.map(card => {
                    // During passing: card is clickable to toggle selection until 3 chosen,
                    // then only previously-selected cards are clickable (to deselect).
                    // After commit: nothing is clickable in hand.
                    const isSelected = humanPassSelection.has(card.id);
                    const canClickToSelect = isHumanPassing &&
                      (isSelected || humanPassSelection.size < 3);
                    return (
                      <PlayingCard
                        key={card.id}
                        card={card}
                        onClick={
                          isMyTurn ? handleHumanCardClick :
                          canClickToSelect ? handleHumanCardClick :
                          undefined
                        }
                        disabled={
                          isMyTurn ? !humanLegal.has(card.id) :
                          isHumanPassing ? !canClickToSelect :
                          true
                        }
                        dimmed={
                          (isMyTurn && !humanLegal.has(card.id)) ||
                          (isHumanPassing && !isSelected && humanPassSelection.size >= 3) ||
                          (humanPassCommitted && !game.passSelections[0].some(s => s.id === card.id))
                        }
                        highlighted={isSelected || (humanPassCommitted && game.passSelections[0].some(s => s.id === card.id))}
                        size="md"
                      />
                    );
                  })}
                  {game.players[0].hand.length === 0 && (
                    <div className="text-sm uppercase tracking-widest py-6" style={{ color: 'var(--t-text-fade)' }}>
                      hand played out
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
          {/* end LEFT-MAJOR */}

          {/* RIGHT: SCOREBOARD (mode-branched) */}
          {settings.showScoreboard && (
          <div className="space-y-2 min-h-0 overflow-y-auto">
            {GAMES[settings.gameMode]?.scoreboardKind === 'suit' ? (
              <ScoreBoard players={game.players} trump={game.trump} />
            ) : GAMES[settings.gameMode]?.scoreboardKind === 'hearts' ? (
              <HeartsRunningBoard players={game.players} />
            ) : (
              <TricksBoard
                players={game.players}
                trump={game.trump}
                bids={game.bids}
                gameMode={settings.gameMode}
              />
            )}

            {GAMES[settings.gameMode]?.suitPulseEnabled && (
              <SuitPulse players={game.players} trickPlays={game.trick.plays} />
            )}

            {/* Game progress */}
            <div className="rounded-xl p-2.5" style={{
              background: 'var(--t-panel)',
              border: '1px solid rgba(201,169,97,0.28)',
              boxShadow: '0 4px 12px rgba(0,0,0,0.35)',
            }}>
              <div className="text-sm uppercase tracking-widest mb-1.5 pb-1 border-b font-semibold" style={{
                color: 'var(--t-gold-bright)', borderColor: 'var(--t-border-mid)', fontFamily: 'Outfit, sans-serif',
                letterSpacing: '0.18em',
              }}>
                game · to {settings.targetScore}
              </div>
              <div className="space-y-1.5">
                {game.players.map((p, i) => {
                  const pct = Math.min(100, (p.gameScore / settings.targetScore) * 100);
                  return (
                    <div key={i}>
                      <div className="flex items-baseline justify-between mb-0.5">
                        <span style={{
                          color: i === 0 ? 'var(--t-text)' : 'var(--t-text-3)',
                          fontFamily: 'Cormorant Garamond, serif',
                          fontStyle: 'italic',
                          fontSize: '1.3rem',
                          lineHeight: 1.05,
                        }}>
                          {p.name}
                        </span>
                        <span style={{ color: 'var(--t-gold-bright)', fontFamily: 'JetBrains Mono, monospace', fontSize: '1.2rem', fontWeight: 700, lineHeight: 1.05 }}>
                          {p.gameScore}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--t-border-soft)' }}>
                        <div className="h-full transition-all duration-500" style={{
                          width: `${pct}%`,
                          background: i === 0 ? 'var(--t-gold-bright)' : '#a89766',
                        }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          )}
        </div>
      </div>

      {/* Summary modal */}
      {game.showSummary && game.summaryData && (
        <HandSummaryModal
          summary={game.summaryData}
          players={game.players}
          gameOver={game.phase === 'gameover'}
          winnerIdx={game.gameWinnerIdx}
          gameMode={settings.gameMode}
          bids={game.bids}
          onContinue={nextHand}
        />
      )}

      {/* Tournament summary modal — shown after a Run N tournament naturally completes */}
      {tournamentSummaryData && (
        <TournamentSummary
          thisRunHistory={tournamentSummaryData.thisRunHistory}
          cumulativeHistory={tournamentSummaryData.cumulativeHistory}
          players={tournamentSummaryData.players}
          strategies={tournamentSummaryData.strategies}
          target={tournamentSummaryData.target}
          gameMode={settings.gameMode}
          onClose={() => {
            const target = tournamentSummaryData.target;
            setTournamentSummaryData(null);
            // Advance to a fresh hand so user isn't stuck at hand-end state
            setGame(prev =>
              (prev.phase === 'gameover' || prev.phase === 'handend')
                ? dealNewHand(prev.phase === 'gameover' ? null : prev)
                : prev
            );
          }}
          onRunAgain={() => {
            const target = tournamentSummaryData.target;
            setTournamentSummaryData(null);
            startTournament(target);
          }}
        />
      )}

      {/* Settings modal */}
      {showSettings && (
        <SettingsModal
          settings={settings}
          onChange={updateSettings}
          onClose={() => setShowSettings(false)}
        />
      )}

      {/* v3.0 splash: welcome modal doubles as game picker. Picking a game
          here updates settings.gameMode (which triggers the mode-change useEffect
          to deal a fresh hand) and closes the modal. */}
      {showWelcome && (
        <WelcomeModal
          gameMode={settings.gameMode}
          onClose={() => setShowWelcome(false)}
          onOpenRules={() => setShowSettings(true)}
          onPickGame={(modeId) => updateSettings({ gameMode: modeId })}
        />
      )}
    </div>
  );
}
