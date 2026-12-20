import { useQuery, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api'
import { useRealtimeEvents } from './useRealtimeEvents'
import { queryKeys } from '@/lib/query-keys'
import type { MemberWithProfile } from '@/types/models'

export function useMembers(conversationId: string | null) {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: queryKeys.members(conversationId ?? 'none'),
    enabled: Boolean(conversationId),
    queryFn: async (): Promise<MemberWithProfile[]> => {
      const data = await apiFetch<{ members: MemberWithProfile[] }>(
        `/api/conversations/${conversationId}/members`,
      )
      return data.members
    },
    // Slow fallback only. Receipts flip over the events stream.
    refetchInterval: () => (document.visibilityState === 'visible' ? 30_000 : false),
  })

  useRealtimeEvents(Boolean(conversationId), (event) => {
    if (event.type === 'members' && conversationId) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.members(conversationId) })
    }
  })

  return query
}
