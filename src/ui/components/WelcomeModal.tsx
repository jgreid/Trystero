// Two-stage welcome modal: picker (5 game tiles) → intro (per-game concepts).
// Port of artifact/trystero.jsx:4765-5189.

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
  readonly onBegin: (id: GameId) => void;
  readonly onOpenRules?: (id: GameId) => void;
  readonly onClose?: () => void;
}

export function WelcomeModal({
  initialGameId,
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
        onBack={() => setStage('picker')}
        onBegin={() => onBegin(selected)}
        {...(onOpenRules ? { onOpenRules: () => onOpenRules(selected) } : {})}
        {...(onClose ? { onClose } : {})}
      />
    );
  }

  return (
    <PickerStage
      selected={selected}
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
  selected: _selected,
  onSelect,
  onClose,
}: {
  readonly selected: GameId;
  readonly onSelect: (id: GameId) => void;
  readonly onClose?: () => void;
}) {
  return (
    <Modal {...(onClose ? { onClose } : {})} ariaLabel="Trystero — pick a game">
      <Brand />
      <div
        className="mb-5 text-center text-sm italic"
        style={{
          color: 'var(--t-text-fade)',
          fontFamily: 'Cormorant Garamond, serif',
          letterSpacing: '0.05em',
        }}
      >
        “Look for the muted post horn.”
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {GAME_ORDER.map((id) => {
          const c = GAME_CATALOG[id];
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              className="group rounded-md border p-4 text-left transition-all hover:-translate-y-0.5"
              style={{
                background: 'var(--t-panel)',
                borderColor: 'var(--t-border-mid)',
                boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = 'var(--t-gold)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = 'var(--t-border-mid)';
              }}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span
                  className="text-xl"
                  style={{
                    color: 'var(--t-text)',
                    fontFamily: 'Cormorant Garamond, serif',
                    fontStyle: 'italic',
                  }}
                >
                  {c.def.name}
                </span>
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
                className="mt-1 text-sm italic"
                style={{
                  color: 'var(--t-gold-bright)',
                  fontFamily: 'Cormorant Garamond, serif',
                }}
              >
                {c.tagline}
              </div>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}

// ─── Stage 2: per-game intro ────────────────────────────────────────────────

function IntroStage({
  gameId,
  onBack,
  onBegin,
  onOpenRules,
  onClose,
}: {
  readonly gameId: GameId;
  readonly onBack: () => void;
  readonly onBegin: () => void;
  readonly onOpenRules?: () => void;
  readonly onClose?: () => void;
}) {
  const c = GAME_CATALOG[gameId];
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
          Begin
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
    <div className="mb-4 flex flex-col items-center">
      <PostHorn size={48} style={{ color: 'var(--t-gold)' }} />
      <div
        className="mt-2 text-5xl italic"
        style={{
          color: 'var(--t-gold-bright)',
          fontFamily: 'Cormorant Garamond, serif',
          letterSpacing: '0.02em',
        }}
      >
        Trystero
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
