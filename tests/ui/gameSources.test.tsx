// History and sources on the Rules tab (data/gameSources.ts, GameSourcesPanel):
// every registered game has an entry with a history, a standard and at least
// one https source; no URL is listed twice for a game; and the Rules tab
// renders the section with links that open in a new tab.
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ALL_GAMES } from '../../src/games/index.js';
import { GAME_SOURCES } from '../../src/ui/data/gameSources.js';
import { RulesTab } from '../../src/ui/components/SettingsModal/RulesTab.js';

describe('game sources', () => {
  it('has an entry for every registered game', () => {
    expect(Object.keys(GAME_SOURCES).sort()).toEqual(ALL_GAMES.map((d) => d.id).sort());
  });

  it('gives every game a history, a standard and https sources, each listed once', () => {
    for (const [id, e] of Object.entries(GAME_SOURCES)) {
      expect(e.history.length, id).toBeGreaterThan(40);
      expect(e.standard.length, id).toBeGreaterThan(20);
      expect(e.sources.length, id).toBeGreaterThan(0);
      const urls = e.sources.map((s) => s.url);
      expect(new Set(urls).size, id).toBe(urls.length);
      for (const s of e.sources) {
        expect(s.url, id).toMatch(/^https:\/\/[a-z0-9.-]+\//);
        expect(s.title.length, id).toBeGreaterThan(3);
        expect(s.note.length, id).toBeGreaterThan(3);
      }
    }
  });

  it('shows history and sources as two pages of the Rules tab, with links that open in a new tab', async () => {
    render(<RulesTab gameId="euchre" />);
    // The rules tab is five pages, each short enough for one screen: in brief, full rules, history, variants, sources.
    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    const history = await screen.findByRole('region', { name: 'History' });
    expect(within(history).getByText(/Jucker/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Variants' }));
    expect(within(await screen.findByRole('region', { name: 'Variants' })).getByText('Where this table differs')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sources' }));
    const section = await screen.findByRole('region', { name: 'Sources' });
    const link = within(section).getByRole('link', { name: 'Euchre (pagat.com)' });
    expect(link.getAttribute('href')).toBe('https://www.pagat.com/euchre/euchre.html');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('shows the full rules page from the rules text module, loaded when the page is opened', async () => {
    render(<RulesTab gameId="euchre" />);
    fireEvent.click(screen.getByRole('button', { name: 'Full rules' }));
    expect(await screen.findByText(/bower/i)).toBeTruthy();
  });

  it('leaves out the differences heading for a game with none', async () => {
    render(<RulesTab gameId="diminishingWhist" />);
    fireEvent.click(screen.getByRole('button', { name: 'Variants' }));
    const section = await screen.findByRole('region', { name: 'Variants' });
    expect(within(section).queryByText('Where this table differs')).toBeNull();
  });
});
