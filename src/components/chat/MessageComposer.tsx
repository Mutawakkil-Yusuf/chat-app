import { useEffect, useRef, useState } from 'react'
import type { MessageWithRelations } from '@/types/models'

type MessageComposerProps = {
  editing: MessageWithRelations | null
  replyingTo: MessageWithRelations | null
  sending: boolean
  placeholder?: string
  onSend: (body: string, replyToId: string | null) => Promise<boolean>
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

  const submit = async () => {
    const body = value.trim()
    if (!body || busy || sending) return

    setBusy(true)
    try {
      const ok = editing
        ? await onEditSubmit(body)
        : await onSend(body, replyingTo?.id ?? null)

      if (ok) {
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
    } catch {
      // Keep the draft in place; the parent surfaces the error.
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

        <div className="composer-box">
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
            disabled={sending || busy || value.trim().length === 0}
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
