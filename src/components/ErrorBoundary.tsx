import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[Party Budget Planner] UI Error:', error, info.componentStack);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleResetLocalCache = () => {
    try {
      localStorage.removeItem('party_budget_planner_parties_v1');
      localStorage.removeItem('party_budget_planner_store_book_v1');
    } catch {
      // ignore storage errors
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          padding: 24,
          background: 'linear-gradient(180deg, #eaf4fc 0%, #f5fafe 60%, #eef9f6 100%)',
        }}
      >
        <div
          className="card"
          style={{ maxWidth: 460, textAlign: 'center', padding: '34px 28px' }}
        >
          <span className="eyebrow" style={{ marginBottom: 8 }}>
            OOPS — TEMPORARY HICCUP
          </span>
          <h1 style={{ fontSize: 24, marginBottom: 10 }}>
            Something went a little <span className="accent-sky">sideways</span>
          </h1>
          <p
            style={{
              color: 'var(--ink-secondary)',
              fontSize: 14.5,
              marginBottom: 22,
            }}
          >
            Your party planner hit an unexpected error. Try reloading the page —
            if the issue continues, you can safely reset local browser data
            below.
          </p>
          <div
            style={{
              display: 'flex',
              gap: 10,
              justifyContent: 'center',
              flexWrap: 'wrap',
            }}
          >
            <button
              type="button"
              className="btn btn-primary"
              onClick={this.handleReload}
            >
              Reload App
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={this.handleResetLocalCache}
            >
              Reset Local Cache
            </button>
          </div>
        </div>
      </div>
    );
  }
}
