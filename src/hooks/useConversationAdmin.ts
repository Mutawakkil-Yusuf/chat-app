import { useMutation, useQueryClient } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api'
import { queryKeys } from '@/lib/query-keys'

function invalidateConversation(
  queryClient: ReturnType<typeof useQueryClient>,
  userId: string | undefined,
  conversationId: string,
) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.members(conversationId) })
  void queryClient.invalidateQueries({ queryKey: ['conversations'] })
  if (userId) {
    void queryClient.invalidateQueries({ queryKey: queryKeys.conversations(userId) })
  }
}

export function useUpdateGroupTitle(userId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: { conversationId: string; title: string }) => {
      await apiFetch(`/api/conversations/${input.conversationId}/meta`, {
        method: 'PATCH',
        body: { title: input.title },
      })
    },
    onSuccess: (_data, variables) =>
      invalidateConversation(queryClient, userId, variables.conversationId),
  })
}

export function useTransferOwnership(userId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: { conversationId: string; ownerId: string }) => {
      await apiFetch(`/api/conversations/${input.conversationId}/meta`, {
        method: 'PATCH',
        body: { ownerId: input.ownerId },
      })
    },
    onSuccess: (_data, variables) =>
      invalidateConversation(queryClient, userId, variables.conversationId),
  })
}

export function useAddMember(userId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: { conversationId: string; userId: string }) => {
      await apiFetch(`/api/conversations/${input.conversationId}/members`, {
        method: 'POST',
        body: { userId: input.userId },
      })
    },
    onSuccess: (_data, variables) =>
      invalidateConversation(queryClient, userId, variables.conversationId),
  })
}

export function useRemoveMember(userId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (input: { conversationId: string; userId: string }) => {
      await apiFetch(
        `/api/conversations/${input.conversationId}/members/${input.userId}`,
        {
          method: 'DELETE',
        },
      )
    },
    onSuccess: (_data, variables) =>
      invalidateConversation(queryClient, userId, variables.conversationId),
  })
}
