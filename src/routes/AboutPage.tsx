import { LogoMark } from '@/components/brand/Logo'
import { GithubIcon } from '@/components/brand/GithubIcon'
import { CtaBand } from '@/components/landing/CtaBand'
import { GITHUB_URL } from '@/components/landing/content'

export function AboutPage() {
  return (
    <>
      <section className="about-head">
        <div className="container">
          <LogoMark className="about-mark" decorative />
          <p className="page-kicker" style={{ display: 'inline-flex' }}>
            About
          </p>
          <h1 className="page-title" style={{ maxWidth: '13ch', marginInline: 'auto' }}>
            About <em>2gist.</em>
          </h1>
          <p className="page-lead" style={{ marginInline: 'auto' }}>
            A small open-source chat app. One job: get your message to your people, fast.
          </p>
        </div>
      </section>

      <section className="page-section">
        <div className="container">
          <div className="about-prose">
            <p>
              2gist started as a rebuild of an older chat project. The goal stayed simple:
              keep it fun, keep it fast on any phone. It runs on React up front and
              Postgres behind it.
            </p>
            <p>
              Inside a room, messages and reactions update live. The layout works on
              phones and desktops, installs to your home screen, and follows your light or
              dark system theme.
            </p>
            <p>
              The project is open source. Feedback, issues and pull requests are welcome.
            </p>
          </div>

          <div className="about-actions">
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noreferrer"
              className="btn btn-hairline"
            >
              <GithubIcon /> View on GitHub
            </a>
          </div>
        </div>
      </section>

      <CtaBand />
    </>
  )
}
