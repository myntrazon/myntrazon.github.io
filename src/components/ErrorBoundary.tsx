import { Component, ErrorInfo, ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      let friendly = 'Something interrupted this view. Please reload to continue shopping on Myntrazon.';
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed && typeof parsed.error === 'string') {
          friendly = parsed.error.includes('permission')
            ? 'Access denied for this action. Please sign in with the authorized account and retry.'
            : parsed.error;
        }
      } catch {
        if (this.state.message && this.state.message.length < 180) {
          friendly = this.state.message;
        }
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-white px-6 py-16">
          <div className="max-w-md w-full text-center border border-zinc-200 p-8">
            <p className="text-xs font-medium tracking-wider text-zinc-500 uppercase mb-3">
              Myntrazon
            </p>
            <h1 className="font-display text-2xl font-semibold text-zinc-900 mb-3">
              Unable to load this screen
            </h1>
            <p className="text-sm text-zinc-600 leading-relaxed mb-6">{friendly}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.hash = '';
                window.location.reload();
              }}
              className="px-6 py-2.5 bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              Return to Homepage
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
