import { memo, useRef, useState } from 'react'
import { cn } from 'cn'
import { UserAvatar } from '@/components/UserAvatar'
import { formatListTime, getInitials } from '@/lib/format'
import { conversationSubtitle, conversationTitle } from '@/lib/conversation'
import type { ConversationOverview } from '@/types/models'

type ConversationItemProps = {
  conversation: ConversationOverview
  currentUserId: string
  active: boolean
  online: boolean
  onSelect: (conversationId: string) => void
  onMarkRead?: (conversationId: string) => void
}

export const ConversationItem = memo(function ConversationItem({
  conversation,
  currentUserId,
  active,
  online,
  onSelect,
  onMarkRead,
}: ConversationItemProps) {
  const isGroup = conversation.kind === 'group'
  const title = conversationTitle(conversation)
  const subtitle = conversationSubtitle(conversation, currentUserId)
  const unread = conversation.unread_count ?? 0

  const [swiping, setSwiping] = useState(false)
  const buttonRef = useRef<HTMLButtonElement | null>(null)
  const touchRef = useRef<{ startX: number; startY: number; engaged: boolean } | null>(
    null,
  )
  const suppressClickRef = useRef(false)
  const markReadEnabled = unread > 0 && Boolean(onMarkRead)

  const resetTransform = () => {
    const el = buttonRef.current
    if (!el) return
    el.style.transition = 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)'
    el.style.transform = ''
    window.setTimeout(() => {
      if (buttonRef.current) buttonRef.current.style.transition = ''
    }, 220)
  }

  const onTouchStart = (event: React.TouchEvent<HTMLButtonElement>) => {
    if (!markReadEnabled) return
    const touch = event.touches[0]
    if (!touch) return
    touchRef.current = { startX: touch.clientX, startY: touch.clientY, engaged: false }
  }

  const onTouchMove = (event: React.TouchEvent<HTMLButtonElement>) => {
    const state = touchRef.current
    const el = buttonRef.current
    if (!state || !el) return
    const touch = event.touches[0]
    if (!touch) return
    const dx = touch.clientX - state.startX
    const dy = touch.clientY - state.startY
    if (!state.engaged) {
      if (dx < -10 && Math.abs(dx) > Math.abs(dy) * 1.4) {
        state.engaged = true
        suppressClickRef.current = true
        setSwiping(true)
      } else {
        return
      }
    }
    const shaped = dx >= -56 ? dx : -56 + (dx + 56) * 0.35
    el.style.transition = 'none'
    el.style.transform = `translateX(${Math.max(-88, shaped)}px)`
  }

  const finishSwipe = (
    event: React.TouchEvent<HTMLButtonElement>,
    cancelled: boolean,
  ) => {
    const state = touchRef.current
    if (state?.engaged) {
      const touch = event.changedTouches[0]
      const dx = touch && !cancelled ? touch.clientX - state.startX : 0
      if (!cancelled && dx < -64 && onMarkRead) {
        try {
          navigator.vibrate?.(10)
        } catch {
          // Haptics are a nice-to-have.
        }
        onMarkRead(conversation.id)
      }
      resetTransform()
      setSwiping(false)
    }
    touchRef.current = null
  }

  return (
    <div className={cn('conv-wrap', swiping && 'is-swiping')}>
      {markReadEnabled ? (
        <span className="conv-swipe-bg" aria-hidden="true">
          Mark read
        </span>
      ) : null}
      <button
        ref={buttonRef}
        type="button"
        role="listitem"
        onClick={() => {
          if (suppressClickRef.current) {
            suppressClickRef.current = false
            return
          }
          onSelect(conversation.id)
        }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={(event) => finishSwipe(event, false)}
        onTouchCancel={(event) => finishSwipe(event, true)}
        aria-current={active ? 'true' : undefined}
        aria-label={unread > 0 ? `${title}, ${unread} unread` : undefined}
        className={cn('conv', active && 'is-active', unread > 0 && 'is-unread')}
      >
        {isGroup ? (
          <span className="avatar avatar-slate conv-avatar" aria-hidden="true">
            {getInitials(title)}
          </span>
        ) : (
          <UserAvatar
            id={conversation.other_user_id ?? conversation.id}
            name={conversation.other_user_name}
            avatarUrl={conversation.other_user_avatar}
            size={42}
            online={online}
            showPresence={Boolean(conversation.other_user_id)}
            className="conv-avatar"
          />
        )}

        <span className="conv-body">
          <span className="conv-row">
            <span className="conv-name-wrap">
              <span className="conv-dot" aria-hidden="true" />
              <span className="conv-name">{title}</span>
            </span>
            {conversation.last_message_at ? (
              <span className="conv-time">
                {formatListTime(conversation.last_message_at)}
              </span>
            ) : null}
          </span>
          <span className="conv-row">
            <span className="conv-snippet">{subtitle}</span>
            {unread > 0 ? (
              <span className="unread">{unread > 99 ? '99+' : unread}</span>
            ) : null}
          </span>
        </span>
      </button>
    </div>
  )
})
