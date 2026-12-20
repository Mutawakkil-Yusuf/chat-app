import { memo } from 'react'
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
}

export const ConversationItem = memo(function ConversationItem({
  conversation,
  currentUserId,
  active,
  online,
  onSelect,
}: ConversationItemProps) {
  const isGroup = conversation.kind === 'group'
  const title = conversationTitle(conversation)
  const subtitle = conversationSubtitle(conversation, currentUserId)
  const unread = conversation.unread_count ?? 0

  return (
    <button
      type="button"
      role="listitem"
      onClick={() => onSelect(conversation.id)}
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
  )
})
