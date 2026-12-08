// Per-seat bot panel. Horizontal variant for North; vertical for East/West.
// Renders name, score, trick/hand counts, chips, and (when present) a speech
// bubble. No bid badge yet.
//
// The vertical panel fills its grid cell (the felt's 280 px middle row) rather
// than a fixed 380 px that overflowed into the South strip (K17). Below 768 px
// both variants drop the face-down stacks and the speech bubble
// (`.t-hide-phone`) and show the card count as text: West and East sit side by
// side as compact panels above the trick area.

import type { SeatPosition } from '../data/seatPosition.js';
import type { CSSProperties, ReactNode } from 'react';
import type { SeatPresence } from '../../wire/types.js';
import { SpeechBubble, type Speech } from './SpeechBubble.js';
import { formatScore } from '../data/formatScore.js';

export interface BotPanelProps {
  readonly name: string;
  readonly score: number;
  readonly handCount: number;
  readonly tricksWon: number;
  readonly isActive: boolean;
  readonly isDealer: boolean;
  readonly seatLabel?: string;
  /** The bot's strategy in words ("Tactician: rule-based play"), shown as the name's tooltip, not as a chip (3.1 redesign). */
  readonly strategyShort?: string;
  /**
   * The seat's one number this hand (3.1 redesign "each number once"): a bid badge in
   * exact-bid games, points in Hearts, tricks otherwise. Absent: tricks.
   */
  readonly stat?: ReactNode;
  readonly position: SeatPosition;
  readonly speech?: Speech | null;
  /** Remote mode: who is behind the seat. Absent in local mode (nothing is drawn). */
  readonly presence?: SeatPresence;
  /** Knockout Whist: the seat sits this hand out (knocked out). Dimmed, with an "out" chip. */
  readonly out?: boolean;
  /**
   * A face-up hand drawn in place of the face-down stack (Bridge's dummy once
   * the opening lead is made). Shown at every width, the speech bubble dropped.
   */
  readonly exposed?: ReactNode;
  /** Bridge: the seat's bid-card button; it stands where the bot-tier chip would. */
  readonly cardButton?: ReactNode;
  /** Opens this seat's card (3.1 redesign): the name becomes a button. */
  readonly onOpen?: () => void;
}

const ACTIVE_GLOW =
  '0 0 22px rgba(201, 169, 97, 0.32), 0 4px 12px rgba(0,0,0,0.4)';
const RESTING_SHADOW = '0 4px 12px rgba(0,0,0,0.3)';

function frame(isActive: boolean): CSSProperties {
  return {
    background: isActive ? 'var(--t-border-soft)' : 'var(--t-panel)',
    border: '1px solid',
    borderColor: isActive ? 'var(--t-gold)' : 'var(--t-border-mid)',
    boxShadow: isActive ? ACTIVE_GLOW : RESTING_SHADOW,
  };
}

export function BotPanel(props: BotPanelProps) {
  const { position } = props;
  if (position === 'west' || position === 'east') {
    return <VerticalPanel {...props} />;
  }
  return <HorizontalPanel {...props} />;
}

function VerticalPanel({
  name,
  score,
  handCount,
  tricksWon,
  isActive,
  isDealer,
  seatLabel,
  strategyShort,
  speech,
  presence,
  out,
  exposed,
  cardButton,
  stat,
  onOpen,
}: BotPanelProps) {
  return (
    <div
      className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl backdrop-blur-xs transition-all duration-300"
      style={{ ...frame(isActive), padding: '0.8rem 0.7rem', ...(out ? OUT_STYLE : {}) }}
    >
      <div className="mb-2 flex items-center justify-between">
        {seatLabel && <SeatChip label={seatLabel} />}
        {/* A phone has no room for both: the seat's one number takes the
            score's place (the match score is in the scoreboard below). */}
        <span className="t-phone-only">{stat ?? <TrickCount value={tricksWon} />}</span>
        <span className="t-hide-phone">
          <ScoreTag score={score} />
        </span>
      </div>
      <div
        className="mb-1.5 wrap-break-word text-xl leading-tight"
        style={{
          color: isActive ? 'var(--t-text)' : 'var(--t-text-3)',
          fontFamily: 'Cormorant Garamond, serif',
          fontStyle: 'italic',
          lineHeight: 1.1,
        }}
        {...(strategyShort ? { title: strategyShort } : {})}
      >
        <SeatName name={name} onOpen={onOpen} />
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        {cardButton}
        {presence !== undefined && <PresenceChip presence={presence} />}
        {out && <OutChip />}
        {isDealer && <DealerChip />}
        {isActive && <ActiveDot />}
      </div>
      {exposed === undefined && speech !== undefined && (
        <div className="t-hide-phone">
          <SpeechBubble speech={speech} />
        </div>
      )}
      {exposed !== undefined ? (
        <div className="flex min-h-0 flex-1 flex-col">{exposed}</div>
      ) : (
        <div className="t-hide-phone flex min-h-0 flex-1 flex-col">
          <FaceDownStack count={handCount} />
        </div>
      )}
      <div className="t-hide-phone flex flex-wrap items-baseline gap-x-2">{stat ?? <TrickCount value={tricksWon} />}</div>
    </div>
  );
}

function HorizontalPanel({
  name,
  score,
  handCount,
  tricksWon,
  isActive,
  isDealer,
  seatLabel,
  strategyShort,
  speech,
  presence,
  out,
  exposed,
  cardButton,
  stat,
  onOpen,
}: BotPanelProps) {
  return (
    <div
      className="flex h-full flex-col rounded-xl backdrop-blur-xs transition-all duration-300"
      style={{ ...frame(isActive), padding: '0.7rem 1rem', ...(out ? OUT_STYLE : {}) }}
    >
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex min-w-0 items-baseline gap-1.5">
          {seatLabel && <SeatChip label={seatLabel} />}
          <span
            className="truncate text-2xl"
            style={{
              color: isActive ? 'var(--t-text)' : 'var(--t-text-3)',
              fontFamily: 'Cormorant Garamond, serif',
              fontStyle: 'italic',
            }}
            {...(strategyShort ? { title: strategyShort } : {})}
          >
            <SeatName name={name} onOpen={onOpen} />
          </span>
          {isDealer && <DealerChip />}
          {isActive && <ActiveDot />}
        </div>
        <div className="flex items-baseline gap-3">
          {cardButton}
          {presence !== undefined && <PresenceChip presence={presence} />}
          {out && <OutChip />}
          <span className="t-phone-only">{stat ?? <TrickCount value={tricksWon} />}</span>
          <span className="t-hide-phone">
            <ScoreTag score={score} />
          </span>
        </div>
      </div>
      {exposed === undefined && speech !== undefined && (
        <div className="t-hide-phone mt-1">
          <SpeechBubble speech={speech} />
        </div>
      )}
      {exposed}
      <div className="t-hide-phone mt-2 flex flex-1 flex-wrap items-center gap-3">
        {exposed === undefined && (
          <span className="t-hide-phone">
            <FaceDownStack count={handCount} horizontal />
          </span>
        )}
        {stat ?? <TrickCount value={tricksWon} />}
      </div>
    </div>
  );
}

/** The seat's name; a button that opens the seat card when the table offers one. */
function SeatName({ name, onOpen }: { readonly name: string; readonly onOpen: (() => void) | undefined }) {
  if (!onOpen) return <>{name}</>;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${name}: seat card`}
      aria-haspopup="dialog"
      className="t-seat-name max-w-full truncate text-left"
      style={{ font: 'inherit', color: 'inherit', textDecoration: 'underline dotted', textDecorationColor: 'var(--t-border-mid)', textUnderlineOffset: '0.2em' }}
    >
      {name}
    </button>
  );
}

const OUT_STYLE: CSSProperties = { opacity: 0.45 };

/** Knockout Whist: this seat has been knocked out. */
function OutChip() {
  return (
    <span
      className="rounded-sm text-xs uppercase tracking-widest"
      title="knocked out: dealt no cards"
      style={{
        color: 'var(--t-text-muted)',
        background: 'var(--t-border-soft)',
        border: '1px solid var(--t-border-mid)',
        fontFamily: 'Outfit, sans-serif',
        padding: '2px 5px',
        fontWeight: 600,
      }}
    >
      out
    </span>
  );
}

/** The seat's match score: small and labelled, so a bare "0" is never mistaken for tricks (3.1 redesign). */
function ScoreTag({ score }: { score: number }) {
  return (
    <span
      className="whitespace-nowrap text-sm leading-none"
      title="Match score"
      style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}
    >
      score <span style={{ color: 'var(--t-text)', fontWeight: 600 }}>{formatScore(score)}</span>
    </span>
  );
}

function SeatChip({ label }: { label: string }) {
  return (
    <span
      className="shrink-0 rounded-sm text-xs font-semibold uppercase leading-none"
      style={{
        color: 'var(--t-gold-bright)',
        background: 'var(--t-border-soft)',
        border: '1px solid rgba(201,169,97,0.45)',
        fontFamily: 'Outfit, sans-serif',
        letterSpacing: '0.08em',
        padding: '2px 5px',
      }}
    >
      {label}
    </span>
  );
}

/**
 * Remote mode only: "away" (the player's connection dropped; the seat waits,
 * then a stand-in takes it) or "bot" (a server-side bot drives the seat — a
 * fill bot, or a stand-in for an away player). Connected and empty seats
 * draw nothing.
 */
export function PresenceChip({ presence }: { presence: SeatPresence }) {
  if (presence !== 'away' && presence !== 'bot') return null;
  const away = presence === 'away';
  return (
    <span
      className="rounded-sm text-xs uppercase tracking-widest"
      title={away ? 'connection dropped — waiting, then a bot stands in' : 'played by a server-side bot'}
      style={{
        color: away ? 'var(--t-rose, #c97070)' : 'var(--t-text-muted)',
        background: 'var(--t-border-soft)',
        border: `1px solid ${away ? 'var(--t-rose, #c97070)' : 'var(--t-border-mid)'}`,
        fontFamily: 'Outfit, sans-serif',
        padding: '2px 5px',
        fontWeight: 600,
      }}
    >
      {presence}
    </span>
  );
}

function DealerChip() {
  return (
    <span
      className="text-xs font-semibold uppercase tracking-widest"
      style={{ color: 'var(--t-text-muted)' }}
    >
      D
    </span>
  );
}

function ActiveDot() {
  return (
    <span
      className="animate-pulse text-xs leading-none"
      style={{ color: 'var(--t-gold-mid)', fontFamily: 'Outfit, sans-serif' }}
    >
      ◆
    </span>
  );
}

function FaceDownStack({ count, horizontal = false }: { count: number; horizontal?: boolean }) {
  const capped = Math.min(count, 13);
  if (horizontal) {
    return (
      <div className="flex items-end gap-[2px]">
        {Array.from({ length: capped }).map((_, i) => (
          <div
            key={i}
            style={{
              width: 8,
              height: 36,
              background: 'linear-gradient(135deg, #131a2e, #0a0e1a)',
              border: '1px solid #2a3550',
              borderRadius: 1.5,
            }}
          />
        ))}
      </div>
    );
  }
  return (
    <div className="flex flex-1 flex-col items-center overflow-hidden">
      <div className="flex flex-col items-center" style={{ marginTop: 4 }}>
        {Array.from({ length: capped }).map((_, i) => (
          <div
            key={i}
            style={{
              width: 70,
              height: 10,
              marginTop: i === 0 ? 0 : -2.5,
              background: 'linear-gradient(135deg, #131a2e, #0a0e1a)',
              border: '1px solid #2a3550',
              borderRadius: 1.5,
            }}
          />
        ))}
      </div>
      <span
        className="mt-1.5 text-xs"
        title="Cards in hand"
        style={{ color: 'var(--t-text-muted)', fontFamily: 'Outfit, sans-serif' }}
      >
        {count}
      </span>
    </div>
  );
}

function TrickCount({ value }: { value: number }) {
  return <StatText text={`${value} trick${value === 1 ? '' : 's'}`} lit={value > 0} />;
}

/** A seat's one number, in words ("2 tricks", "5 pts"): readable at a glance, not a tracked-caps label. */
export function StatText({ text, lit }: { readonly text: string; readonly lit: boolean }) {
  return (
    <span
      className="text-lg font-semibold leading-tight"
      style={{ color: lit ? 'var(--t-gold-bright)' : 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' }}
    >
      {text}
    </span>
  );
}
