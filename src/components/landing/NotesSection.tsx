import { Link } from 'react-router-dom'
import { useAuth } from '@/providers/auth-context'
import { FeatureLedger } from './FeatureLedger'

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

export function NotesSection() {
  const { user } = useAuth()
  const appHref = user ? '/chats' : '/login'

  return (
    <section className="notes-section" id="features">
      <div className="container notes-grid">
        <aside className="notes-aside">
          <p className="kicker">How it works</p>
          <h2 className="notes-title">
            The seconds after <em>you hit send.</em>
          </h2>
          <p>
            Anyone can put a bubble on a screen. 2gist looks after what happens next. Who
            is around. Who is typing. Whether your message was read.
          </p>
          <p className="pullquote">“Less feed. More gist.”</p>
          <Link to={appHref} className="text-link">
            See them in the app
            <ArrowIcon />
          </Link>
        </aside>

        <FeatureLedger />
      </div>
    </section>
  )
}
