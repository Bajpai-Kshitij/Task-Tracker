// Instead of a blank screen, show what went wrong and a way back.
import { Component } from 'react';

export class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidUpdate(prev) { if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null }); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="card warn">
        <p><b>Something went wrong on this screen.</b></p>
        <p className="muted small">{String(this.state.error?.message || this.state.error)}</p>
        <div className="chips">
          <button className="primary" onClick={() => this.setState({ error: null })}>Try again</button>
          <button onClick={() => window.location.reload()}>Reload app</button>
        </div>
      </div>
    );
  }
}
