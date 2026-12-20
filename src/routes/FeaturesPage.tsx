import { CtaBand } from '@/components/landing/CtaBand'
import { FeatureLedger } from '@/components/landing/FeatureLedger'

const EXTRAS = [
  'Group conversations and direct messages',
  'Typing indicators and live presence',
  'Emoji reactions on any message',
  'Read receipts and unread badges',
  'Edit, delete and reply to messages',
  'Search across all your chats',
  'Automatic dark mode and theme control',
  'Responsive, installable on mobile',
  'Magic-link and Google sign-in',
  'Account management and custom avatar',
]

export function FeaturesPage() {
  return (
    <>
      <section className="page-head">
        <div className="container">
          <p className="page-kicker">Features</p>
          <h1 className="page-title">
            Built for <em>real conversations.</em>
          </h1>
          <p className="page-lead">
            Everything a small circle needs. Nothing it does not.
          </p>
        </div>
      </section>

      <section className="page-section">
        <div className="container">
          <div className="page-ledger">
            <FeatureLedger />
          </div>
        </div>
      </section>

      <section className="page-section page-section--ruled">
        <div className="container extras-grid">
          <div className="extras-head">
            <p className="page-kicker">And the little things</p>
            <h2 className="extras-title">
              The rest, <em>quietly handled.</em>
            </h2>
          </div>

          <ul className="extras-list">
            {EXTRAS.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </section>

      <CtaBand />
    </>
  )
}
