import { createContext, useContext } from 'react'

export type AppUser = {
  id: string
  email: string
  name?: string | null
  image?: string | null
}

export type AuthSession = {
  user: AppUser
}

export type AuthContextValue = {
  session: AuthSession | null
  user: AppUser | null
  loading: boolean
  signInWithGoogle: () => Promise<{ error: string | null }>
  signInWithMagicLink: (email: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
