import { type ButtonHTMLAttributes, type ReactNode, useState } from 'react'
import { readableTextOn } from '../lib/contrast.ts'

const buttonBase =
  'inline-flex items-center justify-center gap-1.5 rounded font-[inherit] whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-60'

const buttonVariants = {
  primary: 'bg-brand-600 font-semibold text-on-brand hover:bg-brand-700',
  secondary: 'border border-field bg-surface text-ink hover:bg-subtle',
  danger: 'text-danger hover:bg-danger-soft',
} as const

const buttonSizes = {
  sm: 'h-7 px-2.5 text-xs',
  md: 'h-8 px-3 text-[13px]',
  lg: 'h-10 px-4 text-sm',
} as const

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof buttonVariants
  size?: keyof typeof buttonSizes
}

export function Button({ variant = 'secondary', size = 'md', className = '', type = 'button', ...props }: ButtonProps) {
  return <button type={type} className={`${buttonBase} ${buttonVariants[variant]} ${buttonSizes[size]} ${className}`} {...props} />
}

/** A bordered box with a title row, the building block of every page. */
export function Panel({
  title,
  titleId,
  actions,
  children,
  className = '',
}: {
  title: ReactNode
  titleId: string
  actions?: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <section aria-labelledby={titleId} className={`min-w-0 rounded-xl border border-line bg-surface ${className}`}>
      <div className="flex min-h-10 flex-wrap items-center gap-2 border-b border-line px-3.5 py-1.5">
        <h2 id={titleId} className="grow text-sm font-semibold">
          {title}
        </h2>
        {actions}
      </div>
      {children}
    </section>
  )
}

export function EmptyState({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-1 px-3.5 py-6 text-center text-body">
      {icon}
      <span className="font-semibold text-ink">{title}</span>
      {children && <span>{children}</span>}
    </div>
  )
}

const avatarColours = [
  'bg-brand-100 text-brand-600',
  'bg-avatar-1 text-avatar-1-ink',
  'bg-avatar-2 text-avatar-2-ink',
  'bg-avatar-3 text-avatar-3-ink',
  'bg-avatar-4 text-avatar-4-ink',
] as const

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const first = parts[0]?.[0] ?? '?'
  const last = parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : ''
  return (first + last).toUpperCase()
}

/** Profile picture, or coloured initials when there is none (or it fails to load). */
export function Avatar({ name, url, seed, size = 24 }: { name: string; url?: string | null; seed: string; size?: number }) {
  const colour = avatarColours[[...seed].reduce((sum, c) => sum + c.charCodeAt(0), 0) % avatarColours.length]
  const style = { width: size, height: size, fontSize: Math.round(size * 0.42) }
  if (url) {
    return <img src={url} alt="" referrerPolicy="no-referrer" className="shrink-0 rounded-full object-cover" style={style} />
  }
  return (
    <span aria-hidden="true" className={`flex shrink-0 items-center justify-center rounded-full font-bold ${colour}`} style={style}>
      {initials(name)}
    </span>
  )
}

/**
 * The club's logo (`logoUrl`) on white, or its initials when it has none (or it fails to load): on club
 * colour 1 in black or white, whichever reads better, or on purple when the club has no colour. Round (for
 * the club header) the initials get a white ring, so they stand out on the purple band.
 */
export function ClubMark({
  name,
  logoUrl,
  colour,
  size = 36,
  round = false,
}: {
  name: string
  logoUrl?: string | null
  colour?: string | null
  size?: number
  round?: boolean
}) {
  const [failed, setFailed] = useState<string | null>(null)
  const shape = round ? 'rounded-full' : 'rounded-md'
  if (logoUrl && failed !== logoUrl) {
    return (
      <span
        data-testid="club-mark"
        className={`flex shrink-0 items-center justify-center overflow-hidden border border-line bg-paper ${shape}`}
        style={{ width: size, height: size, padding: round ? Math.round(size * 0.14) : 2 }}
      >
        <img src={logoUrl} alt="" className="max-h-full max-w-full object-contain" onError={() => setFailed(logoUrl)} />
      </span>
    )
  }
  return (
    <span
      aria-hidden="true"
      data-testid="club-mark"
      className={`flex shrink-0 items-center justify-center font-bold ${shape} ${round ? 'ring-2 ring-on-hero' : ''} ${colour ? '' : 'bg-brand-600 text-on-brand'}`}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.39),
        ...(colour ? { backgroundColor: colour, color: readableTextOn(colour) } : {}),
      }}
    >
      {initials(name)}
    </span>
  )
}

export function ErrorMessage({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-[13px] text-danger">
      {children}
    </p>
  )
}

export function Loading({ label }: { label: string }) {
  return <p className="px-3.5 py-6 text-center text-muted">{label}</p>
}

export const fieldClass =
  'h-8 rounded border border-field bg-surface px-2 font-[inherit] text-[13px] text-ink placeholder:text-muted focus:border-brand-600 focus:outline-none'

export const visuallyHidden = 'sr-only'
