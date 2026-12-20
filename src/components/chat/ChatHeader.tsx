import { useEffect, useRef, useState } from 'react'
import { cn } from 'cn'
import { UserAvatar } from '@/components/UserAvatar'
import { conversationPresenceId, conversationTitle } from '@/lib/conversation'
import { formatLastSeen, getInitials } from '@/lib/format'
import type { ConversationOverview, MemberWithProfile } from '@/types/models'
import type { TypingEntry } from '@/hooks/useTyping'
import { toast } from 'sonner'
import { useBlockUser, useMyBlocks, useUnblockUser } from '@/hooks/useSafety'

type ChatHeaderProps = {
  conversation: ConversationOverview
  members: MemberWithProfile[]
  currentUserId: string
  onlineUserIds: Set<string>
  typingUsers: TypingEntry[]
  messageCount: number
  onBack: () => void
}

const BackIcon = () => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M13 8H3M7 4 3 8l4 4" />
  </svg>
)

const InfoIcon = () => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <circle cx="8" cy="8" r="6.2" />
    <path d="M8 7.4v3.4" />
    <circle cx="8" cy="5.1" r="0.75" fill="currentColor" stroke="none" />
  </svg>
)

function typingLabel(typingUsers: TypingEntry[]) {
  if (typingUsers.length === 1) return `${typingUsers[0].displayName} is typing`
  if (typingUsers.length === 2) {
    return `${typingUsers[0].displayName} and ${typingUsers[1].displayName} are typing`
  }
  return 'Several people are typing'
}

export function ChatHeader({
  conversation,
  members,
  currentUserId,
  onlineUserIds,
  typingUsers,
  messageCount,
  onBack,
}: ChatHeaderProps) {
  const [detailsOpen, setDetailsOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const triggerRef = useRef<HTMLButtonElement | null>(null)

  const { data: myBlocks } = useMyBlocks(currentUserId)
  const blockUser = useBlockUser(currentUserId)
  const unblockUser = useUnblockUser(currentUserId)

  useEffect(() => {
    if (!detailsOpen) return
    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setDetailsOpen(false)
      }
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDetailsOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [detailsOpen])

  const otherPersonId = conversation.other_user_id
  const iBlockedOther = Boolean(
    otherPersonId && myBlocks?.some((block) => block.blocked_id === otherPersonId),
  )

  const toggleBlockOther = () => {
    if (!otherPersonId) return
    if (iBlockedOther) {
      unblockUser.mutate(otherPersonId, {
        onError: (error) =>
          toast.error(error instanceof Error ? error.message : 'Failed to unblock'),
        onSuccess: () => toast.success('Unblocked'),
      })
      return
    }
    if (
      !window.confirm(
        `Block ${conversationTitle(conversation)}? You will not see their messages, and they cannot message you.`,
      )
    ) {
      return
    }
    blockUser.mutate(otherPersonId, {
      onError: (error) =>
        toast.error(error instanceof Error ? error.message : 'Failed to block'),
      onSuccess: () => toast.success('Blocked'),
    })
  }

  const isGroup = conversation.kind === 'group'
  const title = conversationTitle(conversation)
  const otherId = conversation.other_user_id
  const otherOnline = otherId
    ? onlineUserIds.has(otherId)
    : onlineUserIds.has(conversationPresenceId(conversation))

  const isTyping = typingUsers.length > 0
  const onlineMembers = members.filter((member) =>
    onlineUserIds.has(member.user_id),
  ).length
  const lastSeen = formatLastSeen(conversation.other_user_last_seen)
  const lastSeenDetail = otherOnline ? 'here now' : lastSeen.replace(/^Last seen\s+/i, '')

  return (
    <header className="room-head">
      <button
        type="button"
        className="icon-btn back-btn"
        onClick={onBack}
        aria-label="Back to conversations"
      >
        <BackIcon />
      </button>

      {isGroup ? (
        <span className="avatar avatar-slate room-avatar" aria-hidden="true">
          {getInitials(title)}
        </span>
      ) : (
        <UserAvatar
          id={otherId ?? conversation.id}
          name={conversation.other_user_name}
          avatarUrl={conversation.other_user_avatar}
          size={40}
          online={otherOnline}
          showPresence={Boolean(otherId)}
          className="room-avatar"
        />
      )}

      <div className="room-id">
        <h1 className="room-name">{title}</h1>
        <p className={cn('room-status', isTyping && 'is-typing')} aria-live="polite">
          {isTyping ? (
            <>
              <span className="typing-dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>{' '}
              {typingLabel(typingUsers)}
            </>
          ) : isGroup ? (
            `${onlineMembers} online`
          ) : otherOnline ? (
            <>
              <span className="status-dot" aria-hidden="true" />
              Online now
            </>
          ) : (
            <>
              <span className="status-dot is-offline" aria-hidden="true" />
              {lastSeen}
            </>
          )}
        </p>
      </div>

      <div className="room-actions">
        <div className="details-menu" ref={menuRef}>
          <button
            ref={triggerRef}
            type="button"
            className="icon-btn"
            aria-label="Conversation details"
            aria-haspopup="dialog"
            aria-expanded={detailsOpen}
            aria-controls="detailsPanel"
            onClick={() => setDetailsOpen((value) => !value)}
          >
            <InfoIcon />
          </button>

          {detailsOpen ? (
            <div
              className="details-panel"
              id="detailsPanel"
              role="dialog"
              aria-label="Conversation details"
            >
              <p className="details-title">{title}</p>
              <p className="details-sub">
                {isGroup
                  ? `${members.length} member${members.length === 1 ? '' : 's'}`
                  : 'Direct conversation'}
              </p>
              <hr />
              <div className="details-row">
                <span>Status</span>
                <span>
                  {isGroup
                    ? `${onlineMembers} online`
                    : otherOnline
                      ? 'online'
                      : 'offline'}
                </span>
              </div>
              <div className="details-row">
                <span>Last seen</span>
                <span>{isGroup ? 'Per member' : lastSeenDetail}</span>
              </div>
              <div className="details-row">
                <span>Messages</span>
                <span>{messageCount}</span>
              </div>
              {!isGroup && otherPersonId ? (
                <div className="details-row">
                  <span>Person</span>
                  <button
                    type="button"
                    className="text-sm font-medium underline underline-offset-4"
                    onClick={toggleBlockOther}
                  >
                    {iBlockedOther ? 'Unblock' : 'Block'} {title}
                  </button>
                </div>
              ) : null}

              {isGroup ? (
                <div className="details-members">
                  {members.map((member) => {
                    const profile = member.profile
                    const online = onlineUserIds.has(member.user_id)
                    const name = profile?.display_name ?? 'Unknown'
                    return (
                      <div key={member.user_id} className="details-member">
                        <UserAvatar
                          id={member.user_id}
                          name={name}
                          avatarUrl={profile?.avatar_url}
                          size={24}
                        />
                        <span className="details-member-name">
                          {name}
                          {member.user_id === currentUserId ? ' (you)' : ''}
                        </span>
                        {member.role === 'owner' ? (
                          <span className="details-member-role">owner</span>
                        ) : null}
                        <span
                          className={cn('details-member-dot', !online && 'is-offline')}
                          title={online ? 'Online' : 'Offline'}
                          aria-hidden="true"
                        />
                      </div>
                    )
                  })}
                </div>
              ) : null}

              <p className="details-note">
                {isGroup
                  ? 'Everyone here sees messages, presence and typing as they happen.'
                  : 'Messages, presence and typing update live in this room.'}
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </header>
  )
}
