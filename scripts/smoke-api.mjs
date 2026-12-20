// Manual smoke test against the deployed 2gist API.
// Creates two throwaway users (cleanup pattern: emails like
// mutawakkil280+2gist-smoke%@gmail.com — delete them in the Neon SQL editor
// afterwards), then exercises the core flows end to end.
// Usage: node scripts/smoke-api.mjs
import { randomBytes } from 'node:crypto'

const AUTH_BASE =
  'https://ep-weathered-leaf-bhjtwu7z.neonauth.c-10.eu-central-1.aws.neon.tech/neondb/auth'
const API_BASE =
  'https://br-long-morning-bhm0y1by-api.compute.c-10.eu-central-1.aws.neon.tech'
const ORIGIN = { Origin: 'http://localhost:4173' }

let failures = 0
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failures += 1
}

async function signup(name) {
  const email = `mutawakkil280+2gist-smoke${Math.floor(Date.now() / 1000)}${randomBytes(2).toString('hex')}@gmail.com`
  const password = randomBytes(18).toString('base64')
  const res = await fetch(`${AUTH_BASE}/sign-up/email`, {
    method: 'POST',
    headers: { ...ORIGIN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, name }),
  })
  await res.json().catch(() => ({}))
  const cookie = (res.headers.get('set-cookie') || '').split(';')[0]
  const tokRes = await fetch(`${AUTH_BASE}/token`, {
    headers: { ...ORIGIN, Cookie: cookie },
  })
  const tokBody = await tokRes.json().catch(() => ({}))
  return { email, token: tokBody.token || '' }
}

async function api(token, method, path, body) {
  const res = await fetch(API_BASE + path, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  return { status: res.status, data }
}

const health = await fetch(`${API_BASE}/health`)
  .then((r) => r.json())
  .catch(() => ({}))
check('health ok + db', health.ok === true && health.db === true, JSON.stringify(health))

const A = await signup('Smoke Alpha')
const B = await signup('Smoke Beta')
check('signups return tokens', A.token.length > 50 && B.token.length > 50)

const meA = (await api(A.token, 'GET', '/api/me')).data
const meB = (await api(B.token, 'GET', '/api/me')).data
check(
  'profiles bootstrap',
  Boolean(meA.id && meB.id),
  `${meA.username} / ${meB.username}`,
)

const dm = await api(A.token, 'POST', '/api/conversations/direct', {
  otherUserId: meB.id,
})
check('direct conversation created', dm.status === 201)
const cid = dm.data.id

const sent = await api(B.token, 'POST', `/api/conversations/${cid}/messages`, {
  body: 'smoke hello',
})
check('message send', sent.status === 201)
const messageId = sent.data.message?.id

const listed = await api(A.token, 'GET', `/api/conversations/${cid}/messages`)
check(
  'message listed for the other user',
  (listed.data.messages || []).some((m) => m.body === 'smoke hello'),
)

const reacted = await api(A.token, 'POST', `/api/messages/${messageId}/reactions`, {
  emoji: '🔥',
})
check('reaction accepted', reacted.status === 200)

const seen = await api(B.token, 'GET', `/api/conversations/${cid}/messages`)
check(
  'reaction visible to sender',
  (seen.data.messages?.[0]?.message_reactions || []).some((r) => r.emoji === '🔥'),
)

const blocked = await api(A.token, 'POST', '/api/blocks', { userId: meB.id })
const afterBlock = await api(B.token, 'POST', `/api/conversations/${cid}/messages`, {
  body: 'smoke blocked',
})
check('blocked sender rejected', blocked.status === 201 && afterBlock.status === 403)
await api(A.token, 'DELETE', `/api/blocks/${meB.id}`)

const seal = await api(A.token, 'POST', '/api/live/seal', {
  kind: 'messages',
  conversationId: cid,
})
check(
  'live query sealed',
  seal.status === 200 && typeof seal.data.capability === 'string',
)

const errors = await api(null, 'POST', '/api/client-errors', {
  message: 'smoke client error',
  url: 'http://localhost/smoke',
})
check('anonymous client error accepted', errors.status === 201)

console.log(
  failures === 0
    ? 'SMOKE PASS — remember to delete the mutawakkil280+2gist-smoke* users in Neon.'
    : `SMOKE FAILURES: ${failures}`,
)
process.exit(failures === 0 ? 0 : 1)
