// The score column's main panel for Skat: who said what in the bidding (one
// seat names numbers, another holds or passes, so a list reads better than
// Bridge's four-column grid; once it is over, how far each seat went), the game, who plays it alone and at what
// bid, and (at the Beginner level) the card points each side has taken towards 61. The declarer also
// sees what their game is worth and the sum that makes it. A lazy chunk: only
// Skat asks for it.

import type { Card, HandState, SeatIndex } from '../../core/types.js';
import { declarationName } from '../../modules/declaration.js';
import { SKAT_BASE, declaredValue, matadors, skatPointsIn, skatRace, skatUndertaking } from '../../modules/skat.js';

interface SkatBoardProps {
  readonly state: HandState;
  readonly playerNames: readonly [string, string, string, string];
  readonly viewerSeat: SeatIndex;
  /** Memory aids (the Beginner level): the running count of card points each side has taken. */
  readonly aids?: boolean;
}

const SEATS: readonly SeatIndex[] = [0, 1, 2];

/** The viewer's own cards this hand: held, played, and the skat once they have seen it. */
function ownCards(state: HandState, seat: SeatIndex): readonly Card[] {
  const played = state.completedTricks.flatMap((t) => t.plays.filter((p) => p.seat === seat).map((p) => p.card));
  const open = state.phase.kind === 'playing' ? state.phase.trick.plays.filter((p) => p.seat === seat).map((p) => p.card) : [];
  return [...(state.hands[seat] ?? []), ...played, ...open, ...(state.kittySeenBy === seat ? (state.kitty ?? []) : [])];
}

export default function SkatBoard({ state, playerNames, viewerSeat, aids = false }: SkatBoardProps) {
  const contract = state.contract ?? null;
  const d = contract?.declared;
  const calls = state.phase.kind === 'auction' ? state.phase.calls : (state.auctionRecord ?? []);
  const panel = { background: 'var(--t-panel)', border: '1px solid rgba(201,169,97,0.28)', boxShadow: '0 4px 12px rgba(0,0,0,0.35)' } as const;
  const kicker = { color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif', letterSpacing: '0.08em' } as const;
  const mono = { fontFamily: 'JetBrains Mono, monospace' } as const;
  const who = (s: SeatIndex): string => (s === viewerSeat ? 'You' : (playerNames[s] ?? ''));
  const mine = contract?.declarer === viewerSeat;
  // A table counts its points in its head: the running count is shown as an aid, and when the hand is over.
  const aim = d ? skatUndertaking(d) : null;
  const need = aim === 'ninety' ? 90 : 61;
  const race = (aim === 'sixtyOne' || aim === 'ninety') && (aids || state.phase.kind === 'scoring') ? skatRace(state) : null;
  const away = mine && state.kittySeenBy === viewerSeat ? skatPointsIn(state.kitty ?? []) : 0;

  // What each call was: a number, a hold of the number before it, or a pass.
  let standing = 0;
  const each = calls.map((c) => {
    if (c.call.kind !== 'bid') return { seat: c.seat, text: c.seat === viewerSeat ? 'pass' : 'passes', bid: false };
    const hold = c.call.level === standing;
    standing = c.call.level;
    return { seat: c.seat, text: hold ? `holds ${standing}` : `${standing}`, bid: true };
  });
  // Once the bidding is over, what the table remembers of it: how far each player went, one line a seat.
  const said = !contract
    ? each
    : SEATS.map((seat) => {
        let top = 0;
        let held = false;
        let level = 0;
        for (const c of calls) {
          if (c.call.kind !== 'bid') continue;
          if (c.seat === seat) {
            top = c.call.level;
            held = c.call.level === level;
          }
          level = c.call.level;
        }
        return top === 0
          ? { seat, text: 'passed', bid: false }
          : { seat, text: seat === contract.declarer ? `${top}` : held ? `held ${top}` : `bid ${top}`, bid: true };
      });

  let worth: string | null = null;
  if (mine && d) {
    const cards = ownCards(state, viewerSeat);
    const value = declaredValue(cards, d);
    // Short of the bid, the game is lost unless a schneider lifts it.
    const under = value < (contract?.level ?? 0) ? ` · under your bid of ${contract?.level}` : '';
    if (d.game === 'null') worth = `Worth ${value}${under}`;
    else {
      const m = matadors(cards, d.game);
      worth = `Worth ${value}: ${m.with ? 'with' : 'without'} ${m.count}, ${value / SKAT_BASE[d.game]} × ${SKAT_BASE[d.game]}${under}`;
    }
  }

  return (
    <section className="rounded-xl p-3" style={panel} aria-label="Bidding and game">
      {contract && (
        <div>
          <div className="text-xs font-semibold uppercase" style={kicker}>
            {d ? 'Game' : 'Declarer'}
          </div>
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-2xl font-semibold" style={{ ...mono, color: d?.game === 'hearts' || d?.game === 'diamonds' ? '#e06666' : 'var(--t-gold-bright)' }}>
              {d ? declarationName(d) : who(contract.declarer)}
            </span>
            <span className="text-sm" style={{ color: 'var(--t-text)' }}>
              {d ? `by ${who(contract.declarer)} · bid ${contract.level}` : `at ${contract.level}`}
            </span>
          </div>
          {contract.doubling !== 'none' && (
            <div className="text-sm font-semibold" style={{ color: 'var(--t-gold-bright)' }}>
              {contract.doubling === 'redoubled' ? 'Kontra and Re: the score counts four times' : 'Kontra: the score counts double'}
            </div>
          )}
          {worth && (
            <div className="text-sm font-semibold" style={{ color: 'var(--t-text-2)' }}>
              {worth}
            </div>
          )}
        </div>
      )}
      {race && contract && (
        <table className="mt-1 w-full text-sm" style={{ color: 'var(--t-text)' }} aria-label="Card points taken">
          <tbody style={mono}>
            <tr>
              <th scope="row" className="text-left font-normal" style={{ fontFamily: 'Outfit, sans-serif' }}>
                {who(contract.declarer)} <span style={{ color: 'var(--t-text-3)' }}>· {need} wins</span>
              </th>
              <td className="text-right text-lg font-bold">{race.declarer + away}</td>
            </tr>
            <tr>
              <th scope="row" className="text-left font-normal" style={{ fontFamily: 'Outfit, sans-serif' }}>
                {mine ? 'Defenders' : 'Your side'} <span style={{ color: 'var(--t-text-3)' }}>· {121 - need} beats it</span>
              </th>
              <td className="text-right text-lg font-bold">{race.defenders}</td>
            </tr>
          </tbody>
        </table>
      )}
      {said.length > 0 && (
        <div className={contract ? 't-tight-hide mt-2' : ''}>
          <div className="text-xs font-semibold uppercase" style={kicker}>
            Bidding
          </div>
          <ol className="m-0 list-none p-0 text-sm" style={{ color: 'var(--t-text-2)' }} aria-label="The bidding">
            {said.map((c, i) => (
              <li key={i}>
                {who(c.seat)}{c.bid ? ':' : ''}{' '}
                <span className="font-semibold" style={{ ...mono, color: c.bid ? 'var(--t-gold-bright)' : 'var(--t-text-muted)' }}>{c.text}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {!contract && said.length === 0 && (
        <div className="text-sm" style={{ color: 'var(--t-text-3)' }}>
          Dealer: {who(state.dealer)} · bids start at 18
        </div>
      )}
    </section>
  );
}
