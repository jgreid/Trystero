// Oh Hell and Wizard score breakdowns. Both render bid/took rows; Wizard
// additionally renders the diff so the over-/under-bid is glanceable.

import type { Challenge, HandScoreResult, SeatIndex } from '../../../core/types.js';
import { challengePays } from '../../../core/types.js';
import { hitColor, readNumber, Row, SEATS } from './primitives.js';

export function BidTookRows({ result, seats = SEATS }: { readonly result: HandScoreResult; readonly seats?: readonly SeatIndex[] }) {
  const bids: readonly (number | null)[] = seats.map((s) =>
    readNumber(result.breakdown[s], 'bid'),
  );
  const tooks: readonly (number | null)[] = seats.map((s) =>
    readNumber(result.breakdown[s], 'tricks'),
  );
  return (
    <>
      <Row label="bid" values={bids.map((b) => (b === null ? '—' : String(b)))} />
      <Row
        label="took"
        values={tooks.map((took, i) => ({
          text: took === null ? '—' : String(took),
          color: hitColor(bids[i] ?? null, took),
        }))}
        bold
      />
    </>
  );
}

export function BidTookDiffRows({ result, seats = SEATS }: { readonly result: HandScoreResult; readonly seats?: readonly SeatIndex[] }) {
  const bids: readonly (number | null)[] = seats.map((s) =>
    readNumber(result.breakdown[s], 'bid'),
  );
  const tooks: readonly (number | null)[] = seats.map((s) =>
    readNumber(result.breakdown[s], 'tricks'),
  );
  const diffs: readonly (number | null)[] = seats.map((i) => {
    const b = bids[i] ?? null;
    const t = tooks[i] ?? null;
    if (b === null || t === null) return null;
    return t - b;
  });
  return (
    <>
      <Row label="bid" values={bids.map((b) => (b === null ? '—' : String(b)))} />
      <Row
        label="took"
        values={tooks.map((took, i) => ({
          text: took === null ? '—' : String(took),
          color: hitColor(bids[i] ?? null, took),
        }))}
        bold
      />
      <Row
        label="diff"
        values={diffs.map((d) => {
          if (d === null) return '—';
          if (d === 0) return { text: '✓', color: 'var(--t-gold-mid)' };
          return { text: d > 0 ? `+${d}` : `${d}`, color: 'var(--t-red)' };
        })}
        small
      />
    </>
  );
}

/** Under the Rose: bid and took, then what the calls moved (the stake passes between the caller and the seat called). */
export function RoseRows({ result, seats = SEATS }: { readonly result: HandScoreResult; readonly seats?: readonly SeatIndex[] }) {
  const calls = seats.map((s) => (readNumber(result.breakdown[s], 'calling') ?? 0) + (readNumber(result.breakdown[s], 'called') ?? 0));
  return (
    <>
      <BidTookRows result={result} seats={seats} />
      {calls.some((c) => c !== 0) && (
        <Row
          label="calls"
          values={calls.map((c) => (c === 0 ? '—' : { text: c > 0 ? `+${c}` : `−${-c}`, color: c > 0 ? 'var(--t-gold-mid)' : 'var(--t-red)' }))}
          small
        />
      )}
    </>
  );
}

/** Under the Rose: each call of the hand in a line, in the order they were made. */
export function RoseCalls({ calls, playerNames }: { readonly calls: readonly Challenge[]; readonly playerNames: readonly string[] }) {
  if (calls.length === 0) return null;
  const who = (s: SeatIndex, your = false): string => (playerNames[s] === 'You' ? (your ? 'your' : 'you') : your ? `${playerNames[s]}’s` : playerNames[s]!);
  return (
    <ul className="m-0 list-none p-0 text-base leading-snug" style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' }}>
      {calls.map((c, i) => (
        <li key={i}>
          Trick {c.trick}: {who(c.by)} called {who(c.target, true)} {c.bid}, <strong style={{ color: 'var(--t-text)' }}>{c.right ? 'right' : 'wrong'}</strong> ({c.right ? '+' : '−'}{challengePays(c)})
        </li>
      ))}
    </ul>
  );
}
