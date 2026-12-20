import { Fragment, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { formatDayDivider } from '@/lib/format'
import { MessageItem } from './MessageItem'
import { TypingIndicator } from './TypingIndicator'
import type { MemberWithProfile, MessageWithRelations } from '@/types/models'
import type { TypingEntry } from '@/hooks/useTyping'

type MessageListProps = {
  messages: MessageWithRelations[]
  currentUserId: string
  members: MemberWithProfile[]
  typingUsers: TypingEntry[]
  loading: boolean
  hasNextPage: boolean
  isFetchingNextPage: boolean
  onLoadMore: () => void
  onReply: (message: MessageWithRelations) => void
  onEdit: (message: MessageWithRelations) => void
  onDelete: (message: MessageWithRelations) => void
  onToggleReaction: (messageId: string, emoji: string, active: boolean) => void
  onReport?: (message: MessageWithRelations) => void
  onBlockSender?: (message: MessageWithRelations) => void
}

const GROUP_WINDOW_MS = 5 * 60 * 1000

function sameDay(a: string, b: string) {
  return new Date(a).toDateString() === new Date(b).toDateString()
}

export function MessageList({
  messages,
  currentUserId,
  members,
  typingUsers,
  loading,
  hasNextPage,
  isFetchingNextPage,
  onLoadMore,
  onReply,
  onEdit,
  onDelete,
  onToggleReaction,
  onReport,
  onBlockSender,
}: MessageListProps) {
  const threadRef = useRef<HTMLDivElement | null>(null)
  const newestRef = useRef<string | null>(null)

  const items = useMemo(() => {
    return messages.map((message, index) => {
      const previous = messages[index - 1]
      const showDay = !previous || !sameDay(previous.created_at, message.created_at)
      const showHeader =
        !previous ||
        showDay ||
        previous.sender_id !== message.sender_id ||
        new Date(message.created_at).getTime() - new Date(previous.created_at).getTime() >
          GROUP_WINDOW_MS
      return { message, showDay, showHeader }
    })
  }, [messages])

  const newestId = messages.length > 0 ? messages[messages.length - 1].id : null

  const anchorRef = useRef<{
    firstId: string | null
    newestId: string | null
    height: number
  }>({
    firstId: null,
    newestId: null,
    height: 0,
  })

  // When older messages are prepended, keep the same messages under the
  // viewport instead of jumping to a new scroll position.
  useLayoutEffect(() => {
    const thread = threadRef.current
    if (!thread) return
    const firstId = items[0]?.message.id ?? null
    const prev = anchorRef.current
    const prepended =
      prev.firstId !== null &&
      firstId !== prev.firstId &&
      newestId !== null &&
      newestId === prev.newestId
    if (prepended) {
      const delta = thread.scrollHeight - prev.height
      if (delta > 0) thread.scrollTop += delta
    }
    anchorRef.current = { firstId, newestId, height: thread.scrollHeight }
  })

  useEffect(() => {
    const previous = newestRef.current
    newestRef.current = newestId
    if (!newestId || newestId === previous) return

    const scrollToBottom = () => {
      const thread = threadRef.current
      if (thread) thread.scrollTop = thread.scrollHeight
    }

    if (typeof requestAnimationFrame === 'function') {
      const frame = requestAnimationFrame(scrollToBottom)
      return () => cancelAnimationFrame(frame)
    }
    scrollToBottom()
  }, [newestId])

  return (
    <div className="thread" ref={threadRef}>
      <div className="thread-inner">
        {loading ? (
          <p className="thread-loading">Loading messages…</p>
        ) : messages.length === 0 ? (
          <p className="thread-empty">No messages yet. Say hello.</p>
        ) : (
          <>
            {hasNextPage ? (
              <div className="thread-more">
                <button
                  type="button"
                  className="load-more"
                  onClick={onLoadMore}
                  disabled={isFetchingNextPage}
                >
                  {isFetchingNextPage
                    ? 'Loading earlier messages…'
                    : 'Load earlier messages'}
                </button>
              </div>
            ) : null}

            {items.map(({ message, showDay, showHeader }) => (
              <Fragment key={message.id}>
                {showDay ? (
                  <div className="day-rule">
                    <span>{formatDayDivider(message.created_at)}</span>
                  </div>
                ) : null}
                <MessageItem
                  message={message}
                  currentUserId={currentUserId}
                  members={members}
                  showHeader={showHeader}
                  onReply={onReply}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  onToggleReaction={onToggleReaction}
                  onReport={onReport}
                  onBlockSender={onBlockSender}
                />
              </Fragment>
            ))}
          </>
        )}

        <TypingIndicator users={typingUsers} members={members} />
      </div>
    </div>
  )
}
