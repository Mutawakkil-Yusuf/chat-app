import { Link } from 'react-router-dom'

export function NotFoundPage() {
  return (
    <main className="not-found">
      <div className="container">
        <div className="not-found-inner">
          <p className="not-found-code">404</p>
          <h1 className="page-title not-found-title">
            This page does not <em>exist.</em>
          </h1>
          <p className="page-lead">
            The room you’re looking for moved, or it was never here. Head back to the
            front page and start again.
          </p>
          <Link to="/" className="btn btn-ink">
            Back home
          </Link>
        </div>
      </div>
    </main>
  )
}
