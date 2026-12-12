import type { ErrorInfo, ReactNode } from "react";
import { Component } from "react";

type Props = { children: ReactNode };
type State = { error: Error | null };

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("CrisisLink render error", error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <main className="mx-auto max-w-xl px-6 py-20">
          <h1 className="text-2xl font-semibold tracking-tight">This screen could not be shown.</h1>
          <p className="mt-3 text-fg-soft">
            Reload the page. If it happens again, note what you clicked and send it to the developer.
          </p>
          <p className="mt-6 rounded-md border border-line bg-panel p-4 font-mono text-sm break-words text-fg-soft">
            {this.state.error.message}
          </p>
        </main>
      );
    }
    return this.props.children;
  }
}
