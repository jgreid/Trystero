// "New to this game?" (3.1 redesign, Jeff's decision): asked on a game's first run,
// and the answer picks the table's density, Learn or Play. A banner over the
// table rather than a dialog, so the first hand can start under it; Settings
// → Visual changes it any time. It is a first-run prompt (DESIGN_ETHOS rule 9):
// unanswered, it leaves with the first trick, and the table stays as it is (App).

import { Notice } from './AppShell.js';

export function NewToGame({ gameName, onAnswer }: { readonly gameName: string; readonly onAnswer: (isNew: boolean) => void }) {
  // `t-new-b`: in the header's row these are not the header's own buttons, which every look restyles (`header button:not(.t-new-b)`).
  const button = 't-new-b min-h-11 rounded-full px-2.5 text-sm font-semibold sm:px-4';
  return (
    <Notice tone="gold">
      {/* One row at every width (play.css): a long name wraps beside the buttons.
          On the wide table it stands in the header's row, between the game's name and the buttons. */}
      {/* A phone asks in two words: "New to The Muted Horn?" ran to three lines there, and those lines came out of the felt. */}
      <span style={{ color: 'var(--t-text)' }}>
        <span className="sm:hidden">First time?</span>
        <span className="hidden sm:inline">New to {gameName}?</span>
      </span>
      <span className="flex gap-2">
        <button type="button" onClick={() => onAnswer(true)} className={button} style={{ background: 'var(--t-gold-bright)', color: 'var(--t-bg)' }}>
          I&apos;m new
        </button>
        <button type="button" onClick={() => onAnswer(false)} className={`t-hover-text ${button}`} style={{ border: '1px solid var(--t-border-mid)', color: 'var(--t-gold)' }}>
          I know it
        </button>
      </span>
    </Notice>
  );
}
