// The post-mortem on a daily board: a friend's play of today's deal beside
// your own (data/handCompare.ts). Opened from a friends board's row once you
// have played the board yourself; the board sends nobody's play before that.
//
// One dialog. On top, what the difference was worth between the two of you
// and where the two tables parted, in a sentence each. Under it the auction
// (once when both tables bid alike, else each table's) and the two tables'
// tricks side by side, a row a trick; on a phone they follow one another. The
// call and the card where they part are ringed at both tables. A lazy chunk
// of its own, with its layout (styles/compare.css).

import type { CSSProperties } from 'react';
import type { GameDef, HandState, SeatIndex } from '../../core/types.js';
import { Modal } from './WelcomeModal/Modal.js';
import { IS_RED, SUIT_SYM, rankLabel } from '../data/cardLabels.js';
import { auctionColumns, auctionGrid, callLabel } from '../data/auctionLedger.js';
import '../styles/compare.css';
import { callsOf, compareHands, partingWords, replayRecord, swingImps, swingWords } from '../data/handCompare.js';

/** One table's line on the board: who, and what the board already says of the result. */
export interface CompareSide {
  readonly name: string;
  /** "4♠ by S, 11 tricks", "Passed out". */
  readonly played: string;
  readonly nsScore: number;
  /** The day's figure in words ("+2.3 IMPs"). */
  readonly figure: string;
  /** The record of calls and cards (wire/handRecord.ts), when there is one. */
  readonly play: string | null;
}

export interface HandCompareProps {
  readonly def: GameDef;
  /** Today's deal, before a call. */
  readonly dealt: HandState;
  readonly title: string;
  /** The seat both players sat in. */
  readonly viewer: SeatIndex;
  /** The names at the reader's table (the regulars are the same at every table). */
  readonly names: readonly string[];
  readonly mine: CompareSide | null;
  readonly theirs: CompareSide;
  readonly onClose: () => void;
}

const dim: CSSProperties = { color: 'var(--t-text-muted)' };
const serif: CSSProperties = { fontFamily: 'Cormorant Garamond, serif' };
const LETTER = ['S', 'W', 'N', 'E'] as const;
const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
const tableOf = (who: string): string => (who === 'You' ? 'Your' : `${who}’s`);

export function HandCompare({ def, dealt, title, viewer, names, mine, theirs, onClose }: HandCompareProps) {
  const theirHand = theirs.play === null ? null : replayRecord(def, dealt, theirs.play);
  const myHand = mine === null || mine.play === null ? null : replayRecord(def, dealt, mine.play);
  const cmp = myHand !== null && theirHand !== null ? compareHands(myHand, theirHand) : null;
  const lines = cmp !== null && myHand !== null ? partingWords(cmp, myHand, viewer, names, theirs.name) : [];
  // Both tables bid alike: the auction is shown once.
  const oneAuction = cmp !== null && cmp.auction === null;
  const sides = [
    ...(mine !== null && myHand !== null ? [{ who: 'You', side: mine, hand: myHand }] : []),
    ...(theirHand !== null ? [{ who: theirs.name, side: theirs, hand: theirHand }] : []),
  ];
  const back = (
    <button type="button" onClick={onClose} className="min-h-11 rounded-sm border px-4 text-xs font-semibold uppercase tracking-widest" style={{ borderColor: 'var(--t-gold)', color: 'var(--t-gold-bright)', background: 'var(--t-border-soft)' }}>
      back to the board
    </button>
  );
  return (
    <Modal ariaLabel={`You and ${theirs.name}: ${title}`} onClose={onClose} maxWidth={1040}>
      <div className="text-xs uppercase tracking-[0.1em]" style={{ color: 'var(--t-gold)' }}>
        {title} · you and {theirs.name}
      </div>
      {mine !== null && (
        <div className="mt-1 text-2xl" style={{ ...serif, color: 'var(--t-gold-bright)' }}>
          {swingWords(swingImps(mine.nsScore, theirs.nsScore), theirs.name)}
        </div>
      )}
      {lines.map((l) => (
        <p key={l} className="m-0 mt-1 text-base">
          {l}
        </p>
      ))}
      {theirHand === null && (
        <p className="m-0 mt-1 text-base" style={dim}>
          {theirs.name}’s play of this board could not be read.
        </p>
      )}
      {theirHand !== null && myHand === null && (
        <p className="m-0 mt-1 text-sm" style={dim}>
          Your own play of this board was not kept, so there is nothing to set beside it.
        </p>
      )}
      {sides.length > 0 && (
        <div className="t-cmp">
          <div className="t-cmp-auctions">
            {(oneAuction ? sides.slice(0, 1) : sides).map(({ who, hand }) => (
              <Auction key={who} caption={oneAuction ? 'The auction, the same at both tables' : `${tableOf(who)} auction`} hand={hand} viewer={viewer} part={cmp?.auction?.index ?? -1} />
            ))}
          </div>
          {sides.map(({ who, side, hand }) => (
            <section key={who} aria-label={`${tableOf(who)} table`} className="min-w-0">
              <h3 className="m-0 text-lg" style={serif}>
                {who}
              </h3>
              <div className="text-sm">
                {side.played} · {signed(side.nsScore)} · <span style={dim}>{side.figure}</span>
              </div>
              <Tricks hand={hand} viewer={viewer} part={cmp?.play?.index ?? -1} />
            </section>
          ))}
          {/* What the marks mean and the way back: under the auction on a wide window, where the column has room, else last. */}
          <div className="t-cmp-foot">
            {theirHand !== null && theirHand.completedTricks.length > 0 && (
              <p className="m-0 mb-2 text-xs" style={dim}>
                Underlined: the card led. Boxed: the card that won the trick.{cmp !== null && (cmp.auction !== null || cmp.play !== null) ? ' Ringed: where the two tables part.' : ''}
              </p>
            )}
            {back}
          </div>
        </div>
      )}
      {sides.length === 0 && <div className="mt-3">{back}</div>}
    </Modal>
  );
}

const letterOf = (seat: SeatIndex, viewer: SeatIndex): string => LETTER[(seat - viewer + 4) % 4]!;

function Auction({ caption, hand, viewer, part }: { readonly caption: string; readonly hand: HandState; readonly viewer: SeatIndex; readonly part: number }) {
  const calls = callsOf(hand);
  return (
    <table className="text-sm">
      <caption className="text-xs uppercase tracking-widest" style={dim}>
        {caption}
      </caption>
      <thead>
        <tr className="text-xs" style={dim}>
          {auctionColumns(hand.dealer).map((s) => (
            <th key={s} scope="col">
              {letterOf(s, viewer)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {auctionGrid(calls, hand.dealer).map((row, r) => (
          <tr key={r}>
            {row.map((i, c) => {
              const label = i === null ? null : callLabel(calls[i]!.call);
              return (
                <td key={c}>
                  {label !== null && (
                    <span
                      className={i === part ? 't-cmp-part' : undefined}
                      style={label.red ? { color: 'var(--t-suit-hearts)' } : label.kind === 'pass' ? dim : undefined}
                      {...(i === part ? { 'data-parting': 'call' } : {})}
                    >
                      {label.text}
                    </span>
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Tricks({ hand, viewer, part }: { readonly hand: HandState; readonly viewer: SeatIndex; readonly part: number }) {
  if (hand.completedTricks.length === 0) return null;
  const seats = [0, 1, 2, 3].map((o) => ((viewer + o) % 4) as SeatIndex);
  return (
    <table className="mt-1 text-sm">
      <caption className="sr-only">Tricks</caption>
      <thead>
        <tr className="text-xs" style={dim}>
          <th scope="col" className="t-cmp-n">
            <span className="sr-only">Trick</span>
          </th>
          {seats.map((s) => (
            <th key={s} scope="col">
              {letterOf(s, viewer)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {hand.completedTricks.map((t, n) => (
          <tr key={n}>
            <th scope="row" className="text-xs" style={dim}>
              {n + 1}
            </th>
            {seats.map((s) => {
              const turn = t.plays.findIndex((p) => p.seat === s);
              const p = t.plays[turn];
              if (p === undefined) return <td key={s} />;
              const parting = n * 4 + turn === part;
              const cls = [turn === 0 ? 't-cmp-led' : '', t.winner === s ? 't-cmp-won' : '', parting ? 't-cmp-part' : ''].filter((c) => c !== '').join(' ');
              return (
                <td key={s}>
                  <span
                    {...(cls !== '' ? { className: cls } : {})}
                    style={{ color: IS_RED[p.card.suit] ? 'var(--t-suit-hearts)' : 'var(--t-text)' }}
                    {...(parting ? { 'data-parting': 'card' } : {})}
                  >
                    {SUIT_SYM[p.card.suit]}
                    {rankLabel(p.card)}
                  </span>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
