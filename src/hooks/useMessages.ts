import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api'
import { useLiveInvalidation } from './useLiveInvalidation'
import { useRealtimeEvents } from './useRealtimeEvents'
import { queryKeys } from '@/lib/query-keys'
import type { MessageWithRelations } from '@/types/models'

const PAGE_SIZE = 30

export function useMessages(conversationId: string | null) {
  const queryClient = useQueryClient()
  const query = useInfiniteQuery({
    queryKey: queryKeys.messages(conversationId ?? 'none'),
    enabled: Boolean(conversationId),
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }): Promise<MessageWithRelations[]> => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE) })
      if (pageParam) params.set('before', pageParam)
      const data = await apiFetch<{ messages: MessageWithRelations[] }>(
        `/api/conversations/${conversationId}/messages?${params.toString()}`,
      )
      return data.messages
    },
    getNextPageParam: (lastPage) =>
      lastPage.length === PAGE_SIZE
        ? lastPage[lastPage.length - 1].created_at
        : undefined,
    // Slow fallback only. Live updates arrive over the events stream.
    refetchInterval: () => (document.visibilityState === 'visible' ? 30_000 : false),
  })

  useLiveInvalidation(Boolean(conversationId), 'messages', conversationId, () => {
    if (!conversationId) return
    void queryClient.invalidateQueries({ queryKey: queryKeys.messages(conversationId) })
    void queryClient.invalidateQueries({ queryKey: ['conversations'] })
  })

  useRealtimeEvents(Boolean(conversationId), (event) => {
    if (event.type !== 'reactions' || !conversationId) return
    void queryClient.invalidateQueries({ queryKey: queryKeys.messages(conversationId) })
  })

  return query
}

function invalidateAll(
  queryClient: ReturnType<typeof useQueryClient>,
  conversationId: string,
  userId?: string,
) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.messages(conversationId) })
  if (userId) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.conversations(userId) })
  }
}

export function useSendMessage(userId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      conversationId,
      body,
      replyToId,
    }: {
      conversationId: string
      body: string
      replyToId?: string | null
    }) => {
      if (!userId) throw new Error('Not authenticated')
      await apiFetch(`/api/conversations/${conversationId}/messages`, {
        method: 'POST',
        body: { body: body.trim(), replyToId: replyToId ?? null },
      })
      return conversationId
    },
    onSuccess: (_data, variables) =>
      invalidateAll(queryClient, variables.conversationId, userId),
  })
}

export function useEditMessage(userId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      messageId,
      body,
    }: {
      messageId: string
      body: string
      conversationId: string
    }) => {
      await apiFetch(`/api/messages/${messageId}`, {
        method: 'PATCH',
        body: { body: body.trim() },
      })
    },
    onSuccess: (_data, variables) =>
      invalidateAll(queryClient, variables.conversationId, userId),
  })
}

export function useDeleteMessage(userId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ messageId }: { messageId: string; conversationId: string }) => {
      await apiFetch(`/api/messages/${messageId}`, { method: 'DELETE' })
    },
    onSuccess: (_data, variables) =>
      invalidateAll(queryClient, variables.conversationId, userId),
  })
}

export function useToggleReaction(userId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      messageId,
      emoji,
    }: {
      messageId: string
      emoji: string
      active: boolean
      conversationId: string
    }) => {
      if (!userId) throw new Error('Not authenticated')
      await apiFetch(`/api/messages/${messageId}/reactions`, {
        method: 'POST',
        body: { emoji },
      })
    },
    onSuccess: (_data, variables) =>
      invalidateAll(queryClient, variables.conversationId, userId),
  })
}
