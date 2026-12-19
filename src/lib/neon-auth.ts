import { createAuthClient } from '@neon/auth'
import { BetterAuthReactAdapter } from '@neon/auth/react/adapters'

export const NEON_AUTH_BASE_URL =
  import.meta.env.VITE_NEON_AUTH_URL ||
  'https://ep-weathered-leaf-bhjtwu7z.neonauth.c-10.eu-central-1.aws.neon.tech/neondb/auth'

export const authClient = createAuthClient(NEON_AUTH_BASE_URL, {
  adapter: BetterAuthReactAdapter(),
})
