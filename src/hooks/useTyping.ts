import { useCallback, useEffect, useRef, useState } from 'react'
import { apiFetch } from '@/lib/api'

export type TypingEntry = { userId: string; displayName: string }

const EMPTY_TYPING: TypingEntry[] = []

/**
 * Typing indicators backed by short-lived server signals (6 second expiry).
 * Sends are throttled to one per 2 seconds. Polls while the tab is visible.
 */
export function useTyping(
  conversationId: string | null,
  currentUserId: string | undefined,
) {
  const [typingUsers, setTypingUsers] = useState<TypingEntry[]>([])
  const lastSentRef = useRef(0)

  useEffect(() => {
    if (!conversationId || !currentUserId) {
      return
    }

    let cancelled = false
    const poll = async () => {
      try {
        const data = await apiFetch<{ typing: { user_id: string; display_name: string }[] }>(
          `/api/conversations/${conversationId}/typing`,
        )
        if (cancelled) return
        setTypingUsers(
          data.typing.map((t) => ({ userId: t.user_id, displayName: t.display_name })),
        )
      } catch {
        if (!cancelled) setTypingUsers([])
      }
    }

    void poll()
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void poll()
    }, 3000)

    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [conversationId, currentUserId])

  const sendTyping = useCallback(
    (displayName: string) => {
      if (!currentUserId || !conversationId) return
      const now = Date.now()
      if (now - lastSentRef.current < 2000) return
      lastSentRef.current = now
      void apiFetch(`/api/conversations/${conversationId}/typing`, {
        method: 'POST',
        body: { displayName },
      }).catch(() => undefined)
    },
    [conversationId, currentUserId],
  )

  return {
    typingUsers: conversationId && currentUserId ? typingUsers : EMPTY_TYPING,
    sendTyping,
  }
}
