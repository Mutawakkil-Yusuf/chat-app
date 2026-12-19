import { useQuery } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api'
import { queryKeys } from '@/lib/query-keys'
import type { MemberWithProfile } from '@/types/models'

export function useMembers(conversationId: string | null) {
  return useQuery({
    queryKey: queryKeys.members(conversationId ?? 'none'),
    enabled: Boolean(conversationId),
    queryFn: async (): Promise<MemberWithProfile[]> => {
      const data = await apiFetch<{ members: MemberWithProfile[] }>(
        `/api/conversations/${conversationId}/members`,
      )
      return data.members
    },
    // Interim realtime: visible-tab polling until live queries are wired.
    // Receipts flip within one poll cycle of a member reading.
    refetchInterval: () => (document.visibilityState === 'visible' ? 10_000 : false),
  })
}
