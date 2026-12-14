import { Component } from "react";

// Shows an error message instead of an empty page when the app crashes.
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("Moodify crashed:", error, info.componentStack);
  }

  render() {
    const { error } = this.state;

    if (!error) return this.props.children;

    return (
      <div className="boot-message">
        <h1>Something went wrong</h1>
        <p>Moodify ran into a problem. Reloading usually fixes it.</p>
        <pre>
          {`${error.message || error}\n\n${navigator.userAgent}`}
        </pre>
        <button onClick={() => window.location.reload()}>Reload</button>
      </div>
    );
  }
}
