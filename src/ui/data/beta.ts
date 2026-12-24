// Beta games: a game that is playable but still being tuned, and says so. A
// game listed here wears a "beta" tag on the home screen and its intro, and
// its hand summary asks one pointed question a hand, answered with one tap
// (components/FeedbackPrompt.tsx), beside the usual thumbs and note. The
// answers go where the thumbs go (src/wire/feedback.ts `answers`) and are
// counted on the `?feedback` page and by `npm run feedback`.
//
// To put a game in beta: add an entry. To end its beta: delete the entry.
// Nothing else in the UI names a beta game.
//
// Writing the questions: each asks about one thing the design is unsure of,
// in the player's words, with two or three answers short enough for a phone
// (32 characters is the wire's limit, 14 fits a row of three). A question's
// `id` is what the store keeps: change the id when the wording changes what
// is being asked, so old answers are not counted under a new question.

export interface BetaQuestion {
  /** Lower-case letters, digits and hyphens (the wire's ANSWER_KEY_RE). */
  readonly id: string;
  readonly ask: string;
  readonly answers: readonly string[];
}

export interface BetaProgram {
  /**
   * Names the rules in play, sent with every answer (`options.rules`), so
   * answers given under one set of rules are not read as a verdict on the
   * next. Change it when a rule changes.
   */
  readonly rules: string;
  /** One line for the game's intro: what is unsettled and what is wanted. */
  readonly pitch: string;
  /** Asked after a hand, one a hand, in this order, then round again. */
  readonly hand: readonly BetaQuestion[];
  /** Asked when the match is over. */
  readonly match: BetaQuestion;
}

export const BETA: Readonly<Record<string, BetaProgram>> = {
  // What is unsettled (lab/under-the-rose.md): whether a call feels like a
  // read or a toll, whether the face-down card and the odd bid are real
  // choices, the call's price, and the match's length. The fun is meant to be
  // in catching a bluff: the questions ask whether it is.
  underTheRose: {
    rules: 'face-down-1',
    pitch: 'Its rules are still being tuned. One question after each hand: your answers decide what changes.',
    hand: [
      { id: 'read-bids', ask: 'Could you tell what the others had bid?', answers: ['Mostly', 'One of them', 'No idea'] },
      { id: 'read-or-guess', ask: 'Your call this hand: a read or a guess?', answers: ['A read', 'A guess', 'Didn’t call'] },
      { id: 'hidden-card', ask: 'Did choosing the hidden card matter?', answers: ['Yes', 'A little', 'No'] },
      { id: 'caught-bluff', ask: 'Catching a bid out: how does it feel?', answers: ['Great', 'Fine', 'Hasn’t happened'] },
      { id: 'odd-bid', ask: 'Have you bid oddly to set a trap?', answers: ['Yes, it paid', 'Yes, it cost', 'Not yet'] },
      { id: 'call-price', ask: 'Calling early risks more. Is it worth it?', answers: ['Yes', 'Too risky', 'Never tried'] },
    ],
    match: { id: 'play-again', ask: 'Would you play Under the Rose again?', answers: ['Yes', 'Maybe', 'No'] },
  },
};

export const betaOf = (gameId: string): BetaProgram | null => BETA[gameId] ?? null;

/** The question for this summary: the match's own when it is over, else the hand's turn in the list. */
export function betaQuestion(program: BetaProgram, handNumber: number, matchOver: boolean): BetaQuestion {
  if (matchOver) return program.match;
  const n = program.hand.length;
  return program.hand[(((Math.max(1, handNumber) - 1) % n) + n) % n]!;
}

/** A question's wording for its id, for the read side; the id when it is no longer asked. */
export function betaQuestionText(gameId: string, id: string): string {
  const program = betaOf(gameId);
  return [...(program?.hand ?? []), ...(program ? [program.match] : [])].find((q) => q.id === id)?.ask ?? id;
}
