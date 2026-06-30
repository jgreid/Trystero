// Per-seat bot panel. Horizontal variant for North; vertical for East/West.
// Sprint 1 ships a simplified port — no speech bubbles yet (Sprint 4), no bid
// badge yet (Sprint 2). Structural parity with artifact/trystero.jsx:3476-3730.

import type { SeatPosition } from '../data/seatPosition.js';
import type { CSSProperties } from 'react';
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
  readonly strategyShort?: string;
  readonly position: SeatPosition;
  readonly speech?: Speech | null;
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
}: BotPanelProps) {
  return (
    <div
      className="flex flex-col rounded-xl backdrop-blur-sm transition-all duration-300"
      style={{ ...frame(isActive), padding: '0.8rem 0.7rem', height: 380 }}
    >
      <div className="mb-2 flex items-center justify-between">
        {seatLabel && <SeatChip label={seatLabel} />}
        <div
          className="text-2xl font-light leading-none"
          style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif' }}
        >
          {formatScore(score)}
        </div>
      </div>
      <div
        className="mb-1.5 break-words text-lg leading-tight"
        style={{
          color: isActive ? 'var(--t-text)' : 'var(--t-text-3)',
          fontFamily: 'Cormorant Garamond, serif',
          fontStyle: 'italic',
          lineHeight: 1.1,
        }}
      >
        {name}
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        {strategyShort && <StrategyChip short={strategyShort} />}
        {isDealer && <DealerChip />}
        {isActive && <ActiveDot />}
      </div>
      {speech !== undefined && <SpeechBubble speech={speech} />}
      <FaceDownStack count={handCount} />
      <TrickCount value={tricksWon} />
      {isActive && handCount > 0 && (
        <span
          className="mt-auto animate-pulse text-[10px] uppercase tracking-widest"
          style={{ color: 'var(--t-gold-mid)' }}
        >
          playing…
        </span>
      )}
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
}: BotPanelProps) {
  return (
    <div
      className="flex h-full flex-col rounded-xl backdrop-blur-sm transition-all duration-300"
      style={{ ...frame(isActive), padding: '0.7rem 1rem' }}
    >
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex min-w-0 items-baseline gap-1.5">
          {seatLabel && <SeatChip label={seatLabel} />}
          <span
            className="truncate text-xl"
            style={{
              color: isActive ? 'var(--t-text)' : 'var(--t-text-3)',
              fontFamily: 'Cormorant Garamond, serif',
              fontStyle: 'italic',
            }}
          >
            {name}
          </span>
          {isDealer && <DealerChip />}
          {isActive && <ActiveDot />}
        </div>
        <div className="flex items-baseline gap-3">
          {strategyShort && <StrategyChip short={strategyShort} />}
          <div
            className="text-2xl font-light leading-none"
            style={{ color: 'var(--t-gold-bright)', fontFamily: 'Outfit, sans-serif' }}
          >
            {formatScore(score)}
          </div>
        </div>
      </div>
      {speech !== undefined && (
        <div className="mt-1">
          <SpeechBubble speech={speech} />
        </div>
      )}
      <div className="mt-2 flex flex-1 items-center gap-3">
        <FaceDownStack count={handCount} horizontal />
        <TrickCount value={tricksWon} />
        {isActive && handCount > 0 && (
          <span
            className="ml-auto animate-pulse text-[10px] uppercase tracking-widest"
            style={{ color: 'var(--t-gold-mid)' }}
          >
            playing…
          </span>
        )}
      </div>
    </div>
  );
}

function SeatChip({ label }: { label: string }) {
  return (
    <span
      className="shrink-0 rounded text-[11px] font-semibold uppercase leading-none"
      style={{
        color: 'var(--t-gold-bright)',
        background: 'var(--t-border-soft)',
        border: '1px solid rgba(201,169,97,0.45)',
        fontFamily: 'Outfit, sans-serif',
        letterSpacing: '0.18em',
        padding: '2px 5px',
      }}
    >
      {label}
    </span>
  );
}

function StrategyChip({ short }: { short: string }) {
  return (
    <span
      className="rounded text-[10px] uppercase tracking-widest"
      style={{
        color: 'var(--t-gold-mid)',
        background: 'var(--t-border-soft)',
        border: '1px solid var(--t-border-mid)',
        fontFamily: 'Outfit, sans-serif',
        padding: '2px 5px',
        fontWeight: 600,
      }}
    >
      {short}
    </span>
  );
}

function DealerChip() {
  return (
    <span
      className="text-[11px] font-semibold uppercase tracking-widest"
      style={{ color: 'var(--t-text-dim)' }}
    >
      D
    </span>
  );
}

function ActiveDot() {
  return (
    <span
      className="animate-pulse text-[11px] leading-none"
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
        className="mt-1.5 text-[13px]"
        style={{ color: 'var(--t-text-dim)', fontFamily: 'JetBrains Mono, monospace' }}
      >
        {count}
      </span>
    </div>
  );
}

function TrickCount({ value }: { value: number }) {
  return (
    <span
      className="text-[11px] uppercase tracking-widest"
      style={{
        color: value > 0 ? 'var(--t-gold-bright)' : 'var(--t-text-fade)',
        fontFamily: 'Outfit, sans-serif',
      }}
    >
      {value} trick{value === 1 ? '' : 's'}
    </span>
  );
}
