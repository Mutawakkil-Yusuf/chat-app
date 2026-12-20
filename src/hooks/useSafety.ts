import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api'
import { queryKeys } from '@/lib/query-keys'
import type { BlockedProfile } from '@/types/models'

export type ReportReason = 'spam' | 'harassment' | 'threats' | 'sexual' | 'other'

export function useMyBlocks(userId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.blocks(userId ?? 'anonymous'),
    enabled: Boolean(userId),
    queryFn: async () => {
      const data = await apiFetch<{ blocks: BlockedProfile[] }>('/api/blocks')
      return data.blocks
    },
  })
}

function invalidateSafety(
  queryClient: ReturnType<typeof useQueryClient>,
  userId: string | undefined,
) {
  if (userId) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.blocks(userId) })
    void queryClient.invalidateQueries({ queryKey: queryKeys.conversations(userId) })
  }
  void queryClient.invalidateQueries({ queryKey: ['messages'] })
  void queryClient.invalidateQueries({ queryKey: ['user-search'] })
}

export function useBlockUser(userId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (targetUserId: string) => {
      await apiFetch('/api/blocks', { method: 'POST', body: { userId: targetUserId } })
    },
    onSuccess: () => invalidateSafety(queryClient, userId),
  })
}

export function useUnblockUser(userId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (targetUserId: string) => {
      await apiFetch(`/api/blocks/${targetUserId}`, { method: 'DELETE' })
    },
    onSuccess: () => invalidateSafety(queryClient, userId),
  })
}

export function useCreateReport() {
  return useMutation({
    mutationFn: async (input: {
      messageId: string
      reason: ReportReason
      note?: string
    }) => {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: {
          targetType: 'message',
          messageId: input.messageId,
          reason: input.reason,
          note: input.note ?? null,
        },
      })
    },
  })
}
