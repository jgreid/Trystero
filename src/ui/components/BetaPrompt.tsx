// A beta game's prompt on the hand summary (data/beta.ts): this hand's
// question is the next one this browser has not answered (data/betaAsked.ts),
// fixed while the summary is up; an answer moves the list on.

import { useState } from 'react';
import { betaQuestion, type BetaProgram } from '../data/beta.js';
import { betaAnswered, betaAsked } from '../data/betaAsked.js';
import { FeedbackPrompt, type FeedbackContext } from './FeedbackPrompt.js';

export default function BetaPrompt({
  program,
  endpoint,
  context,
  gameOver,
}: {
  readonly program: BetaProgram;
  readonly endpoint: string;
  readonly context: FeedbackContext;
  readonly gameOver: boolean;
}) {
  const [question] = useState(() => betaQuestion(program, betaAsked(context.game), gameOver));
  return (
    <FeedbackPrompt
      endpoint={endpoint}
      context={context}
      question={gameOver ? 'How was that game?' : 'How was that hand?'}
      beta={question}
      {...(gameOver ? {} : { onAnswer: () => betaAnswered(context.game) })}
    />
  );
}
