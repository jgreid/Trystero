// The dialog fitter (src/ui/hooks/useFit.ts): while its box scrolls, a dialog is stepped through its
// own `data-fit` levels first (nothing set smaller), then set smaller a twentieth at a time to four
// fifths at most (nine tenths on a phone), and a dialog that still scrolls at the floor goes back
// to its full size. jsdom lays nothing out, so the box's heights are stood in for here: the content
// is a stated height, each level takes a stated amount off it, and the zoom scales what is left.

import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { useFit } from '../../src/ui/hooks/useFit.js';

function Dialog({ levels, on = true }: { readonly levels: number; readonly on?: boolean }) {
  const ref = useFit<HTMLDivElement>(levels, on);
  return (
    <div data-testid="box" style={{ overflowY: 'auto' }}>
      <div ref={ref} data-testid="inner" />
    </div>
  );
}

/** A box `room` tall whose content is `content` tall, less `saved` a level, times the zoom. */
function layout(room: number, content: number, saved: number): () => void {
  const scroll = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight');
  const client = Object.getOwnPropertyDescriptor(Element.prototype, 'clientHeight');
  Object.defineProperty(Element.prototype, 'clientHeight', { configurable: true, get: () => room });
  Object.defineProperty(Element.prototype, 'scrollHeight', {
    configurable: true,
    get(this: HTMLElement) {
      const level = Number(this.dataset['fit'] ?? 0);
      const zoom = Number((this.firstElementChild as HTMLElement | null)?.style.zoom || 1);
      return Math.round((content - level * saved) * zoom);
    },
  });
  return () => {
    if (scroll) Object.defineProperty(Element.prototype, 'scrollHeight', scroll);
    if (client) Object.defineProperty(Element.prototype, 'clientHeight', client);
  };
}

const state = (c: HTMLElement): { fit: string | undefined; zoom: string } => ({
  fit: (c.querySelector('[data-testid=box]') as HTMLElement).dataset['fit'],
  zoom: (c.querySelector('[data-testid=inner]') as HTMLElement).style.zoom,
});

describe('useFit', () => {
  let restore: (() => void) | null = null;
  afterEach(() => {
    cleanup();
    restore?.();
    restore = null;
    window.innerWidth = 1024;
  });

  it('leaves a dialog that fits alone', () => {
    restore = layout(700, 650, 40);
    expect(state(render(<Dialog levels={2} />).container)).toEqual({ fit: '0', zoom: '' });
  });

  it('lets nothing ease into place while it measures (Less motion gives every element a transition)', () => {
    restore = layout(700, 770, 40);
    const { container } = render(<Dialog levels={2} />);
    expect((container.querySelector('[data-testid=inner]') as HTMLElement).style.transition).toMatch(/^none/);
    expect((container.querySelector('[data-testid=box]') as HTMLElement).dataset['fitting']).toBeUndefined();
  });

  it('takes the levels before it sets anything smaller', () => {
    restore = layout(700, 770, 40);
    expect(state(render(<Dialog levels={2} />).container)).toEqual({ fit: '2', zoom: '' });
  });

  it('then sets the contents smaller, a step at a time', () => {
    restore = layout(700, 850, 40);
    // 770 after both levels: 0.95 leaves 732, 0.9 leaves 693.
    expect(state(render(<Dialog levels={2} />).container)).toEqual({ fit: '2', zoom: '0.9' });
  });

  it('gives a page that cannot fit its full size back, and keeps the levels', () => {
    restore = layout(700, 1200, 40);
    expect(state(render(<Dialog levels={2} />).container)).toEqual({ fit: '2', zoom: '' });
  });

  it('stops at nine tenths on a phone', () => {
    window.innerWidth = 390;
    restore = layout(700, 800, 0);
    // 0.9 leaves 720: not enough, and a phone goes no smaller.
    expect(state(render(<Dialog levels={0} />).container)).toEqual({ fit: '0', zoom: '' });
    cleanup();
    restore();
    restore = layout(700, 770, 0);
    expect(state(render(<Dialog levels={0} />).container)).toEqual({ fit: '0', zoom: '0.9' });
  });

  it('does nothing when switched off', () => {
    restore = layout(700, 850, 40);
    expect(state(render(<Dialog levels={2} on={false} />).container)).toEqual({ fit: undefined, zoom: '' });
  });
});
