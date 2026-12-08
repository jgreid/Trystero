// Home-screen masthead: post horn, title, and the version line. Compact (3.1 redesign
// step 5) so a phone shows Continue and the games without scrolling; the
// Pynchon nod lives in the footer.

import { PostHorn } from '../PostHorn.js';

export function Brand() {
  return (
    <div className="mb-4 flex items-center gap-3 pr-10">
      <span className="shrink-0" style={{ color: 'var(--t-gold)' }}>
        <PostHorn size={40} />
      </span>
      <div className="min-w-0">
        <div
          style={{
            fontFamily: 'Cormorant Garamond, serif',
            fontStyle: 'italic',
            fontSize: '2.25rem',
            fontWeight: 600,
            color: 'var(--t-gold-bright)',
            lineHeight: 1.0,
          }}
        >
          Trystero
        </div>
        <div className="mt-1 text-[13px]" style={{ fontFamily: 'Outfit, sans-serif', color: 'var(--t-text-muted)' }}>
          A trick-taking cardroom · v{__APP_VERSION__}
        </div>
      </div>
    </div>
  );
}
