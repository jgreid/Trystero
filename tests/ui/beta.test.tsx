// Beta games (src/ui/data/beta.ts): every entry names a real game and asks
// questions the Worker will accept (ids and answers within the wire's
// limits), a hand's question takes its turn in the list (the place kept in
// the browser, moved on by an answer) and the match has its own, and a beta game wears its tag on the home screen.

import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { betaAnswered, betaAsked } from '../../src/ui/data/betaAsked.js';
import { BETA, betaOf, betaQuestion, betaQuestionText, betaRules } from '../../src/ui/data/beta.js';
import { GAME_CATALOG } from '../../src/ui/data/gameCatalog.js';
import { GameLibrary } from '../../src/ui/components/WelcomeModal/GameLibrary.js';
import { parseFeedback } from '../../src/wire/feedback.js';

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('the beta registry', () => {
  it('names games in the catalog, with questions the wire accepts', () => {
    expect(Object.keys(BETA)).toContain('underTheRose');
    for (const [game, program] of Object.entries(BETA)) {
      expect(Object.keys(GAME_CATALOG), game).toContain(game);
      const questions = [...program.hand, program.match];
      expect(new Set(questions.map((q) => q.id)).size, 'each id once').toBe(questions.length);
      for (const q of questions) {
        expect(q.answers.length, q.id).toBeGreaterThanOrEqual(2);
        expect(q.answers.length, q.id).toBeLessThanOrEqual(3);
        for (const a of q.answers) {
          const sent = parseFeedback({ id: 'f-00000001', kind: 'hand', verdict: 'none', game, mode: 'local', options: { rules: program.rules }, answers: { [q.id]: a } });
          expect(sent.ok, `${q.id}: ${a}`).toBe(true);
        }
        expect(betaQuestionText(game, q.id)).toBe(q.ask);
      }
    }
    expect(betaOf('whist')).toBeNull();
    expect(betaQuestionText('underTheRose', 'retired-question')).toBe('retired-question');
  });

  it('asks one question a hand, each in its turn, and the match its own', () => {
    const program = betaOf('underTheRose')!;
    const asked = Array.from({ length: program.hand.length }, (_, i) => betaQuestion(program, i, false).id);
    expect(asked).toEqual(program.hand.map((q) => q.id));
    expect(betaQuestion(program, program.hand.length, false)).toBe(program.hand[0]);
    expect(betaQuestion(program, 3, true)).toBe(program.match);
  });

  it('names the rules an answer was given under: the shipped game, plus each house rule on at the table', () => {
    const program = betaOf('underTheRose')!;
    expect(betaRules(program)).toBe(program.rules);
    expect(betaRules(program, { rightCallDouble: false })).toBe(program.rules);
    expect(betaRules(program, { zebra: true, rightCallDouble: true, off: false })).toBe(`${program.rules}+rightCallDouble+zebra`);
    expect(betaRules(program, { ['x'.repeat(80)]: true }).length).toBe(64);
  });

  it('a question is asked until it is answered: the place in the list is kept in the browser', () => {
    const program = betaOf('underTheRose')!;
    expect(betaAsked('underTheRose')).toBe(0);
    expect(betaQuestion(program, betaAsked('underTheRose'), false)).toBe(program.hand[0]);
    betaAnswered('underTheRose');
    betaAnswered('underTheRose');
    expect(betaAsked('underTheRose')).toBe(2);
    expect(betaQuestion(program, betaAsked('underTheRose'), false)).toBe(program.hand[2]);
    window.localStorage.setItem('trystero:beta:underTheRose', 'nonsense');
    expect(betaAsked('underTheRose')).toBe(0);
  });
});

describe('the home screen', () => {
  it('marks a beta game, and only a beta game', () => {
    render(<GameLibrary onSelect={() => {}} />);
    // Wherever the game is kept: the back room opens on a tap.
    if (screen.queryByRole('group', { name: 'Under the Rose' }) === null) fireEvent.click(screen.getByRole('button', { name: /^The back room/ }));
    expect(within(screen.getByRole('group', { name: 'Under the Rose' })).getByText('beta')).toBeTruthy();
    expect(within(screen.getByRole('group', { name: 'Hearts' })).queryByText('beta')).toBeNull();
    expect(screen.getAllByText('beta')).toHaveLength(Object.keys(BETA).length);
  });
});
