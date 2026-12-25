// A beta game's place in its list of questions (data/beta.ts), kept in this
// browser: a question is asked until it is answered, then the next hand asks
// the next. Apart from beta.ts because that file is also read outside a
// browser (bin/feedback.ts).

const KEY = 'trystero:beta:';

/** How many of a game's hand questions this browser has answered. */
export function betaAsked(gameId: string): number {
  try {
    // Anything that is not a count reads as none.
    return Math.max(0, Number(window.localStorage.getItem(KEY + gameId)) | 0);
  } catch {
    return 0;
  }
}

/** A hand question was answered: the next hand asks the next one. */
export function betaAnswered(gameId: string): void {
  try {
    window.localStorage.setItem(KEY + gameId, String(betaAsked(gameId) + 1));
  } catch {
    // Private browsing: the same question again is a small price.
  }
}
