import { cn } from 'cn'

type LogoMarkProps = {
  className?: string
  decorative?: boolean
}

export function LogoMark({ className, decorative = false }: LogoMarkProps) {
  return (
    <svg
      viewBox="0 0 64 64"
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : '2gist'}
      className={cn('brand-mark', className)}
    >
      <path
        d="M18 6 H46 a12 12 0 0 1 12 12 V34 a12 12 0 0 1 -12 12 H30 L16 60 V46 H18 a12 12 0 0 1 -12 -12 V18 a12 12 0 0 1 12 -12 Z"
        fill="var(--ink-block)"
      />
      <text
        x="32"
        y="40"
        textAnchor="middle"
        fontFamily="'Outfit Variable', sans-serif"
        fontWeight="900"
        fontSize="30"
        letterSpacing="-1"
        fill="var(--ink-block-text)"
      >
        2g
      </text>
      <circle cx="46" cy="20" r="5" fill="var(--amber)" />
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
