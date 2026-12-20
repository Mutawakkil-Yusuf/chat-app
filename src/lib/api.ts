import { authClient } from './neon-auth'

export const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  'https://br-long-morning-bhm0y1by-api.compute.c-10.eu-central-1.aws.neon.tech'
).replace(/\/$/, '')

let cachedToken: { token: string; exp: number } | null = null

function decodeExp(token: string): number {
  try {
    const part = token.split('.')[1]
    const padded = part.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (part.length % 4)) % 4)
    const payload = JSON.parse(atob(padded)) as { exp?: number }
    return payload.exp ?? Math.floor(Date.now() / 1000) + 600
  } catch {
    return Math.floor(Date.now() / 1000) + 600
  }
}

export async function getToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  if (cachedToken && cachedToken.exp > now + 30) return cachedToken.token
  const { data, error } = await authClient.token()
  if (error || !data?.token) {
    throw new Error(error?.message || 'Could not get a sign-in token')
  }
  cachedToken = { token: data.token, exp: decodeExp(data.token) }
  return data.token
}

export function invalidateTokenCache() {
  cachedToken = null
}

export async function apiFetch<T>(
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<T> {
  const token = await getToken()
  const res = await fetch(API_BASE + path, {
    method: init.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  })
  const data = (await res.json().catch(() => null)) as
    | { error?: { message?: string } }
    | null
  if (!res.ok) {
    throw new Error(data?.error?.message || `Request failed (${res.status})`)
  }
  return data as T
}
