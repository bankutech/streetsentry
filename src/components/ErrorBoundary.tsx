import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected application error occurred.',
    };
  }

  override render() {
    if (this.state.hasError) {
      let readableMessage = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error && parsed?.operationType) {
          readableMessage = `Database ${parsed.operationType} on "${parsed.path}" failed: ${parsed.error}`;
        }
      } catch {
        // Keep original message
      }

      return (
        <div className="min-h-[320px] flex items-center justify-center p-8 bg-[#fcfbf8]">
          <div className="max-w-lg w-full studio-card p-6 space-y-4">
            <h2 className="text-lg font-semibold text-slate-900">
              Application State Recovery
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed font-mono break-words">
              {readableMessage}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-4 py-2 text-sm font-medium bg-blue-700 text-white rounded-none hover:bg-blue-800 transition-colors"
            >
              Reset View
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
