export const GITHUB_URL = 'https://github.com/Mutawakkil-Yusuf/chat-app'

export type LedgerKey =
  | 'realtime'
  | 'presence'
  | 'reactions'
  | 'receipts'
  | 'edit'
  | 'replies'
  | 'search'
  | 'groups'

export const FEATURES: { key: LedgerKey; title: string; description: string }[] = [
  {
    key: 'realtime',
    title: 'Realtime messaging',
    description:
      'Messages appear the instant they’re sent. No refresh, no polling, no waiting.',
  },
  {
    key: 'presence',
    title: 'Presence & typing',
    description: 'See who is around, and when someone is in the middle of typing.',
  },
  {
    key: 'reactions',
    title: 'Reactions',
    description:
      'One small stamp on a message. Everyone sees it; nobody gets notified twice.',
  },
  {
    key: 'receipts',
    title: 'Read receipts & unread',
    description: 'Know what’s been read, and what’s still waiting for you.',
  },
  {
    key: 'edit',
    title: 'Edit & delete',
    description: 'Fix a typo or take a message back. The room updates with you.',
  },
  {
    key: 'replies',
    title: 'Replies',
    description: 'Quote a line to keep a long thread easy to follow.',
  },
  {
    key: 'search',
    title: 'Search',
    description: 'Find a conversation or a half-remembered sentence in a keystroke.',
  },
  {
    key: 'groups',
    title: 'Groups & DMs',
    description: 'A quiet one-to-one, or a room for the whole crew.',
  },
]

// Stack details live in docs/2GIST-PLAN.md. No logo band on the landing page.
