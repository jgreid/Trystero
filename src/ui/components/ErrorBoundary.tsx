import { Component, type ErrorInfo, type ReactNode } from 'react';
import { STORAGE_KEY } from '../data/persistence.js';

interface Props {
  readonly children: ReactNode;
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
  }

  private readonly handleReset = (): void => {
    this.setState({ error: null, info: null });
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
          A render error escaped the app. The text below helps me track it down.
        </p>
        <pre
          style={{
            background: '#181c24',
            border: '1px solid #2a3140',
            borderRadius: 8,
            padding: '1rem',
            color: '#e6e1cf',
            fontFamily: 'JetBrains Mono, monospace',
            fontSize: 12,
            maxHeight: '40vh',
            overflow: 'auto',
            whiteSpace: 'pre-wrap',
          }}
        >
          {err.name}: {err.message}
          {'\n\n'}
          {stack}
        </pre>
        <div style={{ marginTop: '1rem', display: 'flex', gap: '0.5rem' }}>
          <button
            type="button"
            onClick={this.handleReset}
            style={btn}
          >
            Try again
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
  fontSize: 12,
  textTransform: 'uppercase',
  letterSpacing: '0.18em',
  cursor: 'pointer',
};
