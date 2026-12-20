import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api'
import { useRealtimeEvents } from './useRealtimeEvents'
import { queryKeys } from '@/lib/query-keys'
import type { ConversationOverview } from '@/types/models'

export function useConversations(userId: string | undefined) {
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: queryKeys.conversations(userId ?? 'anonymous'),
    enabled: Boolean(userId),
    queryFn: async (): Promise<ConversationOverview[]> => {
      const data = await apiFetch<{ conversations: ConversationOverview[] }>('/api/conversations')
      return data.conversations.map((c) => ({ ...c, unread_count: Number(c.unread_count) }))
    },
    // Slow fallback only. Live updates arrive over the events stream.
    refetchInterval: () => (document.visibilityState === 'visible' ? 30_000 : false),
  })

  useRealtimeEvents(Boolean(userId), (event) => {
    if (event.type === 'messages' || event.type === 'members') {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.conversations(userId ?? 'anonymous'),
      })
    }
  })

  return query
}

export function useStartDirectConversation(userId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (otherUserId: string) => {
      const data = await apiFetch<{ id: string }>('/api/conversations/direct', {
        method: 'POST',
        body: { otherUserId },
      })
      return data.id
    },
    onSuccess: () => {
      if (userId)
        queryClient.invalidateQueries({ queryKey: queryKeys.conversations(userId) })
    },
  })
}

export function useCreateGroupConversation(userId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ title, memberIds }: { title: string; memberIds: string[] }) => {
      const data = await apiFetch<{ id: string }>('/api/conversations/group', {
        method: 'POST',
        body: { title, memberIds },
      })
      return data.id
    },
    onSuccess: () => {
      if (userId)
        queryClient.invalidateQueries({ queryKey: queryKeys.conversations(userId) })
    },
  })
}

export function useMarkConversationRead(userId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (conversationId: string) => {
      if (!userId) return
      await apiFetch(`/api/conversations/${conversationId}/read`, { method: 'POST' })
    },
    onSuccess: (_data, conversationId) => {
      if (userId)
        queryClient.invalidateQueries({ queryKey: queryKeys.conversations(userId) })
      queryClient.invalidateQueries({ queryKey: queryKeys.members(conversationId) })
    },
  })
}
