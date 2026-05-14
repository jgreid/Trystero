// Two-stage welcome modal: picker (game tiles) → intro (per-game concepts).
// Port of artifact/trystero.jsx:4765-5189 — restored to V3 brand-block density
// plus a "match in progress" warning on the intro stage so switching games
// doesn't silently discard a hand.

import { useState } from 'react';
import type { ReactNode } from 'react';
import {
  GAME_CATALOG,
  GAME_ORDER,
  type GameId,
  type IntroHelpers,
} from '../data/gameCatalog.js';
import { PostHorn } from './PostHorn.js';

interface WelcomeModalProps {
  readonly initialGameId?: GameId;
  /**
   * The game currently loaded in the match. Used to label "Restart" vs "Begin"
   * and to surface a discard-progress warning on the intro stage. Distinct from
   * `initialGameId` (which controls which game's intro opens first).
   */
  readonly currentGameId?: GameId;
  /**
   * Whether the current match has any progress worth warning about (handNumber
   * > 1 or any cumulative score). When true, the intro stage shows a
   * "discard current match" caution.
   */
  readonly matchInProgress?: boolean;
  readonly onBegin: (id: GameId) => void;
  readonly onOpenRules?: (id: GameId) => void;
  readonly onClose?: () => void;
}

export function WelcomeModal({
  initialGameId,
  currentGameId,
  matchInProgress = false,
  onBegin,
  onOpenRules,
  onClose,
}: WelcomeModalProps) {
  const [stage, setStage] = useState<'picker' | 'intro'>(initialGameId ? 'intro' : 'picker');
  const [selected, setSelected] = useState<GameId>(initialGameId ?? 'sloppySeconds');

  if (stage === 'intro') {
    return (
      <IntroStage
        gameId={selected}
        isSameAsCurrent={selected === currentGameId}
        matchInProgress={matchInProgress}
        onBack={() => setStage('picker')}
        onBegin={() => onBegin(selected)}
        {...(onOpenRules ? { onOpenRules: () => onOpenRules(selected) } : {})}
        {...(onClose ? { onClose } : {})}
      />
    );
  }

  return (
    <PickerStage
      onSelect={(id) => {
        setSelected(id);
        setStage('intro');
      }}
      {...(onClose ? { onClose } : {})}
    />
  );
}

// ─── Stage 1: picker ────────────────────────────────────────────────────────

function PickerStage({
  onSelect,
  onClose,
}: {
  readonly onSelect: (id: GameId) => void;
  readonly onClose?: () => void;
}) {
  return (
    <Modal {...(onClose ? { onClose } : {})} ariaLabel="Trystero — pick a game" maxWidth={620}>
      <Brand />
      <div
        className="mb-3 text-center uppercase"
        style={{
          fontFamily: 'Outfit, sans-serif',
          fontSize: '0.7rem',
          letterSpacing: '0.32em',
          color: 'var(--t-gold)',
          fontWeight: 600,
        }}
      >
        pick a game
      </div>

      <div className="mb-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {GAME_ORDER.map((id, i) => {
          const c = GAME_CATALOG[id];
          const isLast = i === GAME_ORDER.length - 1 && GAME_ORDER.length % 2 === 1;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              className={`rounded px-4 py-3 text-left transition-all ${isLast ? 'sm:col-span-2' : ''}`}
              style={{
                background: 'var(--t-panel)',
                border: '1px solid var(--t-border-mid)',
                cursor: 'pointer',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = 'var(--t-gold)';
                e.currentTarget.style.background = 'var(--t-border-soft)';
                e.currentTarget.style.boxShadow = '0 0 18px rgba(201, 169, 97, 0.18)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = 'var(--t-border-mid)';
                e.currentTarget.style.background = 'var(--t-panel)';
                e.currentTarget.style.boxShadow = 'none';
              }}
            >
              <div className="flex items-baseline justify-between">
                <div
                  style={{
                    fontFamily: 'Cormorant Garamond, serif',
                    fontStyle: 'italic',
                    fontSize: '1.4rem',
                    fontWeight: 600,
                    color: 'var(--t-text)',
                    lineHeight: 1.1,
                  }}
                >
                  {c.def.name}
                </div>
                <div
                  style={{
                    fontFamily: 'JetBrains Mono, monospace',
                    fontSize: '0.65rem',
                    color: 'var(--t-text-fade)',
                    letterSpacing: '0.08em',
                  }}
                >
                  {c.era}
                </div>
              </div>
              <div
                className="mt-1.5"
                style={{
                  fontFamily: 'Outfit, sans-serif',
                  fontSize: '0.78rem',
                  color: 'var(--t-text-3)',
                  letterSpacing: '0.01em',
                }}
              >
                {c.tagline}
              </div>
            </button>
          );
        })}
      </div>

      <div
        className="mb-4 border-b pb-4 text-center"
        style={{ borderColor: 'var(--t-border-soft)' }}
      >
        <div
          className="mb-1.5 text-[10px] uppercase"
          style={{
            letterSpacing: '0.25em',
            color: 'var(--t-text-fade)',
            fontFamily: 'Outfit, sans-serif',
          }}
        >
          coming next
        </div>
        <div
          className="text-sm italic"
          style={{
            fontFamily: 'Cormorant Garamond, serif',
            color: 'var(--t-text-3)',
            letterSpacing: '0.04em',
          }}
        >
          Euchre · 500 · Pinochle · Knockout Whist
        </div>
      </div>

      <div
        className="pt-2 text-center italic"
        style={{
          fontFamily: 'Cormorant Garamond, serif',
          fontSize: '0.85rem',
          color: 'var(--t-text-fade)',
          lineHeight: 1.5,
        }}
      >
        <span style={{ color: 'var(--t-text-dim)' }}>Trystero</span> takes its name from the
        secret postal network in Thomas Pynchon's{' '}
        <span style={{ color: 'var(--t-text-dim)' }}>The Crying of Lot 49</span>.
        <br />
        Look for the muted post horn.
      </div>
    </Modal>
  );
}

// ─── Stage 2: per-game intro ────────────────────────────────────────────────

function IntroStage({
  gameId,
  isSameAsCurrent,
  matchInProgress,
  onBack,
  onBegin,
  onOpenRules,
  onClose,
}: {
  readonly gameId: GameId;
  readonly isSameAsCurrent: boolean;
  readonly matchInProgress: boolean;
  readonly onBack: () => void;
  readonly onBegin: () => void;
  readonly onOpenRules?: () => void;
  readonly onClose?: () => void;
}) {
  const c = GAME_CATALOG[gameId];
  const warnDiscard = matchInProgress;
  // Begin / Restart / Switch — three flavors of the primary CTA.
  let primaryLabel: string;
  if (!matchInProgress) primaryLabel = 'Begin';
  else if (isSameAsCurrent) primaryLabel = `Restart ${c.def.name}`;
  else primaryLabel = `Switch to ${c.def.name}`;

  return (
    <Modal
      {...(onClose ? { onClose } : {})}
      ariaLabel={`${c.def.name} — intro`}
      maxWidth={580}
    >
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="rounded px-2 py-1 text-[11px] uppercase tracking-widest transition-colors"
          style={{
            color: 'var(--t-text-fade)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.18em',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = 'var(--t-gold-bright)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = 'var(--t-text-fade)';
          }}
        >
          ← back
        </button>
        <span
          className="text-[11px] uppercase tracking-widest"
          style={{
            color: 'var(--t-text-fade)',
            fontFamily: 'JetBrains Mono, monospace',
          }}
        >
          {c.era}
        </span>
      </div>
      <div
        className="mb-1 text-center text-4xl"
        style={{
          color: 'var(--t-text)',
          fontFamily: 'Cormorant Garamond, serif',
          fontStyle: 'italic',
        }}
      >
        {c.def.name}
      </div>
      <div
        className="mb-6 text-center text-base italic"
        style={{
          color: 'var(--t-gold-bright)',
          fontFamily: 'Cormorant Garamond, serif',
          letterSpacing: '0.05em',
        }}
      >
        {c.tagline}
      </div>
      <p
        className="mb-6 text-base leading-relaxed"
        style={{ color: 'var(--t-text-2)', fontFamily: 'Cormorant Garamond, serif' }}
      >
        {c.renderIntro(introHelpers)}
      </p>
      <div className="mb-6 space-y-3">
        {c.concepts.map((concept) => (
          <div
            key={concept.num}
            className="flex items-baseline gap-3 rounded-md border px-3 py-2.5"
            style={{
              background: 'var(--t-panel-soft)',
              borderColor: 'var(--t-border-soft)',
            }}
          >
            <span
              className="font-mono text-xs uppercase tracking-widest"
              style={{ color: 'var(--t-gold-bright)' }}
            >
              {concept.num}
            </span>
            <span
              className="text-sm leading-snug"
              style={{ color: 'var(--t-text-2)', fontFamily: 'Outfit, sans-serif' }}
            >
              {concept.text}
            </span>
          </div>
        ))}
      </div>

      {warnDiscard && (
        <div
          className="mb-4 rounded-md border px-3 py-2 text-xs"
          role="alert"
          style={{
            background: 'rgba(232, 112, 112, 0.08)',
            borderColor: 'rgba(232, 112, 112, 0.45)',
            color: 'var(--t-text-2)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.02em',
          }}
        >
          <span style={{ color: 'var(--t-red)', fontWeight: 600, marginRight: 6 }}>
            Heads up:
          </span>
          your current match will be discarded.
        </div>
      )}

      <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:justify-between">
        {onOpenRules && (
          <button
            type="button"
            onClick={onOpenRules}
            className="rounded-md border px-4 py-2 text-xs font-semibold uppercase tracking-widest transition-colors"
            style={{
              background: 'transparent',
              color: 'var(--t-text-muted)',
              borderColor: 'var(--t-border-mid)',
              fontFamily: 'Outfit, sans-serif',
              letterSpacing: '0.18em',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = 'var(--t-gold-bright)';
              e.currentTarget.style.borderColor = 'var(--t-gold)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = 'var(--t-text-muted)';
              e.currentTarget.style.borderColor = 'var(--t-border-mid)';
            }}
          >
            Full Rules
          </button>
        )}
        <button
          type="button"
          onClick={onBegin}
          className="rounded-md border px-6 py-2 text-sm font-semibold uppercase tracking-widest transition-colors"
          style={{
            background: 'transparent',
            color: 'var(--t-gold-bright)',
            borderColor: 'var(--t-gold)',
            fontFamily: 'Outfit, sans-serif',
            letterSpacing: '0.2em',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'var(--t-gold)';
            e.currentTarget.style.color = '#0a0e1a';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'transparent';
            e.currentTarget.style.color = 'var(--t-gold-bright)';
          }}
        >
          {primaryLabel}
        </button>
      </div>
    </Modal>
  );
}

// ─── Shared bits ────────────────────────────────────────────────────────────

function Modal({
  children,
  onClose,
  ariaLabel,
  maxWidth = 540,
}: {
  readonly children: ReactNode;
  readonly onClose?: () => void;
  readonly ariaLabel: string;
  readonly maxWidth?: number;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4"
      style={{ background: 'var(--t-modal-backdrop)' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel}
        className="relative my-auto w-full rounded-lg p-7"
        style={{
          maxWidth,
          background: 'var(--t-modal-bg)',
          border: '1px solid var(--t-gold)',
          boxShadow: '0 0 80px var(--t-border-strong), 0 0 30px var(--t-border-mid)',
        }}
      >
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-3 top-3 rounded p-1 transition-colors"
            style={{ color: 'var(--t-text-fade)' }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = 'var(--t-gold)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = 'var(--t-text-fade)';
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <line x1="6" y1="6" x2="18" y2="18" />
              <line x1="6" y1="18" x2="18" y2="6" />
            </svg>
          </button>
        )}
        {children}
      </div>
    </div>
  );
}

function Brand() {
  return (
    <div className="mb-3 text-center">
      <div className="mb-3 flex justify-center" style={{ color: 'var(--t-gold)' }}>
        <PostHorn size={72} />
      </div>
      <div
        style={{
          fontFamily: 'Cormorant Garamond, serif',
          fontStyle: 'italic',
          fontSize: '3rem',
          fontWeight: 600,
          color: 'var(--t-gold-bright)',
          lineHeight: 1.0,
          letterSpacing: '0.01em',
        }}
      >
        Trystero
      </div>
      <div
        className="mb-2 mt-2 uppercase"
        style={{
          fontFamily: 'Outfit, sans-serif',
          fontSize: '0.7rem',
          letterSpacing: '0.32em',
          color: 'var(--t-text-fade)',
        }}
      >
        v4.0 · a trick-taking cardroom
      </div>
      <div
        className="mb-5 italic"
        style={{
          fontFamily: 'Cormorant Garamond, serif',
          fontSize: '1rem',
          color: 'var(--t-text-3)',
          letterSpacing: '0.02em',
        }}
      >
        we await silent tristero's empire
      </div>
    </div>
  );
}

const introHelpers: IntroHelpers = {
  name: (text) => (
    <span
      style={{
        fontFamily: 'Cormorant Garamond, serif',
        fontStyle: 'italic',
        fontSize: '1.25rem',
        color: 'var(--t-gold-bright)',
      }}
    >
      {text}
    </span>
  ),
  emphasis: (text, color = 'var(--t-gold-bright)') => (
    <span style={{ color, fontWeight: 600 }}>{text}</span>
  ),
  italic: (text) => (
    <span
      style={{
        fontFamily: 'Cormorant Garamond, serif',
        fontStyle: 'italic',
        color: 'var(--t-text)',
      }}
    >
      {text}
    </span>
  ),
};
