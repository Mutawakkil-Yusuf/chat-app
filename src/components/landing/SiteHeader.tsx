import { useEffect, useRef, useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { Logo } from '@/components/brand/Logo'
import { ThemeToggle } from '@/components/theme/ThemeToggle'
import { useAuth } from '@/providers/auth-context'
import { GITHUB_URL } from './content'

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

const MenuIcon = () => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <path d="M2.5 5h11M2.5 11h11" />
  </svg>
)

export function SiteHeader() {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const menuButtonRef = useRef<HTMLButtonElement | null>(null)

  const appHref = user ? '/chats' : '/login'
  const appLabel = user ? 'Open app' : 'Start chatting'

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false)
        menuButtonRef.current?.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open])

  const closeMenu = () => setOpen(false)

  return (
    <header className="site-header">
      <div className="container masthead">
        <Link to="/" className="brand" aria-label="2gist home">
          <Logo />
        </Link>

        <nav className="primary-nav" aria-label="Primary">
          <NavLink to="/features">Features</NavLink>
          <Link to={appHref}>The app</Link>
          <a href={GITHUB_URL} target="_blank" rel="noreferrer">
            GitHub
          </a>
        </nav>

        <div className="mast-actions">
          {!user ? (
            <Link to="/login" className="link-under signin">
              Sign in
            </Link>
          ) : null}
          <ThemeToggle />
          <Link to={appHref} className="btn btn-ink btn-sm">
            {appLabel}
          </Link>
          <button
            ref={menuButtonRef}
            type="button"
            className="icon-btn menu-btn"
            aria-label="Open menu"
            aria-expanded={open}
            aria-controls="mobilePanel"
            onClick={() => setOpen((value) => !value)}
          >
            <MenuIcon />
          </button>
        </div>
      </div>

      <nav
        className={`mobile-panel${open ? ' is-open' : ''}`}
        id="mobilePanel"
        aria-label="Mobile"
      >
        <NavLink to="/features" onClick={closeMenu}>
          Features
        </NavLink>
        <Link to={appHref} onClick={closeMenu}>
          The app
        </Link>
        <a href={GITHUB_URL} target="_blank" rel="noreferrer" onClick={closeMenu}>
          GitHub
        </a>
        {!user ? (
          <Link to="/login" onClick={closeMenu}>
            Sign in
          </Link>
        ) : null}
        <Link to={appHref} className="mobile-cta" onClick={closeMenu}>
          {appLabel}
          <ArrowIcon />
        </Link>
      </nav>
    </header>
  )
}
