import { FEATURES, type LedgerKey } from './content'

const HEART_PATH =
  'M8 13.2S2.4 9.9 2.4 5.8a2.9 2.9 0 0 1 5.6-1 2.9 2.9 0 0 1 5.6 1c0 4.1-5.6 7.4-5.6 7.4Z'

function LedgerArt({ kind }: { kind: LedgerKey }) {
  switch (kind) {
    case 'realtime':
      return (
        <div className="ledger-art" aria-hidden="true">
          <span>09:42:06</span>
          <span className="live-dot" />
        </div>
      )
    case 'presence':
      return (
        <div className="ledger-art" aria-hidden="true">
          <span className="typing-dots">
            <span />
            <span />
            <span />
          </span>
          <span className="art-italic">typing</span>
        </div>
      )
    case 'reactions':
      return (
        <div className="ledger-art" aria-hidden="true">
          <span className="stamp" aria-pressed="true">
            <svg
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinejoin="round"
            >
              <path d={HEART_PATH} />
            </svg>
            2
          </span>
        </div>
      )
    case 'receipts':
      return (
        <div className="ledger-art" aria-hidden="true">
          <svg
            className="art-icon"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M1.6 8.7 4.5 11.6 9.6 5.4" />
            <path d="M7.6 11 8.8 12.2 14.4 5.8" opacity="0.55" />
          </svg>
          <span>seen</span>
        </div>
      )
    case 'edit':
      return (
        <div className="ledger-art" aria-hidden="true">
          <span className="edited">(edited)</span>
        </div>
      )
    case 'replies':
      return (
        <div className="ledger-art" aria-hidden="true">
          <svg
            className="art-icon"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M6.2 3.2 2.4 7l3.8 3.8" />
            <path d="M2.6 7h6.1a4.4 4.4 0 0 1 4.4 4.4v1.2" />
          </svg>
          <span className="art-italic">reply</span>
        </div>
      )
    case 'search':
      return (
        <div className="ledger-art" aria-hidden="true">
          <kbd>⌘ K</kbd>
        </div>
      )
    case 'groups':
      return (
        <div className="ledger-art" aria-hidden="true">
          <span className="mini-avatars">
            <span className="avatar avatar-clay">A</span>
            <span className="avatar avatar-moss">Y</span>
          </span>
        </div>
      )
  }
}

export function FeatureLedger() {
  return (
    <ul className="ledger">
      {FEATURES.map((feature) => (
        <li key={feature.key} className="ledger-row">
          <div>
            <h3>{feature.title}</h3>
            <p>{feature.description}</p>
          </div>
          <LedgerArt kind={feature.key} />
        </li>
      ))}
    </ul>
  )
}
