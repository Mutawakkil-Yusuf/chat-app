import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2, LogOut, UserRound } from 'lucide-react'
import { cn } from 'cn'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ThemeToggle } from '@/components/theme/ThemeToggle'
import { Logo } from '@/components/brand/Logo'
import { ConversationList } from './ConversationList'
import { useMessageSearch } from '@/hooks/useSearch'
import { formatListTime, getInitials } from '@/lib/format'
import { avatarWash } from '@/lib/avatar'
import type { ConversationOverview, Profile } from '@/types/models'

type SidebarProps = {
  profile: Profile | null
  currentUserId: string
  conversations: ConversationOverview[]
  activeId: string | null
  onlineUserIds: Set<string>
  loading: boolean
  onSelect: (conversationId: string) => void
  onMarkRead?: (conversationId: string) => void
  onNewConversation: () => void
  onOpenProfile: () => void
  onSignOut: () => void
}

const SearchIcon = () => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <circle cx="7" cy="7" r="4.4" />
    <path d="m10.4 10.4 3.1 3.1" />
  </svg>
)

const PlusIcon = () => (
  <svg
    viewBox="0 0 16 16"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <path d="M8 3v10M3 8h10" />
  </svg>
)

export function Sidebar({
  profile,
  currentUserId,
  conversations,
  activeId,
  onlineUserIds,
  loading,
  onSelect,
  onMarkRead,
  onNewConversation,
  onOpenProfile,
  onSignOut,
}: SidebarProps) {
  const [search, setSearch] = useState('')
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null)
  const messageSearch = useMessageSearch(search, search.trim().length >= 2)
  const isSearching = search.trim().length >= 2
  const conversationCount = conversations.length
  const accountName = profile?.display_name ?? 'You'
  const messageResults = messageSearch.data ?? []
  const totalUnread = conversations.reduce(
    (sum, c) => sum + Number(c.unread_count ?? 0),
    0,
  )

  return (
    <aside className="inbox" aria-label="Conversations">
      <div className="inbox-head">
        <Link to="/" className="brand" aria-label="2gist home">
          <Logo />
        </Link>

        <div className="inbox-head-actions">
          <ThemeToggle />
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className={cn('account-btn', avatarWash(currentUserId))}
                aria-label={`Account: ${accountName}`}
              >
                {profile?.avatar_url && failedAvatarUrl !== profile.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt=""
                    onError={() => setFailedAvatarUrl(profile.avatar_url)}
                  />
                ) : (
                  getInitials(accountName)
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="menu-paper w-52">
              <DropdownMenuLabel>
                <p className="truncate text-sm font-medium">
                  {profile?.display_name ?? 'You'}
                </p>
                <p className="truncate text-xs font-normal text-muted-foreground">
                  {profile?.username ? `@${profile.username}` : 'No handle yet'}
                </p>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={onOpenProfile}>
                <UserRound className="size-4" /> Edit profile
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onClick={onSignOut}>
                <LogOut className="size-4" /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="inbox-tools">
        <label className="search-field">
          <SearchIcon />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search conversations…"
            aria-label="Search conversations and messages"
            autoComplete="off"
          />
          {messageSearch.isFetching ? (
            <Loader2 className="search-spin" aria-hidden="true" />
          ) : null}
        </label>

        <button type="button" className="btn btn-ink btn-new" onClick={onNewConversation}>
          <PlusIcon />
          New conversation
        </button>
      </div>

      <div className="inbox-label">
        <span>
          inbox · {conversationCount} conversation{conversationCount === 1 ? '' : 's'}
        </span>
        <span>{totalUnread > 0 ? `${totalUnread} unread` : 'realtime'}</span>
      </div>

      <div
        className="conv-list"
        role="list"
        aria-label="Conversations"
        aria-busy={loading || undefined}
      >
        <ConversationList
          conversations={conversations}
          currentUserId={currentUserId}
          activeId={activeId}
          onlineUserIds={onlineUserIds}
          filter={isSearching ? search : ''}
          loading={loading}
          onSelect={onSelect}
          onMarkRead={onMarkRead}
        />

        {isSearching && messageResults.length > 0 ? (
          <div className="msg-results">
            <p className="msg-results-label">messages</p>
            {messageResults.map((result) => (
              <button
                key={result.id}
                type="button"
                onClick={() => onSelect(result.conversation_id)}
                className="msg-result"
              >
                <span className="msg-result-top">
                  <span className="msg-result-name">
                    {result.sender?.display_name ?? 'Unknown'}
                  </span>
                  <span className="msg-result-time">
                    {formatListTime(result.created_at)}
                  </span>
                </span>
                <span className="msg-result-body">{result.body}</span>
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="inbox-foot">
        <span>{profile?.username ? `you · @${profile.username}` : 'you'}</span>
        <span>
          {conversationCount} conversation{conversationCount === 1 ? '' : 's'}
        </span>
      </div>
    </aside>
  )
}
