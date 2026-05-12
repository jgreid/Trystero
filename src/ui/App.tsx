// Sprint 0 smoke app: drive a four-bot Whist match end-to-end in the browser
// using engine + bots + useMatch. Text-only — card art lands in Sprint 1.

import { useMemo, useRef } from 'react';
import { whist } from '../games/index.js';
import { BOTS } from '../bots/index.js';
import { useMatch } from './hooks/useMatch.js';
import type { SeatConfig } from './hooks/useMatch.js';
import { pickRandomBotNames } from './data/names.js';
import type { Card, HandPhase, SeatIndex } from '../core/types.js';

const SEAT_LABELS = ['South', 'West', 'North', 'East'] as const;

export function App() {
  // Pynchon names are randomized once per page load, matching v3.0.
  const namesRef = useRef<readonly [string, string, string, string] | null>(null);
  if (namesRef.current === null) namesRef.current = pickRandomBotNames();
  const names = namesRef.current;

  const seats = useMemo<readonly [SeatConfig, SeatConfig, SeatConfig, SeatConfig]>(
    () => [BOTS.tactician!, BOTS.tactician!, BOTS.tactician!, BOTS.tactician!],
    [],
  );

  const { match, hand, log, reset } = useMatch({
    def: whist,
    seats,
    seed: 2026,
    botSpeed: 'fast',
  });

  return (
    <div className="min-h-screen p-8 font-sans" style={{ background: 'var(--t-bg)', color: 'var(--t-text)' }}>
      <header className="mb-6 flex items-baseline justify-between border-b pb-3" style={{ borderColor: 'var(--t-border-soft)' }}>
        <h1
          className="font-serif text-3xl"
          style={{ color: 'var(--t-gold-bright)', fontStyle: 'italic' }}
        >
          Trystero
        </h1>
        <span className="text-xs uppercase tracking-widest" style={{ color: 'var(--t-text-muted)' }}>
          Sprint 0 smoke · {whist.name}
        </span>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1fr]">
        <section className="rounded-lg border p-4" style={{ background: 'var(--t-panel)', borderColor: 'var(--t-border-soft)' }}>
          <h2 className="mb-2 text-sm uppercase tracking-widest" style={{ color: 'var(--t-text-muted)' }}>
            Match
          </h2>
          <p className="font-mono text-sm" style={{ color: 'var(--t-text-2)' }}>
            target {match.targetScore} · hand {match.handNumber} · dealer {SEAT_LABELS[match.dealer]}
          </p>
          <div className="mt-3 grid grid-cols-4 gap-2 font-mono text-sm">
            {([0, 1, 2, 3] as const).map((seat) => {
              const isWinner = match.winners?.includes(seat) ?? false;
              return (
                <div
                  key={seat}
                  className="rounded border p-2"
                  style={{
                    borderColor: isWinner ? 'var(--t-gold-bright)' : 'var(--t-border-soft)',
                    background: isWinner ? 'var(--t-panel-soft)' : 'transparent',
                  }}
                >
                  <div className="text-[10px] uppercase tracking-widest" style={{ color: 'var(--t-text-muted)' }}>
                    {SEAT_LABELS[seat]}
                  </div>
                  <div className="font-serif text-base" style={{ color: 'var(--t-text)' }}>
                    {names[seat]}
                  </div>
                  <div style={{ color: 'var(--t-gold)' }}>{match.cumulativeScores[seat]}</div>
                </div>
              );
            })}
          </div>

          <div className="mt-4">
            {match.winners !== null ? (
              <button
                type="button"
                onClick={() => reset()}
                className="rounded border px-3 py-1 font-sans text-sm transition hover:opacity-90"
                style={{ borderColor: 'var(--t-gold)', color: 'var(--t-gold-bright)' }}
              >
                new match
              </button>
            ) : (
              <p className="text-xs italic" style={{ color: 'var(--t-text-fade)' }}>
                bots running…
              </p>
            )}
          </div>
        </section>

        <section className="rounded-lg border p-4" style={{ background: 'var(--t-panel)', borderColor: 'var(--t-border-soft)' }}>
          <h2 className="mb-2 text-sm uppercase tracking-widest" style={{ color: 'var(--t-text-muted)' }}>
            Current hand
          </h2>
          <p className="font-mono text-xs" style={{ color: 'var(--t-text-dim)' }}>
            phase: {hand.phase.kind} · tricks played: {tricksPlayed(hand.phase)} · trump: {hand.trump.suit ?? '—'}
          </p>
          <div className="mt-3 space-y-1 font-mono text-xs">
            {hand.phase.kind === 'playing' &&
              hand.phase.trick.plays.map((p) => (
                <div key={p.seat} style={{ color: 'var(--t-text-2)' }}>
                  {SEAT_LABELS[p.seat]} → {fmtCard(p.card)}
                </div>
              ))}
            {hand.completedTricks.length > 0 && hand.phase.kind === 'playing' && (
              <div className="pt-2" style={{ color: 'var(--t-text-fade)' }}>
                last trick won by {SEAT_LABELS[hand.completedTricks.at(-1)!.winner]}
              </div>
            )}
          </div>
        </section>
      </div>

      <section className="mt-6 rounded-lg border p-4" style={{ background: 'var(--t-panel-soft)', borderColor: 'var(--t-border-soft)' }}>
        <h2 className="mb-2 text-sm uppercase tracking-widest" style={{ color: 'var(--t-text-muted)' }}>
          Hand log
        </h2>
        {log.length === 0 ? (
          <p className="text-xs italic" style={{ color: 'var(--t-text-fade)' }}>
            we await silent / tristero's empire
          </p>
        ) : (
          <table className="w-full font-mono text-xs">
            <thead>
              <tr style={{ color: 'var(--t-text-muted)' }}>
                <th className="px-2 py-1 text-left">hand</th>
                {([0, 1, 2, 3] as const).map((seat) => (
                  <th key={seat} className="px-2 py-1 text-right">
                    {names[seat]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {log.map((row) => (
                <tr key={row.handNumber}>
                  <td className="px-2 py-1" style={{ color: 'var(--t-text-2)' }}>
                    {row.handNumber}
                  </td>
                  {([0, 1, 2, 3] as const).map((seat) => (
                    <td key={seat} className="px-2 py-1 text-right" style={{ color: 'var(--t-text)' }}>
                      <span style={{ color: 'var(--t-gold)' }}>{row.handScores[seat]}</span>
                      <span className="ml-2" style={{ color: 'var(--t-text-fade)' }}>
                        ({row.cumulativeScores[seat]})
                      </span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}

function tricksPlayed(phase: HandPhase): number {
  return phase.kind === 'playing' ? phase.tricksPlayed : 0;
}

function fmtCard(card: Card): string {
  const suit =
    card.suit === 'clubs'
      ? '♣'
      : card.suit === 'diamonds'
        ? '♦'
        : card.suit === 'hearts'
          ? '♥'
          : card.suit === 'spades'
            ? '♠'
            : card.suit === 'wizard'
              ? '★'
              : '✦';
  const rank =
    card.rank === 14 ? 'A' : card.rank === 13 ? 'K' : card.rank === 12 ? 'Q' : card.rank === 11 ? 'J' : String(card.rank);
  return `${rank}${suit}`;
}

// Silence unused-import warnings if a helper is removed later.
export type { SeatIndex };
