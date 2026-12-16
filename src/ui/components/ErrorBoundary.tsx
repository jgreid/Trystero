// Catches an error that escapes rendering and offers a way on: report the
// problem, copy the diagnostics, reload, or reset the saved match.

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { STORAGE_KEY } from '../data/persistence.js';
import { BUILD, formatDiagnostics } from '../data/diagnostics.js';
import { CopyButton } from './CopyButton.js';
import { ReportButton } from './ReportButton.js';

interface Props {
  readonly children: ReactNode;
  /**
   * A surface boundary (E7): render this compact panel instead of the
   * full-page crash screen, so a broken Settings modal or remote session
   * does not take the whole app down with it.
   */
  readonly surface?: {
    readonly title: string;
    /** The way out (close the modal, go back to local play). */
    readonly actionLabel: string;
    readonly onAction: () => void;
  };
}

interface State {
  readonly error: Error | null;
  readonly info: ErrorInfo | null;
}

export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null, info: null };

  static getDerivedStateFromError(error: Error): State {
    return { error, info: null };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    this.setState({ error, info });
    if (typeof console !== 'undefined') {
      console.error('[Trystero] render error:', error, info);
    }
    // Sent anonymously unless the player turned it off (data/errorReports.ts); the buttons below are for saying more.
    void import('../data/errorReports.js').then((m) => m.reportError('render', error)).catch(() => undefined);
  }

  private readonly handleReset = (): void => {
    this.setState({ error: null, info: null });
  };

  /** A fresh page with the saved match intact: after a redeploy, the chunk "Try again" re-imports is gone for good (R14). */
  private readonly handleReload = (): void => {
    window.location.reload();
  };

  private readonly handleClearStorage = (): void => {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    window.location.reload();
  };

  override render(): ReactNode {
    if (this.state.error === null) return this.props.children;
    const err = this.state.error;
    const stack = this.state.info?.componentStack ?? err.stack ?? '(no stack)';
    const diagnostics = (): string =>
      formatDiagnostics({
        mode: this.props.surface ? `crash in ${this.props.surface.title}` : 'crash',
        error: `${err.name}: ${err.message}`,
        path: typeof window !== 'undefined' ? window.location.pathname + window.location.search : null,
        stack: stack.split('\n').slice(0, 12).join('\n'),
      });
    const surface = this.props.surface;
    if (surface) {
      return (
        <div
          role="alert"
          className="m-4 rounded-md border p-4 text-sm"
          style={{ background: 'var(--t-modal-bg, #0e1426)', borderColor: 'var(--t-rose, #c97070)', color: 'var(--t-text, #fff8e0)' }}
        >
          <p className="mb-1 font-semibold">{surface.title} hit an error.</p>
          <p className="mb-3" style={{ color: 'var(--t-text-muted, #b8ac90)' }}>
            {err.message} — the rest of Trystero still works. Report it, or copy the diagnostics into a bug report.
          </p>
          <div className="flex flex-wrap gap-2">
            <ReportButton diagnostics={diagnostics} label="Report a problem" title={`Crash in ${surface.title}: ${err.message}`} style={btn} />
            <CopyButton text={diagnostics} label="Copy diagnostics" style={btn} />
            <button
              type="button"
              style={btn}
              onClick={() => {
                this.handleReset();
                surface.onAction();
              }}
            >
              {surface.actionLabel}
            </button>
          </div>
        </div>
      );
    }
    return (
      <div
        role="alert"
        style={{
          minHeight: '100vh',
          padding: '2rem',
          background: '#0e1116',
          color: '#e6e1cf',
          fontFamily: 'Outfit, sans-serif',
        }}
      >
        <h1
          style={{
            fontFamily: 'Cormorant Garamond, serif',
            fontStyle: 'italic',
            color: '#d6b265',
            fontSize: '2rem',
            marginBottom: '0.5rem',
          }}
        >
          Trystero · something broke
        </h1>
        <p style={{ color: '#bcb39a', marginBottom: '1rem' }}>
          A render error escaped the app. &ldquo;Report a problem&rdquo; opens a bug report with
          everything needed to track it down already filled in; &ldquo;Copy diagnostics&rdquo;
          puts the same text on your clipboard.
          <br />
          <span style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 14 }}>
            Trystero {BUILD.version} ({BUILD.sha})
          </span>
        </p>
        <pre
          style={{
            background: '#181c24',
            border: '1px solid #2a3140',
            borderRadius: 8,
            padding: '1rem',
            color: '#e6e1cf',
            fontFamily: 'JetBrains Mono, monospace',
            fontSize: 14,
            maxHeight: '40vh',
            overflow: 'auto',
            whiteSpace: 'pre-wrap',
          }}
        >
          {err.name}: {err.message}
          {'\n\n'}
          {stack}
        </pre>
        <div style={{ marginTop: '1rem', display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          <ReportButton diagnostics={diagnostics} label="Report a problem" title={`Crash: ${err.message}`} style={btn} />
          <CopyButton text={diagnostics} label="Copy diagnostics" style={btn} />
          <button
            type="button"
            onClick={this.handleReset}
            style={btn}
          >
            Try again
          </button>
          <button
            type="button"
            onClick={this.handleReload}
            style={btn}
          >
            Reload
          </button>
          <button
            type="button"
            onClick={this.handleClearStorage}
            style={btn}
          >
            Clear saved match + reload
          </button>
        </div>
      </div>
    );
  }
}

const btn: React.CSSProperties = {
  background: 'transparent',
  color: '#bcb39a',
  border: '1px solid #2a3140',
  borderRadius: 4,
  padding: '0.5rem 1rem',
  fontFamily: 'Outfit, sans-serif',
  fontSize: 14,
  textTransform: 'uppercase',
  letterSpacing: '0.08em',
  cursor: 'pointer',
};
