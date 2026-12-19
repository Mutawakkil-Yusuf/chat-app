import { Link } from 'react-router-dom'
import { useAuth } from '@/providers/auth-context'

const ArrowIcon = () => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M2.5 8h11M9.5 4l4 4-4 4" />
  </svg>
)

export function Hero() {
  const { user } = useAuth()
  const appHref = user ? '/chats' : '/login'
  const appLabel = user ? 'Open app' : 'Start chatting'

  return (
    <section className="hero">
      <div className="container hero-grid">
        <h1 className="hero-title">
          <span className="line">
            <span>Come</span>
          </span>{' '}
          <span className="line">
            <span>
              <em>gist.</em>
            </span>
          </span>
        </h1>

        <div className="hero-side">
          <p className="hero-subline">Your people. Your gist.</p>
          <p className="hero-lead">
            2gist is live chat with presence, typing, reactions and read receipts. Send a
            message, watch it land, then see it read.
          </p>
          <div className="hero-actions">
            <Link to={appHref} className="btn btn-ink">
              {appLabel}
              <ArrowIcon />
            </Link>
            <Link to="/features" className="link-under">
              Explore features
            </Link>
          </div>
          <p className="hero-note">Free for small circles. No downloads.</p>
        </div>
      </div>
    </section>
  )
}
