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

export function CtaBand() {
  const { user } = useAuth()
  const appHref = user ? '/chats' : '/login'
  const appLabel = user ? 'Open app' : 'Start chatting'

  return (
    <section className="cta">
      <div className="container cta-inner">
        <h2 className="cta-title">
          Start with one <em>person.</em>
        </h2>
        <p className="cta-copy">
          Sign in with Google or a magic link, then open a room and invite someone.
        </p>
        <div className="cta-actions">
          <Link to={appHref} className="btn btn-paper">
            {appLabel}
            <ArrowIcon />
          </Link>
          <Link to="/features" className="cta-link">
            See features
            <ArrowIcon />
          </Link>
        </div>

      </div>
    </section>
  )
}
