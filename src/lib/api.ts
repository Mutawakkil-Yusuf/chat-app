import { authClient } from './neon-auth'

export const API_BASE = (
  import.meta.env.VITE_API_BASE_URL ||
  'https://br-long-morning-bhm0y1by-api.compute.c-10.eu-central-1.aws.neon.tech'
).replace(/\/$/, '')

let cachedToken: { token: string; exp: number } | null = null

function decodeExp(token: string): number {
  try {
    const part = token.split('.')[1]
    const padded =
      part.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (part.length % 4)) % 4)
    const payload = JSON.parse(atob(padded)) as { exp?: number }
    return payload.exp ?? Math.floor(Date.now() / 1000) + 600
  } catch {
    return Math.floor(Date.now() / 1000) + 600
  }
}

export async function getToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  if (cachedToken && cachedToken.exp > now + 30) return cachedToken.token
  try {
    // Fail fast offline instead of hanging on token-refresh retries: fall
    // back to the still-valid cached token so callers surface a network
    // error immediately (sends queue locally; queries show their error state).
    const result = await Promise.race([
      authClient.token(),
      new Promise<never>((_, reject) =>
        window.setTimeout(() => reject(new TypeError('fetch failed')), 3000),
      ),
    ])
    const { data, error } = result
    if (error || !data?.token) {
      throw new Error(error?.message || 'Could not get a sign-in token')
    }
    cachedToken = { token: data.token, exp: decodeExp(data.token) }
    return data.token
  } catch (error) {
    if (cachedToken && cachedToken.exp > now) return cachedToken.token
    throw error
  }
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
  const data = (await res.json().catch(() => null)) as {
    error?: { message?: string }
  } | null
  if (!res.ok) {
    throw new Error(data?.error?.message || `Request failed (${res.status})`)
  }
  return data as T
}

/** POSTs raw bytes (media uploads) with the auth token attached. */
export async function apiFetchBytes<T>(
  path: string,
  bytes: Blob | ArrayBuffer,
  contentType: string,
): Promise<T> {
  const token = await getToken()
  const res = await fetch(API_BASE + path, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': contentType,
    },
    body: bytes as BodyInit,
  })
  const data = (await res.json().catch(() => null)) as {
    error?: { message?: string }
  } | null
  if (!res.ok) {
    throw new Error(data?.error?.message || `Request failed (${res.status})`)
  }
  return data as T
}
