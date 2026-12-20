import { useEffect, useRef, useState } from 'react'
import type { MessageWithRelations } from '@/types/models'
import { apiFetchBytes } from '@/lib/api'
import { toast } from 'sonner'

type MessageComposerProps = {
  editing: MessageWithRelations | null
  replyingTo: MessageWithRelations | null
  sending: boolean
  placeholder?: string
  onSend: (
    body: string,
    replyToId: string | null,
    attachment?: { key: string; kind: 'image' | 'audio' } | null,
  ) => Promise<boolean>
  onEditSubmit: (body: string) => Promise<boolean>
  onCancelEdit: () => void
  onCancelReply: () => void
  onTyping: () => void
  replySenderName?: string
  conversationId?: string
}

const CloseIcon = () => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <path d="m4 4 8 8M12 4l-8 8" />
  </svg>
)

const SendIcon = () => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M8 13V3.5M4 7.2 8 3.2l4 4" />
  </svg>
)

const ImageIcon = () => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <rect x="2.5" y="3" width="11" height="10" rx="2" />
    <circle cx="5.5" cy="6.5" r="1.3" />
    <path d="m3.5 11.5 3-3 2 2 2-2.2 2 3.2" />
  </svg>
)

const MicIcon = () => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <rect x="6" y="2" width="4" height="7" rx="2" />
    <path d="M4.5 8a3.5 3.5 0 0 0 7 0" />
    <path d="M8 11.5V14M5.8 14h4.4" />
  </svg>
)

const StopIcon = () => (
  <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true">
    <rect x="4" y="4" width="8" height="8" rx="1.5" fill="currentColor" stroke="none" />
  </svg>
)

const formatSeconds = (total: number) =>
  `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`

export function MessageComposer({
  editing,
  replyingTo,
  sending,
  placeholder = 'Write a message…',
  onSend,
  onEditSubmit,
  onCancelEdit,
  onCancelReply,
  onTyping,
  replySenderName,
  conversationId,
}: MessageComposerProps) {
  // The parent remounts this component (via `key`) when entering/leaving edit
  // mode, so editing.body is only ever needed for the initial value.
  // Unsent text is kept as a per-conversation draft on this device.
  const draftKey = conversationId && !editing ? `2gist-draft:${conversationId}` : null
  const [value, setValue] = useState(() => {
    if (editing?.body) return editing.body
    if (!conversationId) return ''
    try {
      return localStorage.getItem(`2gist-draft:${conversationId}`) ?? ''
    } catch {
      return ''
    }
  })
  const [busy, setBusy] = useState(false)
  const [pendingImage, setPendingImage] = useState<{
    file: File
    previewUrl: string
  } | null>(null)
  const [recorded, setRecorded] = useState<{ blob: Blob; url: string } | null>(null)
  const [recording, setRecording] = useState(false)
  const [recordSeconds, setRecordSeconds] = useState(0)
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const streamRef = useRef<MediaStream | null>(null)
  const recordTimerRef = useRef<number | null>(null)
  const recordSecondsRef = useRef(0)
  const discardRef = useRef(false)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)

  const resize = () => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`
  }

  useEffect(() => {
    if (editing || replyingTo) {
      textareaRef.current?.focus()
      resize()
    }
  }, [editing, replyingTo])

  useEffect(() => {
    const el = textareaRef.current
    if (el && el.value) {
      el.style.height = 'auto'
      el.style.height = `${Math.min(el.scrollHeight, 140)}px`
    }
  }, [])

  useEffect(() => {
    return () => {
      if (recordTimerRef.current) window.clearInterval(recordTimerRef.current)
      streamRef.current?.getTracks().forEach((track) => track.stop())
    }
  }, [])

  const clearPendingImage = () => {
    setPendingImage((prev) => {
      if (prev) URL.revokeObjectURL(prev.previewUrl)
      return null
    })
  }

  const clearRecorded = () => {
    setRecorded((prev) => {
      if (prev) URL.revokeObjectURL(prev.url)
      return null
    })
  }

  const handleImageSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    clearPendingImage()
    clearRecorded()
    setPendingImage({ file, previewUrl: URL.createObjectURL(file) })
  }

  const discardRecording = () => {
    discardRef.current = true
    recorderRef.current?.stop()
  }

  const stopRecording = () => {
    discardRef.current = false
    recorderRef.current?.stop()
  }

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      const recorder = new MediaRecorder(stream)
      recorderRef.current = recorder
      chunksRef.current = []
      discardRef.current = false
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data)
      }
      recorder.onstop = () => {
        if (recordTimerRef.current) window.clearInterval(recordTimerRef.current)
        recordTimerRef.current = null
        stream.getTracks().forEach((track) => track.stop())
        streamRef.current = null
        recorderRef.current = null
        setRecording(false)
        if (discardRef.current) {
          discardRef.current = false
          return
        }
        const type = recorder.mimeType || 'audio/webm'
        const blob = new Blob(chunksRef.current, { type })
        setRecorded((prev) => {
          if (prev) URL.revokeObjectURL(prev.url)
          return { blob, url: URL.createObjectURL(blob) }
        })
      }
      recordSecondsRef.current = 0
      setRecordSeconds(0)
      recorder.start()
      setRecording(true)
      recordTimerRef.current = window.setInterval(() => {
        recordSecondsRef.current += 1
        setRecordSeconds(recordSecondsRef.current)
        if (recordSecondsRef.current >= 120) recorder.stop()
      }, 1000)
    } catch {
      toast.error('Microphone permission denied')
    }
  }

  const submit = async () => {
    const body = value.trim()
    const hasMedia = Boolean(pendingImage || recorded)
    if ((!body && !hasMedia) || busy || sending || recording) return

    setBusy(true)
    try {
      let attachment: { key: string; kind: 'image' | 'audio' } | null = null
      if (!editing && conversationId && hasMedia) {
        const kind: 'image' | 'audio' = pendingImage ? 'image' : 'audio'
        const blob = pendingImage ? pendingImage.file : recorded!.blob
        const uploaded = await apiFetchBytes<{ key: string; kind: 'image' | 'audio' }>(
          `/api/conversations/${conversationId}/media?kind=${kind}`,
          blob,
          blob.type || (kind === 'image' ? 'image/jpeg' : 'audio/webm'),
        )
        attachment = { key: uploaded.key, kind: uploaded.kind }
      }
      const ok = editing
        ? await onEditSubmit(body)
        : await onSend(body, replyingTo?.id ?? null, attachment)

      if (ok) {
        clearPendingImage()
        clearRecorded()
        if (draftKey) {
          try {
            localStorage.removeItem(draftKey)
          } catch {
            // Draft cleanup is best effort.
          }
        }
        setValue('')
        requestAnimationFrame(() => {
          resize()
          textareaRef.current?.focus()
        })
      }
    } catch (error) {
      // Upload failures land here; send failures are toasted by the parent
      // (it returns false instead of throwing).
      toast.error(error instanceof Error ? error.message : 'Could not send')
    } finally {
      setBusy(false)
    }
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      void submit()
    }
    if (event.key === 'Escape') {
      if (editing) onCancelEdit()
      else if (replyingTo) onCancelReply()
    }
  }

  const chip = editing ? (
    <div className="reply-chip">
      <span className="reply-copy">
        <strong>Editing</strong>
        {editing.body}
      </span>
      <button type="button" onClick={onCancelEdit} aria-label="Cancel edit">
        <CloseIcon />
      </button>
    </div>
  ) : replyingTo ? (
    <div className="reply-chip">
      <span className="reply-copy">
        <strong>{replySenderName ?? 'Replying'}</strong>
        {replyingTo.body}
      </span>
      <button type="button" onClick={onCancelReply} aria-label="Cancel reply">
        <CloseIcon />
      </button>
    </div>
  ) : null

  return (
    <footer className="composer">
      <div className="composer-inner">
        {chip}

        {pendingImage ? (
          <div className="reply-chip attach-chip">
            <img src={pendingImage.previewUrl} alt="" />
            <span className="reply-copy">
              <strong>Photo</strong>
              {pendingImage.file.name}
            </span>
            <button type="button" onClick={clearPendingImage} aria-label="Remove photo">
              <CloseIcon />
            </button>
          </div>
        ) : null}
        {recorded ? (
          <div className="reply-chip attach-chip">
            <audio controls src={recorded.url} className="attach-audio" />
            <button
              type="button"
              onClick={clearRecorded}
              aria-label="Remove voice message"
            >
              <CloseIcon />
            </button>
          </div>
        ) : null}

        <div className="composer-box">
          {!editing ? (
            <>
              <label className="composer-attach" aria-label="Attach image">
                <ImageIcon />
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={handleImageSelect}
                />
              </label>
              {recording ? (
                <>
                  <button
                    type="button"
                    className="composer-attach"
                    onClick={discardRecording}
                    aria-label="Cancel recording"
                  >
                    <CloseIcon />
                  </button>
                  <span className="recording-pill" role="status">
                    ● {formatSeconds(recordSeconds)}
                  </span>
                  <button
                    type="button"
                    className="composer-attach"
                    onClick={stopRecording}
                    aria-label="Stop recording"
                  >
                    <StopIcon />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className="composer-attach"
                  onClick={() => void startRecording()}
                  aria-label="Record voice message"
                >
                  <MicIcon />
                </button>
              )}
            </>
          ) : null}
          <textarea
            ref={textareaRef}
            value={value}
            rows={1}
            onChange={(event) => {
              setValue(event.target.value)
              if (!editing) onTyping()
              if (draftKey) {
                try {
                  if (event.target.value)
                    localStorage.setItem(draftKey, event.target.value)
                  else localStorage.removeItem(draftKey)
                } catch {
                  // Drafts are best effort.
                }
              }
              resize()
            }}
            onKeyDown={handleKeyDown}
            placeholder={editing ? 'Edit your message…' : placeholder}
            aria-label={editing ? 'Edit message' : placeholder}
          />
          <button
            type="button"
            className="send-btn"
            onClick={() => void submit()}
            disabled={
              sending ||
              busy ||
              recording ||
              (value.trim().length === 0 && !pendingImage && !recorded)
            }
            aria-label={editing ? 'Save edit' : 'Send message'}
          >
            <SendIcon />
          </button>
        </div>

        <div className="composer-hint">
          <span className="hint-left">Enter to send · Shift + Enter for a new line</span>
          <span className="hint-right">Replies arrive live</span>
        </div>
      </div>
    </footer>
  )
}
