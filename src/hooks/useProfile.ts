import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { apiFetch } from '@/lib/api'
import { queryKeys } from '@/lib/query-keys'
import type { Profile } from '@/types/models'

const HEARTBEAT_MS = 60_000

export function useProfile(userId: string | undefined) {
  return useQuery({
    queryKey: queryKeys.profile(userId ?? 'anonymous'),
    enabled: Boolean(userId),
    queryFn: async (): Promise<Profile> => apiFetch<Profile>('/api/me'),
  })
}

export function useUpdateProfile(userId: string | undefined) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (
      updates: Partial<Pick<Profile, 'display_name' | 'username' | 'avatar_url' | 'bio'>>,
    ) => {
      if (!userId) throw new Error('Not authenticated')
      await apiFetch<Profile>('/api/profile', {
        method: 'PATCH',
        body: {
          displayName: updates.display_name,
          username: updates.username,
          avatarUrl: updates.avatar_url,
          bio: updates.bio,
        },
      })
    },
    onSuccess: () => {
      if (userId) queryClient.invalidateQueries({ queryKey: queryKeys.profile(userId) })
    },
  })
}

/** Periodically refresh the current user's last_seen_at while the app is open. */
export function usePresenceHeartbeat(userId: string | undefined) {
  useEffect(() => {
    if (!userId) return

    const beat = () => {
      void apiFetch('/api/me/heartbeat', { method: 'POST' }).catch(() => undefined)
    }

    beat()
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') beat()
    }, HEARTBEAT_MS)

    const onVisibility = () => {
      if (document.visibilityState === 'visible') beat()
    }
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('beforeunload', beat)

    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('beforeunload', beat)
      beat()
    }
  }, [userId])
}
