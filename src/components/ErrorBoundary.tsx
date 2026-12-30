import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'Something unexpected happened.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F4EDE0] text-[#1F1A14] p-6">
          <div className="max-w-md w-full glass-surface-strong rounded-[30px] p-8 text-center">
            <h1 className="font-display text-3xl font-medium mb-3">Boi Pora</h1>
            <p className="text-sm text-[#64584A] mb-6 leading-relaxed">
              We hit an unexpected issue while rendering your reading space. Your cached books remain safe on this device.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="glass-cta-dark px-6 py-3 rounded-full text-sm font-medium cursor-pointer"
            >
              Reload Reader
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
