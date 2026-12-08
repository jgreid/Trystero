// Per-strategy speech lines and frequencies. Verbatim port of
// artifact/trystero.jsx:1053-1357.
//
// The strategy ids differ from the artifact (which used `heuristic`/`heuristic2`/
// `lookahead`/`ismcts`). The key mapping:
//   v3 heuristic   → v2 tactician
//   v3 heuristic2  → v2 specialist
//   v3 lookahead   → v2 forecaster
//   v3 ismcts      → v2 strategist
// Random and Saboteur keep their names.

import type { SeatStrategyId } from './persistence.js';

export type SpeechEvent =
  | 'play'
  | 'pass'
  | 'bid'
  | 'trickWon'
  | 'queenDrop'
  | 'wizardPlay'
  | 'jesterPlay';

export interface SpeechContext {
  readonly bid?: number;
  readonly tricksWon?: number;
}

type EventLines = Readonly<Record<SpeechEvent, readonly string[]>>;

const RANDOM: EventLines = {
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
};

const SABOTEUR: EventLines = {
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
  trickWon: ['Mine. Yes.', 'Onto the pile.', 'More.', 'Good. More.'],
  queenDrop: ['The lady arrives.', 'Thirteen, for me.', 'There she is.', 'A fine prize.'],
  wizardPlay: ['The star descends.', 'A guaranteed trick.', 'Inescapable.', 'It wins regardless.'],
  jesterPlay: ['A jester. For the heap.', 'Disposed.', 'Cleared from hand.'],
};

const TACTICIAN: EventLines = {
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
  trickWon: ['Trick to me.', 'Taking lead.', 'Won, as expected.', 'Resolution.'],
  queenDrop: ['Queen of spades, accounted.', 'Thirteen on the table.', 'Lady down.'],
  wizardPlay: ['Wizard played. Trick secured.', 'Optimal high-card.', 'Accounted: wizard plays.'],
  jesterPlay: ['Jester. No trick.', 'Sloughing the zero.', 'A safe loss.'],
};

const SPECIALIST: EventLines = {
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
  pass: ['Off-thesis. Gone.', 'Pruning the unrelated.', 'Three to clear.'],
  bid: ['Bidding to the thesis.', 'Per the commitment.'],
  trickWon: ['On-thesis. Good.', 'Per the plan.'],
  queenDrop: ['The lady, observed.'],
  wizardPlay: ['On-thesis wizard.'],
  jesterPlay: ['Off-thesis. Cleared.'],
};

const FORECASTER: EventLines = {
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
  trickWon: ['As forecast.', 'Within confidence.', 'Posterior confirmed.'],
  queenDrop: ['Queen drawn. Distribution updated.', 'Tail event, noted.'],
  wizardPlay: ['Wizard EV: locked.', 'Probability collapses to 1.', 'Trivial expectation.'],
  jesterPlay: ['Zero-credit slough.', 'Discarding the floor.'],
};

const STRATEGIST: EventLines = {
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
  bid: ['MC across hook-legal bids.', 'Optimal under the constraint.', 'Sims agree on this number.'],
  trickWon: ['Tree was right.', 'Branch resolved.', 'A predicted outcome.'],
  queenDrop: ['The lady, modeled.', 'Q♠ — within the tree.'],
  wizardPlay: ['Wizard — guaranteed branch.', 'A deterministic node.', 'Tree collapses on this move.'],
  jesterPlay: ['Jester — pruned branch.', 'A controlled loss.', 'Discarding the unscored.'],
};

export const BOT_LINES: Partial<Record<SeatStrategyId, EventLines>> = {
  random: RANDOM,
  saboteur: SABOTEUR,
  tactician: TACTICIAN,
  specialist: SPECIALIST,
  forecaster: FORECASTER,
  strategist: STRATEGIST,
};

type EventFreq = Readonly<Record<SpeechEvent, number>>;

export const SPEECH_FREQ: Partial<Record<SeatStrategyId, EventFreq>> = {
  random:     { play: 0.65, pass: 0.95, bid: 0.95, trickWon: 0.65, queenDrop: 0.95, wizardPlay: 0.95, jesterPlay: 0.95 },
  saboteur:   { play: 0.50, pass: 0.90, bid: 0.90, trickWon: 0.80, queenDrop: 1.00, wizardPlay: 0.95, jesterPlay: 0.95 },
  tactician:  { play: 0.30, pass: 0.85, bid: 0.85, trickWon: 0.40, queenDrop: 0.85, wizardPlay: 0.90, jesterPlay: 0.90 },
  specialist: { play: 0.30, pass: 0.85, bid: 0.85, trickWon: 0.40, queenDrop: 0.85, wizardPlay: 0.90, jesterPlay: 0.90 },
  forecaster: { play: 0.45, pass: 0.95, bid: 0.95, trickWon: 0.55, queenDrop: 0.95, wizardPlay: 0.95, jesterPlay: 0.95 },
  strategist: { play: 0.40, pass: 0.95, bid: 0.95, trickWon: 0.55, queenDrop: 0.95, wizardPlay: 0.95, jesterPlay: 0.95 },
};

/**
 * Pick a speech line for the given strategy/event. Returns null when the bot
 * stays silent (per the frequency table) or when no lines are defined for the
 * event. Context is wired but currently used only for zero-bid emphasis;
 * future-proofed for "Bid four. Confident." class of lines.
 */
export function pickBotSpeech(
  strategy: SeatStrategyId,
  event: SpeechEvent = 'play',
  context: SpeechContext = {},
  rand: () => number = Math.random,
): string | null {
  const freq = SPEECH_FREQ[strategy]?.[event] ?? 0.3;
  if (rand() > freq) return null;
  const lines = BOT_LINES[strategy]?.[event];
  if (!lines || lines.length === 0) return null;
  const line = lines[Math.floor(rand() * lines.length)] ?? null;
  if (line === null) return null;
  // Light context flourish: append "Confident." when bidding zero (per U-2
  // recommendation in PROJECT.md §6.3).
  if (event === 'bid' && context.bid === 0) {
    return `${line} Zero.`;
  }
  return line;
}
