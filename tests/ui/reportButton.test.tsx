// The "report a problem" control in each VITE_REPORT_TO mode (G2): a GitHub
// issue link by default, a mailto: link for an email address, and for `host`
// a button that copies the report for the tester to send to whoever invited
// them (a private repository's issue page is a 404 to friends).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { ReportButton } from '../../src/ui/components/ReportButton.js';

const diagnostics = () => 'trystero: 3.0.0 (abc1234)\nmode: remote';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('ReportButton', () => {
  it('defaults to a new GitHub issue in a new tab', () => {
    render(<ReportButton diagnostics={diagnostics} />);
    const link = screen.getByRole('link', { name: 'report a problem' }) as HTMLAnchorElement;
    fireEvent.click(link);
    expect(new URL(link.href).pathname).toBe('/jgreid/Trystero/issues/new');
    expect(link.target).toBe('_blank');
  });

  it('an email address opens a pre-filled email', () => {
    render(<ReportButton diagnostics={diagnostics} reportTo="host@example.com" title="Crash: kaboom" />);
    const link = screen.getByRole('link', { name: 'report a problem' }) as HTMLAnchorElement;
    fireEvent.click(link);
    expect(link.href.startsWith('mailto:host@example.com?')).toBe(true);
    expect(decodeURIComponent(link.href)).toContain('mode: remote');
    expect(link.target).toBe('');
  });

  it('`host` copies the report and says to send it to the host', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    render(<ReportButton diagnostics={diagnostics} reportTo="host" />);
    expect(screen.queryByRole('link')).toBeNull();
    const button = screen.getByRole('button', { name: 'report a problem' });
    await act(async () => {
      fireEvent.click(button);
    });
    expect(writeText).toHaveBeenCalledTimes(1);
    const copied = (writeText.mock.calls[0] as unknown as [string])[0];
    expect(copied).toContain('Trystero problem report');
    expect(copied).toContain('mode: remote');
    expect(button.textContent).toBe('copied: send it to your host');
  });
});
