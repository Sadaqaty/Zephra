import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/cn';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * Catches JavaScript errors anywhere in its child component tree, logs them,
 * and renders a fallback UI instead of the crashed children. Prevents a single
 * broken component from taking down the entire SPA.
 */
export class ErrorBoundary extends Component<Props, State> {
  public state: State = { hasError: false, error: null };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('[ErrorBoundary] Uncaught error:', error, errorInfo.componentStack);
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) return this.props.fallback;
      return (
        <div className="mx-auto w-full max-w-md flex-1 px-4 py-10 sm:px-6 lg:px-8 flex flex-col items-center justify-center min-h-[60vh]">
          <div className="flex h-16 w-16 items-center justify-center rounded-full border border-bad/30 bg-bad/10 mb-4">
            <AlertTriangle className="h-8 w-8 text-bad" />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink mb-2">
            Something went wrong
          </h1>
          <p className="text-xs text-mute text-center mb-6">
            {this.state.error?.message || 'An unexpected error occurred.'}
          </p>
          <button
            onClick={() => {
              this.setState({ hasError: false, error: null });
              window.location.reload();
            }}
            className="btn btn-primary btn-lg"
          >
            Refresh page
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
