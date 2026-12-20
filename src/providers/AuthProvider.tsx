import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { authClient } from '@/lib/neon-auth'
import { invalidateTokenCache } from '@/lib/api'
import {
  AuthContext,
  type AppUser,
  type AuthContextValue,
  type AuthSession,
} from './auth-context'

function toAppUser(
  user:
    | { id: string; email: string; name?: string | null; image?: string | null }
    | null
    | undefined,
): AppUser | null {
  if (!user) return null
  return {
    id: user.id,
    email: user.email,
    name: user.name ?? null,
    image: user.image ?? null,
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const { data } = await authClient.getSession()
      const user = toAppUser(data?.user ?? null)
      setSession(user ? { user } : null)
    } catch {
      setSession(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    authClient
      .getSession()
      .then(({ data }) => {
        if (!active) return
        const user = toAppUser(data?.user ?? null)
        setSession(user ? { user } : null)
        setLoading(false)
      })
      .catch(() => {
        if (!active) return
        setSession(null)
        setLoading(false)
      })

    const onFocus = () => void refresh()
    const onVisibility = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      active = false
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [refresh])

  const signInWithGoogle = useCallback(async () => {
    const { error } = await authClient.signIn.social({
      provider: 'google',
      callbackURL: `${window.location.origin}/chats`,
    })
    return { error: error?.message ?? null }
  }, [])

  const signInWithMagicLink = useCallback(async (email: string) => {
    const { error } = await authClient.signIn.magicLink({
      email,
      callbackURL: `${window.location.origin}/chats`,
    })
    return { error: error?.message ?? null }
  }, [])

  const signOut = useCallback(async () => {
    await authClient.signOut()
    invalidateTokenCache()
    setSession(null)
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      loading,
      signInWithGoogle,
      signInWithMagicLink,
      signOut,
    }),
    [session, loading, signInWithGoogle, signInWithMagicLink, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
