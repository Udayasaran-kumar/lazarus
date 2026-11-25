import React from 'react'

interface ErrorBoundaryState {
  hasError: boolean
  message: string
}

interface ErrorBoundaryProps {
  children: React.ReactNode
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props)
    this.state = { hasError: false, message: '' }
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const message =
      error instanceof Error
        ? error.message
        : 'Something went wrong while displaying results.'
    return { hasError: true, message }
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[Lazarus ErrorBoundary]', error, info)
  }

  override render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="error-boundary" role="alert" aria-live="assertive">
          <svg
            width="40"
            height="40"
            viewBox="0 0 40 40"
            fill="none"
            aria-hidden="true"
            focusable="false"
          >
            <circle cx="20" cy="20" r="18" stroke="currentColor" strokeWidth="2" opacity="0.6" />
            <path d="M20 10v12" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="20" cy="27" r="1.5" fill="currentColor" />
          </svg>
          <h2 className="error-boundary__title">Display error</h2>
          <p className="error-boundary__message">{this.state.message}</p>
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => this.setState({ hasError: false, message: '' })}
          >
            Try again
          </button>
        </div>
      )
    }
    return this.props.children
  }
}
