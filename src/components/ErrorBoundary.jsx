import { Component } from 'react';

/** Shows a friendly message instead of a blank screen if something unexpected goes wrong. */
export default class ErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidUpdate(prev) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="error-page">
        <p className="error">{this.props.message}</p>
        <a className="btn btn-primary" href="#/">{this.props.homeLabel}</a>
      </div>
    );
  }
}
