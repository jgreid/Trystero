// The home screen's "Today" band: the day's puzzles as one set.

import { todaysPuzzles } from '../../data/today.js';
import '../../styles/today.css';

/**
 * Today's puzzles as one set (data/today.ts): a card each, filled while it
 * waits and outlined with the result once played, beside the set's streak.
 * The fill is the count of what is left, so no number repeats it. An
 * invitation, not a warning: nothing here counts days missed.
 */
export default function TodayBand({ today }: { /** The day, as `dailyKey` writes it. */ readonly today: string }) {
  let storage: Storage | null = null;
  try {
    storage = window.localStorage ?? null;
  } catch {
    /* blocked: nothing played, as far as this page can tell */
  }
  const { puzzles, streak } = todaysPuzzles(storage, today);
  return (
    <div className="t-today" role="group" aria-label="Today's puzzles">
      <div>
        <strong>Today</strong>
        {streak.current > 0 && (
          <span title={`${streak.current} day${streak.current === 1 ? '' : 's'} in a row`}>
            <span aria-hidden="true">🔥</span> {streak.current} day{streak.current === 1 ? '' : 's'}
          </span>
        )}
      </div>
      {puzzles.map((p) => (
        <a key={p.href} href={p.href} className="t-hover-tile" data-done={p.result !== null} aria-label={`${p.label} · ${p.result ?? 'not played yet'}`}>
          <strong>{p.name}</strong>
          <span>{p.result ?? 'Play now'}</span>
        </a>
      ))}
    </div>
  );
}
