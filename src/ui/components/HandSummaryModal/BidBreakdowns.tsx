// Oh Hell and Wizard score breakdowns. Both render bid/took rows; Wizard
// additionally renders the diff so the over-/under-bid is glanceable.

import type { HandScoreResult, SeatIndex } from '../../../core/types.js';
import { hitColor, readNumber, Row, SEATS } from './primitives.js';

export function BidTookRows({ result, seats = SEATS }: { readonly result: HandScoreResult; readonly seats?: readonly SeatIndex[] }) {
  const bids: readonly (number | null)[] = seats.map((s) =>
    readNumber(result.breakdown[s], 'bid'),
  );
  const tooks: readonly (number | null)[] = seats.map((s) =>
    readNumber(result.breakdown[s], 'tricks'),
  );
  return (
    <div className="mb-2 space-y-1">
      <Row label="bid" values={bids.map((b) => (b === null ? '—' : String(b)))} />
      <Row
        label="took"
        values={tooks.map((took, i) => ({
          text: took === null ? '—' : String(took),
          color: hitColor(bids[i] ?? null, took),
        }))}
        bold
      />
    </div>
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
    <div className="mb-2 space-y-1">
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
    </div>
  );
}
