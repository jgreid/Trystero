// "How was that hand?" — the playtest thumbs on the hand summary (and the
// match-over and daily-board cards). One quiet line: a tap on 👍 or 👎 sends
// at once, with the game, the table and the score (src/wire/feedback.ts);
// then an optional one-line note, sent to the same entry. Nothing is asked
// twice and nothing blocks Continue: ignoring it is the default.
//
// Shown only where there is somewhere to send it (a deployed build's lobby,
// or a remote table's Worker; data/feedback.ts feedbackEndpoint).

import { useRef, useState, type FormEvent } from 'react';
import { MAX_FEEDBACK_COMMENT, type FeedbackSubmission, type FeedbackVerdict } from '../../wire/feedback.js';
import { buildTag, newFeedbackId, sendFeedback, testerId } from '../data/feedback.js';

/** What the table knows about the hand; the prompt adds the id, verdict, note, tester and build. */
export type FeedbackContext = Omit<FeedbackSubmission, 'id' | 'verdict' | 'comment' | 'tester' | 'build'>;

export interface FeedbackPromptProps {
  readonly endpoint: string;
  readonly context: FeedbackContext;
  /** "How was that hand?" by default. */
  readonly question?: string;
  readonly fetchImpl?: typeof fetch;
}

const QUIET = { color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' } as const;

export function FeedbackPrompt({ endpoint, context, question = 'How was that hand?', fetchImpl }: FeedbackPromptProps) {
  const id = useRef<string | null>(null);
  const [verdict, setVerdict] = useState<FeedbackVerdict | null>(null);
  const [comment, setComment] = useState('');
  const [noteSent, setNoteSent] = useState(false);

  const submit = (v: FeedbackVerdict, note?: string) => {
    id.current ??= newFeedbackId();
    const name = context.name?.trim();
    void sendFeedback(
      endpoint,
      {
        ...context,
        ...(name ? { name } : {}),
        id: id.current,
        verdict: v,
        tester: testerId(),
        build: buildTag(),
        ...(note ? { comment: note } : {}),
      },
      fetchImpl,
    );
  };

  const vote = (v: FeedbackVerdict) => {
    if (v === verdict) return;
    setVerdict(v);
    submit(v, noteSent ? comment.trim() : undefined);
  };

  const sendNote = (e: FormEvent) => {
    e.preventDefault();
    const note = comment.trim();
    if (verdict === null || note === '') return;
    submit(verdict, note);
    setNoteSent(true);
  };

  return (
    <div className="t-fb mt-5 flex flex-col items-center gap-2 text-sm" style={QUIET} data-testid="feedback-prompt">
      <div className="flex items-center gap-2" role="group" aria-label={question}>
        <span>{verdict === null ? question : 'Thanks!'}</span>
        <Thumb label="I liked it" glyph="👍" pressed={verdict === 'up'} onClick={() => vote('up')} />
        <Thumb label="I didn't like it" glyph="👎" pressed={verdict === 'down'} onClick={() => vote('down')} />
      </div>
      {verdict !== null && !noteSent && (
        <form onSubmit={sendNote} className="flex w-full max-w-md items-center gap-2">
          <input
            type="text"
            value={comment}
            maxLength={MAX_FEEDBACK_COMMENT}
            onChange={(e) => setComment(e.target.value)}
            placeholder={verdict === 'up' ? 'What made it fun? (optional)' : 'What fell flat? (optional)'}
            aria-label="Add a note (optional)"
            className="min-h-9 flex-1 rounded-sm border px-2 text-sm"
            style={{ background: 'var(--t-panel)', borderColor: 'var(--t-border-mid)', color: 'var(--t-text)' }}
          />
          <button
            type="submit"
            disabled={comment.trim() === ''}
            className="min-h-9 rounded-sm border px-3 text-xs uppercase tracking-widest disabled:opacity-40"
            style={{ borderColor: 'var(--t-border-mid)', color: 'var(--t-text-muted)' }}
          >
            send
          </button>
        </form>
      )}
      {noteSent && <span className="text-xs">Note sent.</span>}
    </div>
  );
}

function Thumb({
  label,
  glyph,
  pressed,
  onClick,
}: {
  readonly label: string;
  readonly glyph: string;
  readonly pressed: boolean;
  readonly onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      onClick={onClick}
      className="flex min-h-9 min-w-9 items-center justify-center rounded-full border text-base transition-colors"
      style={{
        borderColor: pressed ? 'var(--t-gold)' : 'var(--t-border-mid)',
        background: pressed ? 'var(--t-border-soft)' : 'transparent',
        filter: pressed ? 'none' : 'grayscale(0.6)',
      }}
    >
      <span aria-hidden="true">{glyph}</span>
    </button>
  );
}
