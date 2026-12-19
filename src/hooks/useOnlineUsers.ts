import { useEffect, useState } from 'react'
import { apiFetch } from '@/lib/api'

const ONLINE_WINDOW_MS = 90_000
const POLL_MS = 15_000
const EMPTY_ONLINE = new Set<string>()

/**
 * Who is currently around, derived from last_seen_at heartbeats of people
 * who share a conversation with you (plus yourself). Polls while visible.
 */
export function useOnlineUsers(currentUserId: string | undefined) {
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set())

  useEffect(() => {
    if (!currentUserId) {
      return
    }

    let cancelled = false
    const poll = async () => {
      try {
        const data = await apiFetch<{ users: { id: string; last_seen_at: string }[] }>(
          '/api/presence',
        )
        if (cancelled) return
        const now = Date.now()
        setOnlineUserIds(
          new Set(
            data.users
              .filter((u) => now - new Date(u.last_seen_at).getTime() < ONLINE_WINDOW_MS)
              .map((u) => u.id),
          ),
        )
      } catch {
        if (!cancelled) setOnlineUserIds(new Set())
      }
    }

    void poll()
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void poll()
    }, POLL_MS)

    return () => {
      cancelled = true
      window.clearInterval(interval)
      setOnlineUserIds(new Set())
    }
  }, [currentUserId])

  return currentUserId ? onlineUserIds : EMPTY_ONLINE
}
