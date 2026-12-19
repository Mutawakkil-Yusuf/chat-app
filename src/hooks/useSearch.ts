import { useQuery } from '@tanstack/react-query'
import { apiFetch } from '@/lib/api'
import { queryKeys } from '@/lib/query-keys'
import type { PublicProfile, SearchMessageResult } from '@/types/models'

function sanitizeTerm(term: string): string {
  return term.replace(/[,()\\%]/g, ' ').trim()
}

export function useUserSearch(term: string, currentUserId: string | undefined) {
  const clean = sanitizeTerm(term)
  return useQuery({
    queryKey: queryKeys.userSearch(clean),
    enabled: Boolean(currentUserId) && clean.length >= 2,
    queryFn: async (): Promise<PublicProfile[]> => {
      const data = await apiFetch<{ users: PublicProfile[] }>(
        `/api/search/users?q=${encodeURIComponent(clean)}`,
      )
      return data.users
    },
  })
}

export function useMessageSearch(term: string, enabled: boolean) {
  const clean = sanitizeTerm(term)
  return useQuery({
    queryKey: queryKeys.messageSearch(clean),
    enabled: enabled && clean.length >= 2,
    queryFn: async (): Promise<SearchMessageResult[]> => {
      const data = await apiFetch<{ messages: SearchMessageResult[] }>(
        `/api/search/messages?q=${encodeURIComponent(clean)}`,
      )
      return data.messages
    },
  })
}
