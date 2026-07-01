// React Testing Library harness — a first batch of component tests.
//
// The UI was previously covered only by Playwright e2e + manual testing; these
// render presentational components in jsdom and assert their DOM/ARIA output so
// unit-level regressions surface in `npm test`. The vitest config gives just
// `tests/ui/**` a jsdom environment (see vitest.config.ts).
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import './setup.js';
import { LiveAnnouncer } from '../../src/ui/components/LiveAnnouncer.js';
import { SpeechBubble } from '../../src/ui/components/SpeechBubble.js';
import { ShortcutsHint } from '../../src/ui/components/ShortcutsHint.js';
import { PostHorn } from '../../src/ui/components/PostHorn.js';

describe('LiveAnnouncer', () => {
  it('exposes a polite, atomic status region carrying the message', () => {
    render(<LiveAnnouncer message="North wins the trick" />);
    const region = screen.getByRole('status');
    expect(region.getAttribute('aria-live')).toBe('polite');
    expect(region.getAttribute('aria-atomic')).toBe('true');
    expect(region.textContent).toBe('North wins the trick');
  });

  it('appends a zero-width space on odd nonces so a repeated message re-announces', () => {
    const msg = 'North wins the trick';
    const { rerender } = render(<LiveAnnouncer message={msg} nonce={0} />);
    // Even nonce: text is verbatim.
    expect(screen.getByRole('status').textContent).toBe(msg);
    // Odd nonce: a trailing ZWSP forces the text node to change so an identical
    // message is re-read by the screen reader (the round-1 a11y fix).
    rerender(<LiveAnnouncer message={msg} nonce={1} />);
    expect(screen.getByRole('status').textContent).toBe(`${msg}\u200B`);
  });

  it('stays empty (no stray ZWSP) when there is no message', () => {
    render(<LiveAnnouncer message="" nonce={1} />);
    expect(screen.getByRole('status').textContent).toBe('');
  });
});

describe('SpeechBubble', () => {
  it('renders the quoted line while the speech is fresh', () => {
    const { container } = render(<SpeechBubble speech={{ text: 'your lead', at: Date.now() }} />);
    expect(container.textContent).toContain('"your lead"');
  });

  it('renders no quoted line when there is no speech', () => {
    const { container } = render(<SpeechBubble speech={null} />);
    expect(container.textContent).not.toContain('"');
  });
});

describe('ShortcutsHint', () => {
  it('lists the picker / settings / close key hints in order', () => {
    const { container } = render(<ShortcutsHint />);
    const keys = [...container.querySelectorAll('kbd')].map((k) => k.textContent);
    expect(keys).toEqual(['?', ',', 'esc']);
  });
});

describe('PostHorn', () => {
  it('honours the size prop and toggles the mute bar with `muted`', () => {
    const { container, rerender } = render(<PostHorn size={40} />);
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('width')).toBe('40');
    expect(svg?.getAttribute('height')).toBe('40');
    // Muted by default → the diagonal mute bar (a <rect>) is present.
    expect(container.querySelector('rect')).not.toBeNull();
    rerender(<PostHorn size={40} muted={false} />);
    expect(container.querySelector('rect')).toBeNull();
  });
});
