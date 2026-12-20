import { API_BASE } from './api'

const seen = new Map<string, number>()

export function reportError(message: string, stack?: string | null) {
  const key = message.slice(0, 120)
  const now = Date.now()
  if (now - (seen.get(key) ?? 0) < 30_000) return
  seen.set(key, now)

  const payload = JSON.stringify({
    message: message.slice(0, 500),
    stack: stack ? stack.slice(0, 2000) : null,
    url: typeof window !== 'undefined' ? window.location.href.slice(0, 500) : null,
  })

  try {
    const blob = new Blob([payload], { type: 'application/json' })
    if (navigator.sendBeacon(`${API_BASE}/api/client-errors`, blob)) return
  } catch {
    // Fall through to fetch.
  }
  void fetch(`${API_BASE}/api/client-errors`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: payload,
    keepalive: true,
  }).catch(() => undefined)
}

export function initErrorReporting() {
  if (typeof window === 'undefined') return
  window.addEventListener('error', (event) => {
    reportError(event.message || 'Unknown error', event.error?.stack ?? null)
  })
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason
    reportError(
      reason instanceof Error ? reason.message : String(reason ?? 'Unhandled rejection'),
      reason instanceof Error ? (reason.stack ?? null) : null,
    )
  })
}
