import { useState, type CSSProperties } from 'react'
import { cn } from 'cn'
import { getInitials } from '@/lib/format'
import { avatarWash } from '@/lib/avatar'

type UserAvatarProps = {
  id: string
  name: string | null | undefined
  avatarUrl?: string | null
  size?: number
  online?: boolean
  showPresence?: boolean
  className?: string
}

/**
 * Typographic monogram avatar on a deterministic editorial wash.
 * Purely decorative: the person's name is always presented alongside it.
 */
export function UserAvatar({
  id,
  name,
  avatarUrl,
  size = 40,
  online = false,
  showPresence = false,
  className,
}: UserAvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)

  const style = {
    width: size,
    height: size,
    '--avatar-size': `${size}px`,
  } as CSSProperties

  const showImage = Boolean(avatarUrl) && failedUrl !== avatarUrl

  return (
    <span
      className={cn('avatar', avatarWash(id), className)}
      style={style}
      aria-hidden="true"
    >
      {showImage ? (
        <img
          src={avatarUrl ?? undefined}
          alt=""
          className="avatar-img"
          loading="lazy"
          onError={() => setFailedUrl(avatarUrl ?? null)}
        />
      ) : (
        getInitials(name)
      )}
      {showPresence ? (
        <span
          className={cn('presence-dot', !online && 'is-offline')}
          title={online ? 'Online' : 'Offline'}
        />
      ) : null}
    </span>
  )
}
