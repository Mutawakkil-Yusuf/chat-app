import { Link } from 'react-router-dom'
import { Logo } from '@/components/brand/Logo'
import { GithubIcon } from '@/components/brand/GithubIcon'
import { useAuth } from '@/providers/auth-context'
import { GITHUB_URL } from './content'

export function SiteFooter() {
  const { user } = useAuth()
  const appHref = user ? '/chats' : '/login'
  const year = new Date().getFullYear()

  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div className="footer-brand">
            <Link to="/" className="brand" aria-label="2gist home">
              <Logo />
            </Link>
            <p>Your people. Your gist.</p>
          </div>

          <div className="footer-col">
            <h4>product</h4>
            <Link to="/features">Features</Link>
            <Link to={appHref}>The app</Link>
            {!user ? <Link to="/login">Sign in</Link> : null}
          </div>

          <div className="footer-col">
            <h4>more</h4>
            <a href={GITHUB_URL} target="_blank" rel="noreferrer">
              <GithubIcon /> GitHub
            </a>
            <Link to="/about">About</Link>
          </div>
        </div>

        <div className="footer-bottom">
          <p>© {year} 2gist</p>
          <p>Free for small circles.</p>
        </div>
      </div>
    </footer>
  )
}
