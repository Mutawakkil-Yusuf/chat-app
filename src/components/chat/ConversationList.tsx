import { Skeleton } from '@/components/ui/skeleton'
import { ConversationItem } from './ConversationItem'
import { conversationPresenceId, conversationTitle } from '@/lib/conversation'
import type { ConversationOverview } from '@/types/models'

type ConversationListProps = {
  conversations: ConversationOverview[]
  currentUserId: string
  activeId: string | null
  onlineUserIds: Set<string>
  filter: string
  loading: boolean
  onSelect: (conversationId: string) => void
  onMarkRead?: (conversationId: string) => void
}

export function ConversationList({
  conversations,
  currentUserId,
  activeId,
  onlineUserIds,
  filter,
  loading,
  onSelect,
  onMarkRead,
}: ConversationListProps) {
  if (loading) {
    return (
      <>
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="conv conv-skeleton" aria-hidden="true">
            <Skeleton className="sk-avatar" />
            <span className="sk-lines">
              <Skeleton className="sk-line is-short" />
              <Skeleton className="sk-line is-long" />
            </span>
          </div>
        ))}
      </>
    )
  }

  const clean = filter.trim().toLowerCase()
  const filtered = clean
    ? conversations.filter((conversation) => {
        const haystack = `${conversationTitle(conversation)} ${conversation.last_message_body ?? ''}`
        return haystack.toLowerCase().includes(clean)
      })
    : conversations

  if (filtered.length === 0) {
    return (
      <p className="conv-empty">
        {conversations.length === 0
          ? 'No conversations yet. Start one to begin chatting.'
          : 'No conversations match your search.'}
      </p>
    )
  }

  return (
    <>
      {filtered.map((conversation) => (
        <ConversationItem
          key={conversation.id}
          conversation={conversation}
          currentUserId={currentUserId}
          active={conversation.id === activeId}
          online={onlineUserIds.has(conversationPresenceId(conversation))}
          onSelect={onSelect}
          onMarkRead={onMarkRead}
        />
      ))}
    </>
  )
}
