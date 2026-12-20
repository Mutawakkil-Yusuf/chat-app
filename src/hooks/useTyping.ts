import { useCallback, useEffect, useRef, useState } from 'react'
import { apiFetch } from '@/lib/api'
import { useRealtimeEvents } from './useRealtimeEvents'

export type TypingEntry = { userId: string; displayName: string }

const EMPTY_TYPING: TypingEntry[] = []

/**
 * Typing indicators from short-lived server signals (6 second expiry),
 * pushed over the events stream. Sends are throttled to one per 2 seconds.
 */
export function useTyping(
  conversationId: string | null,
  currentUserId: string | undefined,
) {
  const [typingUsers, setTypingUsers] = useState<TypingEntry[]>(EMPTY_TYPING)
  const lastSentRef = useRef(0)

  useEffect(() => {
    if (!conversationId || !currentUserId) {
      return
    }
    let cancelled = false
    void apiFetch<{ typing: { user_id: string; display_name: string }[] }>(
      `/api/conversations/${conversationId}/typing`,
    )
      .then((data) => {
        if (cancelled) return
        setTypingUsers(
          data.typing.map((t) => ({ userId: t.user_id, displayName: t.display_name })),
        )
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [conversationId, currentUserId])

  useRealtimeEvents(Boolean(conversationId && currentUserId), (event) => {
    if (event.type !== 'typing' || !conversationId) return
    setTypingUsers(event.byConversation?.[conversationId] ?? EMPTY_TYPING)
  })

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
