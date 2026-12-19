import { cn } from 'cn'

type LogoMarkProps = {
  className?: string
  decorative?: boolean
}

export function LogoMark({ className, decorative = false }: LogoMarkProps) {
  return (
    <svg
      viewBox="0 0 36 36"
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : '2gist'}
      className={cn('brand-mark', className)}
    >
      <rect
        x="2"
        y="2"
        width="32"
        height="32"
        rx="9"
        fill="var(--accent-solid)"
        stroke="var(--ink)"
        strokeWidth="2"
      />
      <text
        x="16.5"
        y="26.5"
        textAnchor="middle"
        fontFamily="'Outfit Variable', sans-serif"
        fontWeight="900"
        fontSize="22"
        fill="#ffffff"
      >
        2
      </text>
      <circle cx="27.5" cy="8.5" r="3" fill="var(--amber)" stroke="var(--ink)" strokeWidth="1.4" />
    </svg>
  )
}

type LogoProps = {
  className?: string
  markClassName?: string
  textClassName?: string
}

export function Logo({ className, markClassName, textClassName }: LogoProps) {
  return (
    <span className={cn('brand', className)}>
      <LogoMark className={markClassName} decorative />
      <span className={cn('brand-word', textClassName)}>
        <span className="brand-2">2</span>gist
      </span>
    </span>
  )
}
