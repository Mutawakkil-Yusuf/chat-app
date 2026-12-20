import { apiFetch } from './api'

export type OutboxItem = {
  id: string
  conversationId: string
  body: string
  replyToId: string | null
  queuedAt: number
}

const STORAGE_KEY = '2gist-outbox'

function loadOutbox(): OutboxItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is OutboxItem =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as OutboxItem).id === 'string' &&
        typeof (item as OutboxItem).conversationId === 'string' &&
        typeof (item as OutboxItem).body === 'string',
    )
  } catch {
    return []
  }
}

function saveOutbox(items: OutboxItem[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
  } catch {
    // Storage full or unavailable: the message simply will not queue.
  }
}

export function enqueueOutbox(item: {
  conversationId: string
  body: string
  replyToId: string | null
}) {
  const entry: OutboxItem = {
    ...item,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    queuedAt: Date.now(),
  }
  saveOutbox([...loadOutbox(), entry])
  return entry
}

function dropOutbox(id: string) {
  saveOutbox(loadOutbox().filter((item) => item.id !== id))
}

/**
 * Sends queued messages in order. Network failures stop the flush (still
 * offline); server rejections drop that one item and continue.
 * Returns the conversation ids that received at least one message.
 */
export async function flushOutbox(): Promise<string[]> {
  const delivered: string[] = []
  for (const item of loadOutbox()) {
    try {
      await apiFetch(`/api/conversations/${item.conversationId}/messages`, {
        method: 'POST',
        body: { body: item.body, replyToId: item.replyToId },
      })
      dropOutbox(item.id)
      if (!delivered.includes(item.conversationId)) delivered.push(item.conversationId)
    } catch (error) {
      if (error instanceof TypeError) break
      dropOutbox(item.id)
    }
  }
  return delivered
}
