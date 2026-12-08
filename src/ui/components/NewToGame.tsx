// "New to this game?" (3.1 redesign, Jeff's decision): asked on a game's first run,
// and the answer picks the table's density, Learn or Play. A banner over the
// table rather than a dialog, so the first hand can start under it; Settings
// → Visual changes it any time.

import { Notice } from './AppShell.js';

export function NewToGame({ gameName, onAnswer }: { readonly gameName: string; readonly onAnswer: (isNew: boolean) => void }) {
  const button = 'min-h-11 rounded-full px-4 text-sm font-semibold';
  return (
    <Notice tone="gold">
      <span style={{ color: 'var(--t-text)' }}>
        New to {gameName}? <span className="t-hide-phone">Learn mode explains the table as you play: why a card can&apos;t be played, which card is winning.</span>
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
