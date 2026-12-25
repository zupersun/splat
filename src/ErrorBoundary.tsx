import { Component, type ReactNode } from 'react';
import { phoneLog } from './phoneLog';

/** Without this, one unexpected error, or a part of the page failing to download, leaves a blank screen. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    phoneLog('page broke:', String(error));
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="page">
        <h1>Something went wrong</h1>
        <p role="alert">Check your connection, then reload. If you had finished scanning, the pictures are still on this phone.</p>
        <button className="button primary" onClick={() => location.reload()}>
          Reload
        </button>
      </main>
    );
  }
}
