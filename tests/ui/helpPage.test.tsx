// The help page (`?help`, src/ui/HelpPage.tsx): it renders every question, leaves by its one
// button, and the controls it names in bold are the words the app really uses (a renamed
// Settings tab or switch would otherwise leave the page sending a player to a button that is gone).

import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { HELP, HelpPage } from '../../src/ui/HelpPage.js';

const source = (path: string): string => readFileSync(`src/ui/${path}`, 'utf8');

describe('HelpPage', () => {
  it('shows every question under one heading and leaves by its button', () => {
    const onLeave = vi.fn();
    render(<HelpPage onLeave={onLeave} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Help' })).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(HELP.length);
    fireEvent.click(screen.getByRole('button', { name: /back to the cards/i }));
    expect(onLeave).toHaveBeenCalledOnce();
  });

  it('names controls by the words on them', () => {
    const { container } = render(<HelpPage onLeave={() => {}} />);
    const bold = new Set([...container.querySelectorAll('strong')].map((el) => el.textContent));
    const visual = source('components/SettingsModal/VisualTab.tsx');
    for (const word of ['Text size', 'Large', 'Largest', 'Contrast', '4 colours', 'Table look', 'Less motion', 'Sound', 'Table help', 'Beginner', 'Normal', 'Expert', 'Playing a card']) {
      expect(bold.has(word), `the page names "${word}"`).toBe(true);
      expect(visual, `the Visual tab says "${word}"`).toContain(word);
    }
    const save = source('components/SettingsModal/ProgressTab.tsx');
    for (const word of ['Save', 'Restore']) {
      expect(bold.has(word)).toBe(true);
      expect(save).toContain(`label="${word}"`);
    }
    expect(source('components/TakeBackButton.tsx')).toContain('Take back');
    expect(bold.has('Take back')).toBe(true);
    const asked = source('components/NewToGame.tsx');
    expect(asked).toContain('First time?');
    expect(asked).toContain('I know it');
    expect(bold.has('I know it')).toBe(true);
  });

  it('does not call Maxwell’s Demon by its publisher’s name', () => {
    const { container } = render(<HelpPage onLeave={() => {}} />);
    expect(container.textContent).not.toMatch(/wizard/i);
  });
});
