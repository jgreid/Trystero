// Game-tile picker — the first stage of the welcome modal.

import { GAME_CATALOG, GAME_ORDER, type GameId } from '../../data/gameCatalog.js';
import { Brand } from './Brand.js';
import { Modal } from './Modal.js';

export function PickerStage({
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
              className={`rounded-sm px-4 py-3 text-left transition-all ${isLast ? 'sm:col-span-2' : ''}`}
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
