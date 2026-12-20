import { Component, type ReactNode } from 'react'
import { reportError } from '@/lib/error-report'

type Props = {
  children: ReactNode
}

type State = {
  failed: boolean
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: Error) {
    reportError(error.message, error.stack ?? null)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#e2f5e7] px-4 py-10">
        <div className="ink-card w-full max-w-sm p-6 text-center">
          <h1 className="text-xl font-bold">Something broke.</h1>
          <p className="mt-2 text-sm">
            Your messages are safe. Reload the page to keep going.
          </p>
          <button
            type="button"
            className="btn btn-ink mt-5"
            onClick={() => window.location.reload()}
          >
            Reload
          </button>
        </div>
      </div>
    )
  }
}
