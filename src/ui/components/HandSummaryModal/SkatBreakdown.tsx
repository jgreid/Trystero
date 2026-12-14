// Skat hand-summary breakdown: the game and who played it with a WON / LOST
// badge, then the sum that made its value, written out part by part ("with 2
// + game + schneider = 4 × ♣12 = 48"), since the value is the thing a new
// player cannot work out alone, and the card points each side took, with the
// two cards of the skat shown at last. A Ramsch hand lists each seat's points
// instead. Reads the per-seat breakdown that modules/skat.ts skatScoring writes.
// A lazy chunk: only Skat asks for it.

import type { Card, Declaration, HandScoreResult, SeatIndex } from '../../../core/types.js';
import { declarationName } from '../../../modules/declaration.js';
import { SUIT_COLOR, SUIT_SYM, rankLabel } from '../../data/cardLabels.js';

interface Props {
  readonly result: HandScoreResult;
  readonly playerNames: readonly [string, string, string, string];
  readonly viewerSeat: SeatIndex;
}

interface Fields {
  readonly skat?: boolean;
  readonly ramsch?: boolean;
  readonly passedOut?: boolean;
  readonly declarer?: SeatIndex;
  readonly declaration?: Declaration;
  readonly bid?: number;
  readonly won?: boolean;
  readonly value?: number;
  readonly kontra?: number;
  readonly declarerPoints?: number;
  readonly cardPoints?: number;
  readonly tricks?: number;
  readonly matadors?: { readonly with: boolean; readonly count: number };
  readonly multiplier?: number;
  readonly base?: number;
  readonly schneider?: boolean;
  readonly schwarz?: boolean;
  readonly overbid?: boolean;
  readonly skatCards?: readonly Card[];
  readonly skatPoints?: number;
  readonly lost?: boolean;
  readonly march?: boolean;
  readonly doubled?: boolean;
  readonly points?: number;
}

const MARK: Readonly<Record<string, string>> = { clubs: '♣', spades: '♠', hearts: '♥', diamonds: '♦', grand: 'Grand ' };

/** The steps of the multiplier, in the order a Skat player counts them. */
export function skatSumParts(f: Pick<Fields, 'matadors' | 'declaration' | 'schneider' | 'schwarz'>): readonly string[] {
  const d = f.declaration;
  if (!d || !f.matadors) return [];
  const parts = [`${f.matadors.with ? 'with' : 'without'} ${f.matadors.count}`, 'game'];
  if (d.hand) parts.push('Hand');
  if (f.schneider || d.schneider) parts.push('schneider');
  if (d.schneider) parts.push('announced');
  if (f.schwarz || d.schwarz) parts.push('schwarz');
  if (d.schwarz) parts.push('announced');
  if (d.ouvert) parts.push('ouvert');
  return parts;
}

function Cards({ cards }: { readonly cards: readonly Card[] }) {
  return (
    <span style={{ fontFamily: 'JetBrains Mono, monospace' }}>
      {cards.map((c) => (
        <span key={c.id} className="mr-1 whitespace-nowrap font-semibold" style={{ color: SUIT_COLOR[c.suit] }}>
          {rankLabel(c)}
          {SUIT_SYM[c.suit]}
        </span>
      ))}
    </span>
  );
}

export default function SkatBreakdown({ result, playerNames, viewerSeat }: Props) {
  const rows = result.breakdown as readonly (Fields | undefined)[];
  const first = rows.find((f) => f?.skat || f?.passedOut);
  const text = { fontFamily: 'Outfit, sans-serif', color: 'var(--t-text-2)' } as const;
  const who = (s: SeatIndex): string => (s === viewerSeat ? 'You' : (playerNames[s] ?? ''));
  if (!first) return null;
  if (first.passedOut) {
    return (
      <div className="my-2 text-center text-sm" style={text}>
        Nobody bid: the hand was thrown in.
      </div>
    );
  }
  if (first.ramsch) {
    const seats = ([0, 1, 2] as SeatIndex[]).filter((s) => rows[s]?.ramsch);
    return (
      <div className="my-2 flex flex-col items-center gap-1 text-sm" style={text}>
        <div className="text-lg font-semibold" style={{ color: 'var(--t-text)' }}>
          Ramsch{first.doubled ? ' · doubled: someone took no trick' : ''}
        </div>
        <div>
          {seats.map((s, i) => (
            <span key={s}>
              {i > 0 && ' · '}
              <span className={rows[s]!.lost || rows[s]!.march ? 'font-bold' : ''} style={rows[s]!.lost ? { color: '#e06666' } : rows[s]!.march ? { color: '#6cc58c' } : {}}>
                {who(s)} {rows[s]!.cardPoints}
              </span>
            </span>
          ))}
        </div>
        {first.skatCards && first.skatCards.length > 0 && (
          <div>
            The skat went with the last trick: <Cards cards={first.skatCards} />
          </div>
        )}
      </div>
    );
  }
  // The declarer's own line: `tricks` and `cardPoints` are each seat's, and the first line is the viewer's ("Platt took 7 tricks" under a Null that came home).
  const f = (first.declarer !== undefined ? rows[first.declarer] : undefined) ?? first;
  const d = f.declaration;
  if (f.declarer === undefined || !d) return null;
  const won = f.won === true;
  const value = f.value ?? 0;
  const parts = skatSumParts(f);
  const natural = (f.multiplier ?? 0) * (f.base ?? 0);
  const inTricks = (f.declarerPoints ?? 0) - (f.skatPoints ?? 0);
  const total = 120;
  // The `kontra` house rule: the score, not the game's value, counts twice or four times.
  const k = f.kontra ?? 1;
  const kontra = k === 4 ? ', Kontra and Re ×4' : k === 2 ? ', Kontra ×2' : '';
  return (
    <div className="my-2 flex flex-col items-center gap-1 text-center">
      <div className="flex flex-wrap items-center justify-center gap-3">
        <span className="text-2xl font-semibold" style={{ fontFamily: 'JetBrains Mono, monospace', color: d.game === 'hearts' || d.game === 'diamonds' ? '#e06666' : 'var(--t-text)' }}>
          {declarationName(d)}
        </span>
        <span
          className="rounded-sm px-2 py-0.5 text-xs font-bold uppercase tracking-widest"
          style={{ background: won ? 'rgba(80,170,110,0.18)' : 'rgba(220,90,90,0.18)', color: won ? '#6cc58c' : '#e06666' }}
        >
          {won ? 'won' : f.overbid ? 'overbid' : 'lost'}
        </span>
        <span className="text-sm" style={text}>
          by {who(f.declarer)} · bid {f.bid}
        </span>
      </div>
      <div className="text-base font-semibold" style={{ ...text, color: 'var(--t-text)' }} aria-label="What the game was worth">
        {parts.length > 0 ? (
          <>
            {parts.join(' + ')} = {f.multiplier} × {MARK[d.game]}
            {f.base} = {natural}
          </>
        ) : (
          <>{declarationName(d)} is always worth {value}</>
        )}
        {f.overbid && ` · under the bid of ${f.bid}, so it counts ${value}`}
        {' · '}
        <span style={{ color: won ? '#6cc58c' : '#e06666' }}>{won ? `won${kontra}: +${k * value}` : `lost, doubled${kontra}: −${2 * k * value}`}</span>
      </div>
      <div className="text-sm" style={text}>
        {d.game === 'null' ? (
          <>{who(f.declarer)} took {f.tricks === 0 ? 'no trick' : `${f.tricks} trick${f.tricks === 1 ? '' : 's'}`}</>
        ) : (
          <>
            {who(f.declarer)} took {f.declarerPoints} of {total} ({inTricks} in tricks, {f.skatPoints} in the skat) · the defenders {total - (f.declarerPoints ?? 0)}
          </>
        )}
        {f.skatCards && f.skatCards.length > 0 && (
          <>
            {' · '}skat: <Cards cards={f.skatCards} />
          </>
        )}
      </div>
    </div>
  );
}
