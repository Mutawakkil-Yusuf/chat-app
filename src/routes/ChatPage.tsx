import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Sidebar } from '@/components/chat/Sidebar'
import { ChatWindow } from '@/components/chat/ChatWindow'
import { NewConversationDialog } from '@/components/chat/NewConversationDialog'
import { ProfileDialog } from '@/components/profile/ProfileDialog'
import { useAuth } from '@/providers/auth-context'
import { useConversations, useMarkConversationRead } from '@/hooks/useConversations'
import { useProfile, usePresenceHeartbeat } from '@/hooks/useProfile'
import { useOnlineUsers } from '@/hooks/useOnlineUsers'
import { useQueryClient } from '@tanstack/react-query'
import { queryKeys } from '@/lib/query-keys'
import { flushOutbox } from '@/lib/outbox'
import { playSound } from '@/lib/sounds'
import { conversationTitle } from '@/lib/conversation'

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

function EmptyRoom({
  onBack,
  onNewConversation,
}: {
  onBack: () => void
  onNewConversation: () => void
}) {
  return (
    <div className="room-empty">
      <button
        type="button"
        className="icon-btn back-btn"
        onClick={onBack}
        aria-label="Back to conversations"
      >
        <BackIcon />
      </button>
      <h1 className="room-empty-title">
        Pick up a <em>thread.</em>
      </h1>
      <p className="room-empty-copy">
        Choose a conversation from the inbox, or start a new one to begin chatting.
      </p>
      <button type="button" className="btn btn-ink" onClick={onNewConversation}>
        New conversation
      </button>
    </div>
  )
}

export function ChatPage() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const { conversationId } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const [newOpen, setNewOpen] = useState(() => searchParams.get('new') === '1')
  const [profileOpen, setProfileOpen] = useState(false)

  const userId = user?.id ?? ''
  const { data: profile = null } = useProfile(userId || undefined)
  const conversationsQuery = useConversations(userId || undefined)
  const onlineUserIds = useOnlineUsers(userId || undefined)
  usePresenceHeartbeat(userId || undefined)

  const conversations = useMemo(
    () => conversationsQuery.data ?? [],
    [conversationsQuery.data],
  )
  const selected = conversations.find((c) => c.id === conversationId) ?? null
  const displayName = profile?.display_name ?? user?.email ?? 'Someone'

  const prevUnreadRef = useRef<number | null>(null)

  // Unread total (excluding the open conversation) drives the tab title
  // and the installed-app badge, like native messengers.
  useEffect(() => {
    const total = conversations.reduce(
      (sum, c) => sum + (c.id === conversationId ? 0 : Number(c.unread_count ?? 0)),
      0,
    )
    if (
      prevUnreadRef.current !== null &&
      total > prevUnreadRef.current &&
      !document.hidden
    ) {
      playSound('received')
    }
    prevUnreadRef.current = total
    document.title = total > 0 ? `(${total}) 2gist: Come gist.` : '2gist: Come gist.'
    const badge = navigator as unknown as {
      setAppBadge?: (count: number) => Promise<void>
      clearAppBadge?: () => Promise<void>
    }
    if (total > 0) {
      void badge.setAppBadge?.(total)?.catch(() => undefined)
    } else {
      void badge.clearAppBadge?.()?.catch(() => undefined)
    }
  }, [conversations, conversationId])

  useEffect(() => {
    return () => {
      document.title = '2gist: Come gist.'
      const badge = navigator as unknown as {
        clearAppBadge?: () => Promise<void>
      }
      void badge.clearAppBadge?.()?.catch(() => undefined)
    }
  }, [])

  const handleSelect = useCallback((id: string) => navigate(`/chats/${id}`), [navigate])
  const handleBack = useCallback(() => navigate('/chats'), [navigate])

  const markConversationRead = useMarkConversationRead(userId || undefined)
  const handleMarkRead = useCallback(
    (id: string) => {
      markConversationRead.mutate(id)
    },
    [markConversationRead],
  )

  const handleSignOut = async () => {
    await signOut()
    navigate('/')
  }

  // App-shortcut deep link: /chats?new=1 opens the dialog on first load
  // (see the useState initializer); here we just clear the param.
  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, setSearchParams])

  // Flush offline-queued messages on load and whenever connectivity returns.
  const queryClient = useQueryClient()
  useEffect(() => {
    if (!userId) return
    let cancelled = false
    const flush = async () => {
      const delivered = await flushOutbox()
      if (cancelled || delivered.length === 0) return
      for (const cid of delivered) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.messages(cid) })
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.conversations(userId) })
    }
    void flush()
    window.addEventListener('online', flush)
    return () => {
      cancelled = true
      window.removeEventListener('online', flush)
    }
  }, [userId, queryClient])

  const handleCreated = (id: string) => {
    setNewOpen(false)
    navigate(`/chats/${id}`)
  }

  return (
    <div className="app-body app-shell">
      <div className="app" id="app" data-view={selected ? 'chat' : 'list'}>
        <Sidebar
          profile={profile}
          currentUserId={userId}
          conversations={conversations}
          activeId={conversationId ?? null}
          onlineUserIds={onlineUserIds}
          loading={conversationsQuery.isLoading}
          onSelect={handleSelect}
          onMarkRead={handleMarkRead}
          onNewConversation={() => setNewOpen(true)}
          onOpenProfile={() => setProfileOpen(true)}
          onSignOut={handleSignOut}
        />

        <main
          className="room"
          aria-label={
            selected ? `Conversation with ${conversationTitle(selected)}` : 'Conversation'
          }
        >
          {selected ? (
            <ChatWindow
              key={selected.id}
              conversation={selected}
              currentUserId={userId}
              currentUserDisplayName={displayName}
              onlineUserIds={onlineUserIds}
              onBack={handleBack}
            />
          ) : (
            <EmptyRoom onBack={handleBack} onNewConversation={() => setNewOpen(true)} />
          )}
        </main>

        {userId ? (
          <NewConversationDialog
            open={newOpen}
            onOpenChange={setNewOpen}
            currentUserId={userId}
            onCreated={handleCreated}
          />
        ) : null}

        {userId && profile ? (
          <ProfileDialog
            open={profileOpen}
            onOpenChange={setProfileOpen}
            userId={userId}
            profile={profile}
          />
        ) : null}
      </div>
    </div>
  )
}
