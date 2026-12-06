// Welcome-modal hero block: post horn + title + version tag + Pynchon nod.

import { PostHorn } from '../PostHorn.js';

export function Brand() {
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
          fontSize: '0.8125rem',
          letterSpacing: '0.08em',
          color: 'var(--t-text-fade)',
        }}
      >
        v{__APP_VERSION__} · a trick-taking cardroom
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
