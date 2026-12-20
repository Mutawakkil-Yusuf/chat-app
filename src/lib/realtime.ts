import { API_BASE, getToken } from './api'

export type RealtimeEvent =
  | { type: 'ready' }
  | { type: 'messages'; conversationIds?: string[] }
  | { type: 'members' }
  | { type: 'reactions' }
  | {
      type: 'typing'
      byConversation?: Record<string, { userId: string; displayName: string }[]>
    }
  | { type: 'presence'; users?: { id: string; last_seen_at: string }[] }

type Handler = (event: RealtimeEvent) => void

const handlers = new Set<Handler>()
let controller: AbortController | null = null
let running = false

async function runLoop() {
  let delay = 1000
  while (handlers.size > 0) {
    try {
      const token = await getToken()
      controller = new AbortController()
      const res = await fetch(`${API_BASE}/api/events`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      })
      if (!res.ok || !res.body) throw new Error(`stream failed (${res.status})`)
      delay = 1000
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let idx = buffer.indexOf('\n\n')
        while (idx >= 0) {
          const frame = buffer.slice(0, idx)
          buffer = buffer.slice(idx + 2)
          const dataLine = frame.split('\n').find((line) => line.startsWith('data:'))
          if (dataLine) {
            try {
              const event = JSON.parse(dataLine.slice(5).trim()) as RealtimeEvent
              for (const handler of handlers) handler(event)
            } catch {
              // One malformed frame should not drop the stream.
            }
          }
          idx = buffer.indexOf('\n\n')
        }
      }
    } catch {
      if (handlers.size === 0) break
      await new Promise((resolve) => setTimeout(resolve, delay))
      delay = Math.min(delay * 2, 30_000)
    }
  }
  running = false
  controller = null
}

/**
 * One shared SSE connection for the whole app. Subscribes at most once
 * per page load and reconnects with a fresh token and backoff.
 */
export function subscribeEvents(handler: Handler): () => void {
  handlers.add(handler)
  if (!running) {
    running = true
    void runLoop()
  }
  return () => {
    handlers.delete(handler)
    if (handlers.size === 0) {
      controller?.abort()
    }
  }
}
