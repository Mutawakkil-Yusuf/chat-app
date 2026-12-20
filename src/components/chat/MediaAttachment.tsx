import { useEffect, useState } from 'react'
import { API_BASE, getToken } from '@/lib/api'

const urlCache = new Map<string, string>()

/**
 * Renders an image or voice-note attachment. Bytes are fetched with the
 * auth token (the storage bucket is private) and shown via an object URL.
 * URLs are cached for the session; they are revoked only on page unload
 * by the browser, which bounds leak risk to one tab session.
 */
export function MediaAttachment({
  kind,
  mediaKey,
}: {
  kind: 'image' | 'audio' | null
  mediaKey: string
}) {
  const [url, setUrl] = useState<string | null>(() => urlCache.get(mediaKey) ?? null)

  useEffect(() => {
    if (url) return
    let cancelled = false
    void (async () => {
      try {
        const token = await getToken()
        const res = await fetch(`${API_BASE}/api/media/${mediaKey}`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (!res.ok) throw new Error('Media failed to load')
        const blob = await res.blob()
        const objectUrl = URL.createObjectURL(blob)
        urlCache.set(mediaKey, objectUrl)
        if (!cancelled) setUrl(objectUrl)
      } catch {
        // Keep the placeholder; a remount will retry.
      }
    })()
    return () => {
      cancelled = true
    }
  }, [mediaKey, url])

  if (!url) {
    return (
      <p className="m-media-placeholder">
        {kind === 'audio' ? 'Loading voice message…' : 'Loading photo…'}
      </p>
    )
  }
  if (kind === 'audio') {
    return <audio className="m-media-audio" controls preload="metadata" src={url} />
  }
  return <img className="m-media-img" src={url} alt="Shared photo" loading="lazy" />
}
