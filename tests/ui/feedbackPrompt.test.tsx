// The playtest thumbs (components/FeedbackPrompt.tsx, data/feedback.ts): a
// tap sends at once with the table's context, the optional note updates the
// same entry, changing your mind re-sends, and a failed send never throws.
// The hand summary shows the prompt only when it is given somewhere to send.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { FeedbackPrompt, type FeedbackContext } from '../../src/ui/components/FeedbackPrompt.js';
import { HandSummaryModal } from '../../src/ui/components/HandSummaryModal.js';
import { TESTER_KEY, feedbackEndpoint, sendFeedback, testerId } from '../../src/ui/data/feedback.js';
import { normalizeLobbyBase } from '../../src/ui/data/lobby.js';
import { makeMatch } from '../../src/core/engine.js';
import { whist } from '../../src/games/index.js';
import { parseFeedback, type FeedbackSubmission } from '../../src/wire/feedback.js';
import type { HandScoreResult } from '../../src/core/types.js';

const ENDPOINT = 'https://w.example/api/feedback';
const context: FeedbackContext = {
  kind: 'hand',
  game: 'whist',
  mode: 'local',
  seats: ['human', 'tactician', 'tactician', 'tactician'],
  options: { target: 7 },
  seat: 0,
  hand: 2,
  handScores: [1, 0, 1, 0],
  scores: [3, 1, 3, 1],
};

function recordingFetch() {
  const sent: FeedbackSubmission[] = [];
  const fetchImpl = vi.fn(async (_url: unknown, init?: { body?: unknown }) => {
    sent.push(JSON.parse(String(init?.body)) as FeedbackSubmission);
    return new Response(null, { status: 204 });
  }) as unknown as typeof fetch;
  return { sent, fetchImpl };
}

afterEach(() => window.localStorage.clear());

describe('FeedbackPrompt', () => {
  it('a thumb sends at once, with the context, a tester id and the build; the note updates the same entry', () => {
    const { sent, fetchImpl } = recordingFetch();
    render(<FeedbackPrompt endpoint={ENDPOINT} context={context} fetchImpl={fetchImpl} />);
    expect(screen.getByText('How was that hand?')).toBeTruthy();
    // No note box until a thumb is tapped.
    expect(screen.queryByRole('textbox')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'I liked it' }));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ ...context, verdict: 'up' });
    expect(sent[0]!.comment).toBeUndefined();
    expect(sent[0]!.tester).toBe(window.localStorage.getItem(TESTER_KEY));
    expect(sent[0]!.build).toContain('test');
    // What the UI sends is what the Worker accepts.
    expect(parseFeedback(sent[0]).ok).toBe(true);
    expect(screen.getByText('Thanks!')).toBeTruthy();

    fireEvent.change(screen.getByRole('textbox', { name: 'Add a note (optional)' }), { target: { value: ' the shoot was great ' } });
    fireEvent.click(screen.getByRole('button', { name: 'send' }));
    expect(sent).toHaveLength(2);
    expect(sent[1]).toMatchObject({ id: sent[0]!.id, verdict: 'up', comment: 'the shoot was great' });
    expect(screen.getByText('Note sent.')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('changing your mind re-sends the same entry with the new verdict (and the note)', () => {
    const { sent, fetchImpl } = recordingFetch();
    render(<FeedbackPrompt endpoint={ENDPOINT} context={context} fetchImpl={fetchImpl} />);
    fireEvent.click(screen.getByRole('button', { name: 'I liked it' }));
    fireEvent.click(screen.getByRole('button', { name: 'I liked it' }));
    expect(sent).toHaveLength(1);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'too long' } });
    fireEvent.click(screen.getByRole('button', { name: 'send' }));
    fireEvent.click(screen.getByRole('button', { name: "I didn't like it" }));
    expect(sent).toHaveLength(3);
    expect(sent[2]).toMatchObject({ id: sent[0]!.id, verdict: 'down', comment: 'too long' });
    expect(screen.getByRole('button', { name: "I didn't like it" }).getAttribute('aria-pressed')).toBe('true');
  });

  it('an empty note cannot be sent', () => {
    const { sent, fetchImpl } = recordingFetch();
    render(<FeedbackPrompt endpoint={ENDPOINT} context={context} fetchImpl={fetchImpl} />);
    fireEvent.click(screen.getByRole('button', { name: "I didn't like it" }));
    expect((screen.getByRole('button', { name: 'send' }) as HTMLButtonElement).disabled).toBe(true);
    expect(sent).toHaveLength(1);
  });
});

describe('FeedbackPrompt at a beta game', () => {
  const question = { id: 'read-or-guess', ask: 'Your call this hand: a read or a guess?', answers: ['A read', 'A guess', 'Didn’t call'] };

  it('an answer sends at once without a thumb; a thumb and a note update the same entry', () => {
    const { sent, fetchImpl } = recordingFetch();
    const onAnswer = vi.fn();
    render(<FeedbackPrompt endpoint={ENDPOINT} context={{ ...context, game: 'underTheRose' }} beta={question} onAnswer={onAnswer} fetchImpl={fetchImpl} />);
    expect(screen.getByRole('group', { name: question.ask })).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'A guess' }));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ game: 'underTheRose', verdict: 'none', answers: { 'read-or-guess': 'A guess' } });
    expect(parseFeedback(sent[0]).ok).toBe(true);
    expect(screen.getByRole('button', { name: 'A guess' }).getAttribute('aria-pressed')).toBe('true');
    // The same answer again says nothing new.
    fireEvent.click(screen.getByRole('button', { name: 'A guess' }));
    expect(sent).toHaveLength(1);
    // A changed mind is the same question answered: the list moves on once.
    fireEvent.click(screen.getByRole('button', { name: 'A read' }));
    fireEvent.click(screen.getByRole('button', { name: 'A guess' }));
    expect(onAnswer).toHaveBeenCalledTimes(1);
    sent.length = 1;

    fireEvent.click(screen.getByRole('button', { name: 'I liked it' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'I caught a bluff' } });
    fireEvent.click(screen.getByRole('button', { name: 'send' }));
    expect(sent).toHaveLength(3);
    expect(sent[2]).toMatchObject({ id: sent[0]!.id, verdict: 'up', answers: { 'read-or-guess': 'A guess' }, comment: 'I caught a bluff' });
    expect(parseFeedback(sent[2]).ok).toBe(true);
  });

  it('a note can follow an answer alone', () => {
    const { sent, fetchImpl } = recordingFetch();
    render(<FeedbackPrompt endpoint={ENDPOINT} context={context} beta={question} fetchImpl={fetchImpl} />);
    fireEvent.click(screen.getByRole('button', { name: 'A read' }));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'the stake is too small' } });
    fireEvent.click(screen.getByRole('button', { name: 'send' }));
    expect(sent[1]).toMatchObject({ verdict: 'none', answers: { 'read-or-guess': 'A read' }, comment: 'the stake is too small' });
  });
});

describe('data/feedback', () => {
  it('feedbackEndpoint: a lobby address, or none', () => {
    expect(feedbackEndpoint('https://trystero.example.workers.dev/')).toBe('https://trystero.example.workers.dev/api/feedback');
    expect(feedbackEndpoint('127.0.0.1:8787')).toBe('http://127.0.0.1:8787/api/feedback');
    expect(feedbackEndpoint('')).toBeNull();
    expect(feedbackEndpoint('ftp://x.example')).toBeNull();
  });

  it('feedbackEndpoint reads an address exactly as the lobby does', () => {
    for (const input of ['https://w.example', 'wss://w.example/', 'ws://127.0.0.1:8787', 'localhost:8787', 'w.example/prefix/', ' https://w.example ']) {
      expect(feedbackEndpoint(input)).toBe(`${normalizeLobbyBase(input)!}/api/feedback`);
    }
  });

  it('testerId is stable per browser', () => {
    const a = testerId();
    expect(a).toMatch(/^t-[A-Za-z0-9_-]{8,}$/);
    expect(testerId()).toBe(a);
  });

  it('sendFeedback never throws', async () => {
    const failing = vi.fn(async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch;
    await expect(sendFeedback(ENDPOINT, { ...context, id: 'f-0123456789', verdict: 'up' }, failing)).resolves.toBe(false);
  });
});

describe('HandSummaryModal', () => {
  const result: HandScoreResult = {
    handScores: [1, 0, 1, 0],
    raw: [1, 0, 1, 0],
    floored: [false, false, false, false],
    breakdown: [{}, {}, {}, {}],
  };
  const props = {
    gameId: 'whist' as const,
    result,
    match: makeMatch(whist),
    playerNames: ['You', 'Ada', 'Bo', 'Cy'] as const,
    gameOver: false,
    winnerSeats: null,
    onContinue: () => {},
  };

  it('shows no prompt without somewhere to send it', () => {
    render(<HandSummaryModal {...props} />);
    expect(screen.queryByTestId('feedback-prompt')).toBeNull();
  });

  it('asks about the hand, or the game when the match is over', () => {
    const { unmount } = render(<HandSummaryModal {...props} feedback={{ endpoint: ENDPOINT, context }} />);
    expect(screen.getByText('How was that hand?')).toBeTruthy();
    unmount();
    render(<HandSummaryModal {...props} gameOver winnerSeats={[0, 2]} feedback={{ endpoint: ENDPOINT, context: { ...context, kind: 'match' } }} />);
    expect(screen.getByText('How was that game?')).toBeTruthy();
  });
});
