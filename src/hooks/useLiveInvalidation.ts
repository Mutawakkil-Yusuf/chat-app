import { useEffect, useRef } from 'react'
import type { SealedLiveQuery } from '@neon/realtime/client'
import { apiFetch } from '@/lib/api'
import { realtimeClient } from '@/lib/realtime-client'

type Kind = 'messages' | 'members' | 'conversations'

const RENEW_EARLY_MS = 10_000
const RETRY_MS = 1_000

/**
 * Subscribes to a sealed live query and calls onChange whenever its
 * results change, so React Query can refetch through the REST API.
 * Sealed queries are renewed 10 seconds before expiry.
 * If subscribing fails, the 30-second polling fallback covers the gap.
 */
export function useLiveInvalidation(
  enabled: boolean,
  kind: Kind,
  conversationId: string | null,
  onChange: () => void,
) {
  const onChangeRef = useRef(onChange)
  useEffect(() => {
    onChangeRef.current = onChange
  })

  useEffect(() => {
    if (!enabled) return

    let cancelled = false
    let stopRenew: (() => void) | undefined
    let unsubscribe: (() => void) | undefined

    const fetchSealed = () =>
      apiFetch<SealedLiveQuery<unknown>>('/api/live/seal', {
        method: 'POST',
        body: { kind, conversationId: conversationId ?? undefined },
      })

    void (async () => {
      try {
        const sealed = await fetchSealed()
        if (cancelled) return
        const subscription = realtimeClient.subscribe(sealed as SealedLiveQuery<never>)
        const offChange = subscription.onChange(() => onChangeRef.current())
        unsubscribe = () => {
          offChange()
          subscription.unsubscribe()
        }

        let timer: ReturnType<typeof setTimeout> | undefined
        let stopped = false
        const schedule = (delay: number) => {
          clearTimeout(timer)
          if (!stopped) {
            timer = setTimeout(() => void renew(), delay)
          }
        }
        const scheduleBeforeExpiry = (expiresAt: number) =>
          schedule(Math.max(0, expiresAt - Date.now() - RENEW_EARLY_MS))
        const renew = async () => {
          let next: SealedLiveQuery<unknown>
          try {
            next = await fetchSealed()
          } catch {
            schedule(RETRY_MS)
            return
          }
          if (cancelled || stopped) return
          scheduleBeforeExpiry(next.expiresAt)
          void subscription.renew(next as SealedLiveQuery<never>).catch(() => {
            stopped = true
            clearTimeout(timer)
          })
        }
        scheduleBeforeExpiry(sealed.expiresAt)
        stopRenew = () => {
          stopped = true
          clearTimeout(timer)
        }
      } catch {
        // Polling fallback covers a failed subscription.
      }
    })()

    return () => {
      cancelled = true
      stopRenew?.()
      unsubscribe?.()
    }
  }, [enabled, kind, conversationId])
}
