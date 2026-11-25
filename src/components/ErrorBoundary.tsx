import React from 'react';
import { AlertTriangle, Copy, RotateCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  details: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
    details: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected UI error occurred.',
      details: error.stack || String(error),
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    window.videoEditorAPI
      ?.writeLog?.('ERROR', `React ErrorBoundary: ${error.message}\n${info.componentStack ?? ''}`)
      .catch(() => {});
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className="flex h-screen w-screen items-center justify-center bg-zinc-950 p-6 text-zinc-100"
      >
        <div className="w-full max-w-md rounded-2xl border border-red-500/30 bg-zinc-900 p-6 shadow-2xl">
          <div className="flex items-center gap-3 text-red-400">
            <AlertTriangle className="h-6 w-6 shrink-0" />
            <h1 className="text-base font-semibold text-zinc-100">Something went wrong</h1>
          </div>
          <p className="mt-3 text-sm text-zinc-300">{this.state.message}</p>
          <pre className="mt-3 max-h-36 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950 p-2.5 font-mono text-[11px] text-zinc-400">
            {this.state.details}
          </pre>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => navigator.clipboard.writeText(`${this.state.message}\n\n${this.state.details}`)}
              className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Copy details</span>
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-500"
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span>Reload</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
