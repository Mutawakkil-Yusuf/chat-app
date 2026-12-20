import { useEffect, useRef, useState } from 'react'
import { apiFetch } from '@/lib/api'
import { useRealtimeEvents } from './useRealtimeEvents'

const ONLINE_WINDOW_MS = 90_000
const EMPTY_ONLINE = new Set<string>()

type PresenceRow = { id: string; last_seen_at: string }

function toOnlineSet(rows: PresenceRow[]): Set<string> {
  const now = Date.now()
  return new Set(
    rows
      .filter((u) => now - new Date(u.last_seen_at).getTime() < ONLINE_WINDOW_MS)
      .map((u) => u.id),
  )
}

/**
 * Who is currently around, from last_seen_at heartbeats of people who
 * share a conversation with you (plus yourself). Pushed over the events
 * stream, with a local timer so stale entries expire on time.
 */
export function useOnlineUsers(currentUserId: string | undefined) {
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(EMPTY_ONLINE)
  const rowsRef = useRef<PresenceRow[]>([])

  useEffect(() => {
    if (!currentUserId) {
      return
    }
    let cancelled = false
    void apiFetch<{ users: PresenceRow[] }>('/api/presence')
      .then((data) => {
        if (cancelled) return
        rowsRef.current = data.users
        setOnlineUserIds(toOnlineSet(data.users))
      })
      .catch(() => undefined)

    const expireTimer = window.setInterval(() => {
      setOnlineUserIds((prev) => {
        const next = toOnlineSet(rowsRef.current)
        return next.size === prev.size && [...next].every((id) => prev.has(id))
          ? prev
          : next
      })
    }, 15_000)

    return () => {
      cancelled = true
      window.clearInterval(expireTimer)
    }
  }, [currentUserId])

  useRealtimeEvents(Boolean(currentUserId), (event) => {
    if (event.type !== 'presence' || !event.users) return
    rowsRef.current = event.users
    setOnlineUserIds(toOnlineSet(event.users))
  })

  return currentUserId ? onlineUserIds : EMPTY_ONLINE
}
