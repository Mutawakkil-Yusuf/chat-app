import { memo, useMemo } from 'react'
import { cn } from 'cn'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { UserAvatar } from '@/components/UserAvatar'
import { formatMessageTime } from '@/lib/format'
import { ReactionPicker } from './ReactionPicker'
import type { MemberWithProfile, MessageWithRelations } from '@/types/models'

type MessageItemProps = {
  message: MessageWithRelations
  currentUserId: string
  members: MemberWithProfile[]
  showHeader: boolean
  onReply: (message: MessageWithRelations) => void
  onEdit: (message: MessageWithRelations) => void
  onDelete: (message: MessageWithRelations) => void
  onToggleReaction: (messageId: string, emoji: string, active: boolean) => void
  onReport?: (message: MessageWithRelations) => void
  onBlockSender?: (message: MessageWithRelations) => void
}

const HeartIcon = () => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M8 13.2S2.4 9.9 2.4 5.8a2.9 2.9 0 0 1 5.6-1 2.9 2.9 0 0 1 5.6 1c0 4.1-5.6 7.4-5.6 7.4Z" />
  </svg>
)

const ReplyIcon = () => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M6.2 3.2 2.4 7l3.8 3.8" />
    <path d="M2.6 7h6.1a4.4 4.4 0 0 1 4.4 4.4v1.2" />
  </svg>
)

const MoreIcon = () => (
  <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
    <circle cx="3.2" cy="8" r="1.2" />
    <circle cx="8" cy="8" r="1.2" />
    <circle cx="12.8" cy="8" r="1.2" />
  </svg>
)

const CheckIcon = () => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M1.6 8.7 4.5 11.6 9.6 5.4" />
    <path d="M7.6 11 8.8 12.2 14.4 5.8" opacity="0.55" />
  </svg>
)

export const MessageItem = memo(function MessageItem({
  message,
  currentUserId,
  members,
  showHeader,
  onReply,
  onEdit,
  onDelete,
  onToggleReaction,
  onReport,
  onBlockSender,
}: MessageItemProps) {
  const isOwn = message.sender_id === currentUserId
  const sender = message.sender
  const senderName = sender?.display_name ?? 'Unknown'
  const senderId = sender?.id ?? message.sender_id

  const groupedReactions = useMemo(() => {
    const map = new Map<string, { count: number; mine: boolean }>()
    for (const reaction of message.message_reactions) {
      const entry = map.get(reaction.emoji) ?? { count: 0, mine: false }
      entry.count += 1
      if (reaction.user_id === currentUserId) entry.mine = true
      map.set(reaction.emoji, entry)
    }
    return Array.from(map.entries())
  }, [message.message_reactions, currentUserId])

  const isSeen = useMemo(() => {
    const others = members.filter((member) => member.user_id !== currentUserId)
    if (others.length === 0) return false
    const sentAt = new Date(message.created_at).getTime()
    return others.every(
      (member) =>
        member.last_read_at !== null && new Date(member.last_read_at).getTime() >= sentAt,
    )
  }, [members, currentUserId, message.created_at])

  const replySenderName = useMemo(() => {
    if (!message.reply_to) return null
    if (message.reply_to.sender_id === currentUserId) return 'You'
    const member = members.find((m) => m.user_id === message.reply_to?.sender_id)
    return member?.profile?.display_name ?? 'Unknown'
  }, [message.reply_to, members, currentUserId])

  const toggleEmoji = (emoji: string) => {
    const mine = message.message_reactions.some(
      (reaction) => reaction.user_id === currentUserId && reaction.emoji === emoji,
    )
    onToggleReaction(message.id, emoji, mine)
  }

  const stamps =
    groupedReactions.length > 0 ? (
      <div className="stamp-row">
        {groupedReactions.map(([emoji, { count, mine }]) => (
          <button
            key={emoji}
            type="button"
            className="stamp"
            aria-pressed={mine}
            aria-label={`${emoji} ${count}`}
            onClick={() => toggleEmoji(emoji)}
          >
            <span className="stamp-emoji" aria-hidden="true">
              {emoji}
            </span>
            <span>{count}</span>
          </button>
        ))}
      </div>
    ) : null

  const actions = (
    <div className="m-actions">
      <ReactionPicker onPick={toggleEmoji} align={isOwn ? 'end' : 'start'}>
        <button
          type="button"
          className="m-action"
          aria-label="Add reaction"
          title="React"
        >
          <HeartIcon />
        </button>
      </ReactionPicker>

      <button
        type="button"
        className="m-action"
        aria-label="Reply to this message"
        title="Reply"
        onClick={() => onReply(message)}
      >
        <ReplyIcon />
      </button>

      {isOwn ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="m-action"
              aria-label="More actions"
              title="More"
            >
              <MoreIcon />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="menu-paper">
            <DropdownMenuItem onClick={() => onEdit(message)}>Edit</DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={() => onDelete(message)}>
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : onReport || onBlockSender ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="m-action"
              aria-label="More actions"
              title="More"
            >
              <MoreIcon />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="menu-paper">
            {onReport ? (
              <DropdownMenuItem onClick={() => onReport(message)}>
                Report message
              </DropdownMenuItem>
            ) : null}
            {onBlockSender ? (
              <DropdownMenuItem
                variant="destructive"
                onClick={() => onBlockSender(message)}
              >
                Block {senderName}
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  )

  if (isOwn) {
    return (
      <article className="m-out">
        <div className="m-out-bubble">
          {actions}
          {message.reply_to ? (
            <p className="reply-quote">
              <span className="q-name">{replySenderName ?? 'Replying'}</span>
              <span className="q-text">{message.reply_to.body}</span>
            </p>
          ) : null}
          <div className="ink-card">
            {message.body}
            {message.edited_at ? <span className="edited">(edited)</span> : null}
          </div>
        </div>

        <div className="m-meta">
          <span>{formatMessageTime(message.created_at)}</span>
          <span aria-hidden="true">·</span>
          <span className={cn('seen', !isSeen && 'is-delivered')}>
            <CheckIcon />
            <span>{isSeen ? 'Seen' : 'Delivered'}</span>
          </span>
        </div>

        {stamps}
      </article>
    )
  }

  return (
    <article className="m-in">
      {showHeader ? (
        <UserAvatar
          id={senderId}
          name={senderName}
          avatarUrl={sender?.avatar_url}
          size={36}
        />
      ) : (
        <span className="m-avatar-spacer" aria-hidden="true" />
      )}

      <div className="m-in-body">
        {showHeader ? (
          <div className="m-head">
            <span className="m-name">{senderName}</span>
            <span className="m-time">{formatMessageTime(message.created_at)}</span>
          </div>
        ) : null}

        {message.reply_to ? (
          <p className="reply-quote">
            <span className="q-name">{replySenderName ?? 'Replying'}</span>
            <span className="q-text">{message.reply_to.body}</span>
          </p>
        ) : null}

        <p className="m-text">
          {message.body}
          {message.edited_at ? <span className="edited">(edited)</span> : null}
        </p>

        {stamps}
      </div>

      {actions}
    </article>
  )
})
