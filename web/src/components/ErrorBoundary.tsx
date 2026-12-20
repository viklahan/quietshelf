import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Quiet Shelf ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      let displayMsg = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed && parsed.error) {
          displayMsg = `${parsed.operationType?.toUpperCase() || 'CLOUD'} on ${parsed.path || 'database'}: ${parsed.error}`;
        }
      } catch {
        // Plain message
      }
      return (
        <div className="qs-error-panel" role="alert">
          <h3 className="qs-error-panel__title">
            {this.props.fallbackTitle || 'Something went awry in this room'}
          </h3>
          <p className="qs-error-panel__msg">{displayMsg}</p>
          <button
            type="button"
            className="qs-btn qs-btn--secondary"
            onClick={() => this.setState({ hasError: false, message: '' })}
          >
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
