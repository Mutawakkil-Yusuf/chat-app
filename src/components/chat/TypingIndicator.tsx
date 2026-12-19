import { UserAvatar } from '@/components/UserAvatar'
import type { MemberWithProfile } from '@/types/models'
import type { TypingEntry } from '@/hooks/useTyping'

type TypingIndicatorProps = {
  users: TypingEntry[]
  members: MemberWithProfile[]
}

function typingLabel(users: TypingEntry[]) {
  if (users.length === 1) return `${users[0].displayName} is typing`
  if (users.length === 2) {
    return `${users[0].displayName} and ${users[1].displayName} are typing`
  }
  return 'Several people are typing'
}

export function TypingIndicator({ users, members }: TypingIndicatorProps) {
  if (users.length === 0) return null

  const lead = users[0]
  const leadMember = members.find((member) => member.user_id === lead.userId)
  const leadProfile = leadMember?.profile
  const leadName = leadProfile?.display_name ?? lead.displayName

  return (
    <div className="typing-row" aria-hidden="true">
      <UserAvatar
        id={lead.userId}
        name={leadName}
        avatarUrl={leadProfile?.avatar_url}
        size={36}
      />
      <span className="typing-copy">
        <span className="typing-dots">
          <span />
          <span />
          <span />
        </span>
        {typingLabel(users)}
      </span>
    </div>
  )
}
