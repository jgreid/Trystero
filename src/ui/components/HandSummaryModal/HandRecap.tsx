// End-of-hand recap: all four hands as dealt (data/handRecap.ts), laid out
// round a compass from the viewer's seat, one row per suit like a bridge
// diagram. Asked for from play (2026-12-05): "a chance to see the whole hand
// after play is over". Bridge marks the declarer and the dummy (Five Hundred,
// the declarer only: its partner plays an ordinary hand).

import { useState } from 'react';
import type { Card, Contract, HandState, SeatIndex, Suit } from '../../../core/types.js';
import { IS_RED, SUIT_COLOR, SUIT_NAME, SUIT_SYM, rankLabel } from '../../data/cardLabels.js';
import { recapHands } from '../../data/handRecap.js';
import '../../styles/deal.css';

const ROWS: readonly Suit[] = ['horn', 'spades', 'hearts', 'diamonds', 'clubs', 'wizard', 'jester', 'joker'];
const OPTIONAL: ReadonlySet<Suit> = new Set(['horn', 'wizard', 'jester', 'joker']);

export function HandRecap({
  hand,
  playerNames,
  viewerSeat,
  players = 4,
  declarerWord = 'declarer',
  nest = false,
}: {
  readonly hand: HandState;
  readonly playerNames: readonly [string, string, string, string];
  readonly viewerSeat: SeatIndex;
  /** Three players (Ninety-Nine): left and right of the viewer, no north. */
  readonly players?: 3 | 4 | 5 | 6;
  /** What the game calls the seat that won the bidding (Pitch: the pitcher). */
  readonly declarerWord?: string;
  /** Rook: show the cards the bidder laid away, which go to the last trick. */
  readonly nest?: boolean;
}) {
  const hands = recapHands(hand);
  // Open on a wide screen. On a phone the four hands are a screen of their
  // own, and open they pushed "Next hand" below the fold after every hand.
  const [open, setOpen] = useState(() => typeof window === 'undefined' || window.innerWidth >= 640);
  if (hands === null) return null;
  const at = (offset: number) => ((viewerSeat + offset) % players) as SeatIndex;
  const contract = hand.contract ?? null;
  // Rook: the five the bidder laid away, where this screen was sent them (card backs otherwise).
  const nestCards = (hand.kitty ?? []).filter((c) => !c.id.startsWith('__placeholder'));
  // The width the three columns ask for, in ems of the hands' type (the widest hand of each column, and the two
  // gaps): beside the score the type is set from it, so a deal of long suits (Pinochle's twenty cards) is a
  // size down and never over its neighbour, and a deal of short ones is as large as the sheet's figures.
  const columns: readonly (readonly number[])[] =
    players === 3 ? [[1], [0], [2]] : players === 4 ? [[1], [2, 0], [3]] : players === 5 ? [[2, 1], [0], [3, 4]] : [[2, 1], [3, 0], [4, 5]];
  const ems = columns.reduce((sum, col) => sum + Math.max(...col.map((o) => handEms(hands[at(o)] ?? [], playerNames[at(o)] ?? ''))), 2.6);
  // The lines of the tallest hand (its name and a line a suit): the type is set from the window's height for a hand
  // of five lines, so a pack with a fifth suit (the Muted Horn's horns) is set a size down and the dialog does not scroll.
  const lines = Math.max(5, ...hands.map((h) => 1 + new Set(h.map((c) => c.suit)).size));
  const seat = (s: SeatIndex, area: string) => (
    <div style={{ gridArea: area }} className="min-w-0">
      <SeatHand cards={hands[s]} name={playerNames[s]} role={roleOf(contract, s, declarerWord)} laidAside={hand.discards?.[s] ?? (nest && contract?.declarer === s ? nestCards : null)} asideWord={hand.discards ? 'bid with' : 'laid away'} tenHigh={hand.melds !== undefined} />
    </div>
  );
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="t-sum-all t-deal">
      <summary
        className="t-sum-h cursor-pointer"
      >
        The whole hand
      </summary>
      <div
        role="group"
        aria-label={`All ${['three', 'four', 'five', 'six'][players - 3]} hands as dealt`}
        className={`${players === 4 ? 't-sum-compass ' : players === 3 ? 't-sum-tri ' : ''}t-deal-hands mt-2 grid`}
        style={{
          ['--t-deal-ems' as string]: ems.toFixed(1),
          ['--t-deal-lines' as string]: lines,
          // Each column as wide as its hands: a long name or a long suit keeps its line, and the spare width goes between the columns.
          gridTemplateColumns: 'repeat(3, minmax(0, auto))',
          justifyContent: 'space-between',
          // North over South in the middle, West and East beside them: a compass two hands tall, not three.
          gridTemplateAreas: players === 3 ? "'w s e'" : players === 4 ? "'w n e' 'w s e'" : players === 5 ? "'nw . ne' 'w s e'" : "'nw n ne' 'w s e'",
          alignItems: 'center',
        }}
      >
        {players === 4 && seat(at(2), 'n')}
        {players > 4 && seat(at(2), 'nw')}
        {players === 6 && seat(at(3), 'n')}
        {players > 4 && seat(at(players - 2), 'ne')}
        {seat(at(1), 'w')}
        {seat(at(players - 1), 'e')}
        {seat(at(0), 's')}
      </div>
    </details>
  );
}

/** A hand's width in ems, near enough: its longest suit (a pip, then ranks a space apart) or its name. */
function handEms(cards: readonly Card[], name: string): number {
  const bySuit = new Map<Suit, number>();
  for (const c of cards) bySuit.set(c.suit, (bySuit.get(c.suit) ?? 0) + rankLabel(c).length * 0.68 + 0.3);
  return Math.max(name.length * 0.68, 1.4 + Math.max(0, ...bySuit.values()));
}

function roleOf(contract: Contract | null, s: SeatIndex, declarerWord: string): string | null {
  if (contract === null) return null;
  if (contract.declarer === s) return declarerWord;
  if (contract.dummy === s && !contract.noDummy) return 'dummy';
  return null;
}

function SeatHand({
  cards,
  name,
  role,
  laidAside,
  asideWord,
  tenHigh,
}: {
  readonly cards: readonly Card[];
  readonly name: string;
  readonly role: string | null;
  /** Ninety-Nine: the bid-cards laid aside (shown once the hand is over), or null. */
  readonly laidAside: readonly Card[] | null;
  readonly asideWord: string;
  /** The ten ranks next below the ace (a game with meld: Pinochle). */
  readonly tenHigh: boolean;
}) {
  const key = (c: Card): number => (tenHigh && c.rank === 10 ? 13.5 : c.rank);
  return (
    <div role="group" aria-label={`${name}'s hand: ${cards.length} cards`} className="flex min-w-0 flex-col">
      <div className="t-deal-name t-sum-name flex flex-wrap items-baseline gap-x-1.5">
        {name}
        {role && (
          <span className="text-xs uppercase not-italic tracking-widest" style={{ color: 'var(--t-gold-mid)', fontFamily: 'Outfit, sans-serif' }}>
            {role}
          </span>
        )}
      </div>
      {ROWS.map((suit) => {
        const row = cards.filter((c) => c.suit === suit).sort((a, b) => key(b) - key(a));
        if (row.length === 0 && OPTIONAL.has(suit)) return null;
        return (
          <div key={suit} className="t-deal-suit flex items-baseline gap-x-1" aria-label={`${SUIT_NAME[suit]}: ${row.map(rankLabel).join(' ') || 'none'}`}>
            <span aria-hidden className="t-deal-pip shrink-0 text-center" style={{ color: SUIT_COLOR[suit] }}>
              {SUIT_SYM[suit]}
            </span>
            <span aria-hidden className="min-w-0" style={{ color: IS_RED[suit] ? 'var(--t-suit-hearts)' : 'var(--t-text)', fontFamily: 'Outfit, sans-serif' }}>
              {row.length === 0 ? '—' : row.map(rankLabel).join(' ')}
            </span>
          </div>
        );
      })}
      {laidAside !== null && laidAside.length > 0 && (
        <div className="text-xs" style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}>
          {asideWord}{' '}
          {laidAside.map((c) => (
            <span key={c.id} style={{ color: IS_RED[c.suit] ? 'var(--t-suit-hearts)' : 'var(--t-text)' }}>
              {SUIT_SYM[c.suit]}
              {rankLabel(c)}{' '}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
