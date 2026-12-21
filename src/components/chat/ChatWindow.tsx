import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { ChatHeader } from './ChatHeader'
import { MessageList } from './MessageList'
import { MessageComposer } from './MessageComposer'
import { useMembers } from '@/hooks/useMembers'
import {
  useMessages,
  useDeleteMessage,
  useEditMessage,
  useSendMessage,
  useToggleReaction,
} from '@/hooks/useMessages'
import { useMarkConversationRead } from '@/hooks/useConversations'
import { useTyping } from '@/hooks/useTyping'
import { useBlockUser } from '@/hooks/useSafety'
import { playSound } from '@/lib/sounds'
import { ReportDialog } from './ReportDialog'
import { conversationTitle } from '@/lib/conversation'
import type { ConversationOverview, MessageWithRelations } from '@/types/models'

type ChatWindowProps = {
  conversation: ConversationOverview
  currentUserId: string
  currentUserDisplayName: string
  onlineUserIds: Set<string>
  onBack: () => void
}

export function ChatWindow({
  conversation,
  currentUserId,
  currentUserDisplayName,
  onlineUserIds,
  onBack,
}: ChatWindowProps) {
  const [replyingTo, setReplyingTo] = useState<MessageWithRelations | null>(null)
  const [editing, setEditing] = useState<MessageWithRelations | null>(null)
  const [reporting, setReporting] = useState<MessageWithRelations | null>(null)

  const { data: members = [] } = useMembers(conversation.id)
  const messagesQuery = useMessages(conversation.id)
  const { typingUsers, sendTyping } = useTyping(conversation.id, currentUserId)

  const sendMessage = useSendMessage(currentUserId)
  const editMessage = useEditMessage(currentUserId)
  const deleteMessage = useDeleteMessage(currentUserId)
  const toggleReaction = useToggleReaction(currentUserId)
  const blockUser = useBlockUser(currentUserId)
  const markRead = useMarkConversationRead(currentUserId)

  const messages = useMemo(() => {
    const pages = messagesQuery.data?.pages ?? []
    return pages
      .slice()
      .reverse()
      .flatMap((page) => page.slice().reverse())
  }, [messagesQuery.data])

  useEffect(() => {
    markRead.mutate(conversation.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation.id, messages.length])

  const prevReactionRef = useRef<{ count: number; ready: boolean }>({
    count: 0,
    ready: false,
  })
  useEffect(() => {
    const count = messages.reduce(
      (sum, m) =>
        sum + m.message_reactions.filter((r) => r.user_id !== currentUserId).length,
      0,
    )
    const prev = prevReactionRef.current
    if (!prev.ready) {
      if (messages.length > 0) {
        prev.count = count
        prev.ready = true
      }
      return
    }
    if (count > prev.count) playSound('reaction')
    prev.count = count
  }, [messages, currentUserId])

  const handleSend = async (body: string, replyToId: string | null) => {
    try {
      await sendMessage.mutateAsync({
        conversationId: conversation.id,
        body,
        replyToId,
      })
      setReplyingTo(null)
      return true
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to send')
      return false
    }
  }

  const handleEditSubmit = async (body: string) => {
    if (!editing) return false
    try {
      await editMessage.mutateAsync({
        messageId: editing.id,
        body,
        conversationId: conversation.id,
      })
      setEditing(null)
      return true
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to edit message')
      return false
    }
  }

  const handleDelete = useCallback(
    (message: MessageWithRelations) => {
      if (!window.confirm('Delete this message?')) return
      deleteMessage.mutate(
        { messageId: message.id, conversationId: conversation.id },
        {
          onError: () => toast.error('Failed to delete message'),
          onSuccess: () => {
            toast.success('Message deleted')
            setEditing((current) => (current?.id === message.id ? null : current))
            setReplyingTo((current) => (current?.id === message.id ? null : current))
          },
        },
      )
    },
    [deleteMessage, conversation.id],
  )

  const handleToggleReaction = useCallback(
    (messageId: string, emoji: string, active: boolean) => {
      toggleReaction.mutate(
        { messageId, emoji, active, conversationId: conversation.id },
        {
          onError: (error) =>
            toast.error(
              error instanceof Error ? error.message : 'Failed to update reaction',
            ),
        },
      )
    },
    [toggleReaction, conversation.id],
  )

  const handleBlockSender = useCallback(
    (message: MessageWithRelations) => {
      const name = message.sender?.display_name ?? 'them'
      if (
        !window.confirm(
          `Block ${name}? You will not see their messages, and they cannot message you.`,
        )
      ) {
        return
      }
      blockUser.mutate(message.sender_id, {
        onError: (error) =>
          toast.error(error instanceof Error ? error.message : 'Failed to block'),
        onSuccess: () => toast.success('Blocked'),
      })
    },
    [blockUser],
  )

  const handleReply = useCallback((message: MessageWithRelations) => {
    setEditing(null)
    setReplyingTo(message)
  }, [])

  const handleEditOpen = useCallback((message: MessageWithRelations) => {
    setReplyingTo(null)
    setEditing(message)
  }, [])

  const handleReportOpen = useCallback((message: MessageWithRelations) => {
    setReporting(message)
  }, [])

  const replySenderName = replyingTo
    ? replyingTo.sender_id === currentUserId
      ? 'You'
      : (members.find((m) => m.user_id === replyingTo.sender_id)?.profile?.display_name ??
        'Unknown')
    : undefined

  const isGroup = conversation.kind === 'group'
  const title = conversationTitle(conversation)

  return (
    <>
      <ChatHeader
        conversation={conversation}
        members={members}
        currentUserId={currentUserId}
        onlineUserIds={onlineUserIds}
        typingUsers={typingUsers}
        messageCount={messages.length}
        onBack={onBack}
      />

      <MessageList
        messages={messages}
        currentUserId={currentUserId}
        members={members}
        typingUsers={typingUsers}
        loading={messagesQuery.isLoading}
        hasNextPage={Boolean(messagesQuery.hasNextPage)}
        isFetchingNextPage={messagesQuery.isFetchingNextPage}
        onLoadMore={() => void messagesQuery.fetchNextPage()}
        onReply={handleReply}
        onEdit={handleEditOpen}
        onDelete={handleDelete}
        onToggleReaction={handleToggleReaction}
        onReport={handleReportOpen}
        onBlockSender={handleBlockSender}
      />

      <MessageComposer
        key={editing?.id ?? 'composer'}
        editing={editing}
        replyingTo={replyingTo}
        conversationId={conversation.id}
        sending={sendMessage.isPending || editMessage.isPending}
        placeholder={isGroup ? 'Write to the group…' : `Write to ${title}…`}
        onSend={handleSend}
        onEditSubmit={handleEditSubmit}
        onCancelEdit={() => setEditing(null)}
        onCancelReply={() => setReplyingTo(null)}
        onTyping={() => sendTyping(currentUserDisplayName)}
        replySenderName={replySenderName}
      />

      <ReportDialog
        message={reporting}
        onOpenChange={(open) => {
          if (!open) setReporting(null)
        }}
      />
    </>
  )
}
