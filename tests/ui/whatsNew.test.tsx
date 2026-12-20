// "What's new" (src/ui/data/whatsNew.ts and the home screen's note): a first visit sees nothing,
// a returning player sees the latest note once, and dismissing it or picking a game puts it away.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { WHATS_NEW, markNewsSeen, unseenNews } from '../../src/ui/data/whatsNew.js';
import { PickerStage } from '../../src/ui/components/WelcomeModal/PickerStage.js';

const store = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('unseenNews', () => {
  it('shows a first visit nothing, then or later', () => {
    const s = store();
    expect(unseenNews(s)).toBeNull();
    s.setItem('trystero:v1', '{}');
    expect(unseenNews(s)).toBeNull();
  });

  it('shows a returning player the latest note until it is marked seen', () => {
    const s = store({ 'trystero:v1': '{}' });
    expect(unseenNews(s)).toBe(WHATS_NEW[0]);
    expect(unseenNews(s)).toBe(WHATS_NEW[0]);
    markNewsSeen(s);
    expect(unseenNews(s)).toBeNull();
  });

  it('shows a newer note to a player who saw the one before', () => {
    const s = store({ 'trystero:v1': '{}' });
    markNewsSeen(s);
    const next = [{ id: 'next', items: ['Something to try'] }, ...WHATS_NEW];
    expect(unseenNews(s, next)?.id).toBe('next');
  });

  it('is nothing without storage', () => {
    expect(unseenNews(null)).toBeNull();
  });

  it('keeps every note short, and in the app’s own names', () => {
    for (const n of WHATS_NEW) {
      expect(n.items.length).toBeLessThanOrEqual(4);
      for (const item of n.items) {
        expect(item.length, 'one line of a phone').toBeLessThanOrEqual(36);
        expect(item).not.toMatch(/wizard/i);
      }
    }
  });
});

describe('the home screen', () => {
  it('has no note on a first visit', () => {
    render(<PickerStage onSelect={() => {}} />);
    expect(screen.queryByRole('note', { name: "What's new" })).toBeNull();
  });

  it('shows a returning player the note, and OK puts it away for good', () => {
    window.localStorage.setItem('trystero:v1', '{}');
    const first = render(<PickerStage onSelect={() => {}} />);
    expect(screen.getByRole('note', { name: "What's new" }).textContent).toContain(WHATS_NEW[0]!.items[0]);
    fireEvent.click(screen.getByRole('button', { name: "Dismiss what's new" }));
    expect(screen.queryByRole('note', { name: "What's new" })).toBeNull();
    first.unmount();
    render(<PickerStage onSelect={() => {}} />);
    expect(screen.queryByRole('note', { name: "What's new" })).toBeNull();
  });

  it('puts the note away when a game is picked', () => {
    window.localStorage.setItem('trystero:v1', '{}');
    const onSelect = vi.fn();
    const first = render(<PickerStage onSelect={onSelect} />);
    fireEvent.click(screen.getByRole('button', { name: /^Hearts/ }));
    expect(onSelect).toHaveBeenCalledWith('hearts');
    first.unmount();
    render(<PickerStage onSelect={() => {}} />);
    expect(screen.queryByRole('note', { name: "What's new" })).toBeNull();
  });
});
