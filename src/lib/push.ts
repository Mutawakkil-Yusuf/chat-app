import { apiFetch } from './api'

// VAPID public key. Safe to ship: only the private key is secret, and it
// lives solely in the Neon Function environment.
export const VAPID_PUBLIC_KEY =
  'BApBsJ2tarMQJDX5hiC5LN6cptBYG9sAAGKTy-_EVlJ12G5qBXkDL2qErxZt4kGfHuEIdQic1Cw7mlyw550T6pE'

export type PushState = 'unsupported' | 'denied' | 'subscribed' | 'prompt'

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

function pushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}

export async function getCurrentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null
  const registration = await navigator.serviceWorker.ready
  return registration.pushManager.getSubscription()
}

export async function getPushState(): Promise<PushState> {
  if (!pushSupported()) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  const existing = await getCurrentSubscription().catch(() => null)
  if (existing) return 'subscribed'
  return 'prompt'
}

export async function subscribeToPush(): Promise<void> {
  if (!pushSupported()) throw new Error('This browser cannot show push notifications')
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') {
    throw new Error('Notifications are off in your browser settings')
  }
  const registration = await navigator.serviceWorker.ready
  const existing = await registration.pushManager.getSubscription()
  const subscription =
    existing ??
    (await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    }))
  const json = subscription.toJSON()
  await apiFetch('/api/push/subscribe', {
    method: 'POST',
    body: { endpoint: subscription.endpoint, keys: json.keys },
  })
}

export async function unsubscribeFromPush(): Promise<void> {
  const subscription = await getCurrentSubscription()
  if (!subscription) return
  const endpoint = subscription.endpoint
  await apiFetch('/api/push/subscribe', {
    method: 'DELETE',
    body: { endpoint },
  }).catch(() => undefined)
  await subscription.unsubscribe()
}
