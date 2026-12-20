import { useEffect, useRef } from 'react'
import { subscribeEvents, type RealtimeEvent } from '@/lib/realtime'

export function useRealtimeEvents(
  enabled: boolean,
  handler: (event: RealtimeEvent) => void,
) {
  const handlerRef = useRef(handler)
  useEffect(() => {
    handlerRef.current = handler
  })

  useEffect(() => {
    if (!enabled) return
    return subscribeEvents((event) => handlerRef.current(event))
  }, [enabled])
}
