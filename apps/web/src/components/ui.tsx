import { type ButtonHTMLAttributes, type ReactNode, useState } from 'react'
import { readableTextOn } from '../lib/contrast.ts'

const buttonBase =
  'inline-flex items-center justify-center gap-1.5 rounded-lg font-[inherit] whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-60'

const buttonVariants = {
  primary: 'bg-brand-600 font-bold text-on-brand hover:bg-brand-700',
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

/** A link that looks like the primary button, as "New event". */
export const primaryLinkClass =
  'inline-flex h-9 items-center justify-center rounded-[10px] bg-brand-600 px-4 font-bold whitespace-nowrap text-on-brand no-underline hover:bg-brand-700 hover:text-on-brand'

/**
 * A bordered box with a title row, for forms and settings beside the lists. `danger` (deleting a club or
 * an account) gets a red border and title.
 */
export function Panel({
  title,
  titleId,
  actions,
  children,
  className = '',
  danger = false,
}: {
  title: ReactNode
  titleId: string
  actions?: ReactNode
  children: ReactNode
  className?: string
  danger?: boolean
}) {
  return (
    <section
      aria-labelledby={titleId}
      className={`min-w-0 rounded-xl border bg-surface ${danger ? 'border-danger/40' : 'border-line'} ${className}`}
    >
      <div className={`flex min-h-11 flex-wrap items-center gap-2 border-b px-3.5 py-1.5 ${danger ? 'border-danger/40' : 'border-line'}`}>
        <h2 id={titleId} className={`m-0 grow text-[15px] font-bold ${danger ? 'text-danger' : ''}`}>
          {title}
        </h2>
        {actions}
      </div>
      {children}
    </section>
  )
}

/** The heading of a page outside a club (the club pages have the club header): large, with a line under it. */
export function PageHeader({
  title,
  subtitle,
  before,
  actions,
}: {
  title: ReactNode
  subtitle?: ReactNode
  /** Shown left of the title, as the account picture. */
  before?: ReactNode
  actions?: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center gap-4">
      {before}
      <div className="flex min-w-0 grow flex-col gap-1">
        <h1 className="m-0 text-[28px] leading-tight font-extrabold tracking-[-0.02em] text-ink">{title}</h1>
        {subtitle && <span className="font-medium text-muted">{subtitle}</span>}
      </div>
      {actions}
    </div>
  )
}

/** A section heading with an optional count and links or actions on the right, as on the club overview. */
export function SectionHeading({ id, title, count, children }: { id: string; title: string; count?: number; children?: ReactNode }) {
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-3">
      <h2 id={id} className="m-0 grow text-[19px] font-extrabold tracking-[-0.01em] text-ink">
        {title}
        {count !== undefined && (
          <>
            {' '}
            <span className="ml-1 text-[15px] font-semibold text-muted">{count}</span>
          </>
        )}
      </h2>
      {children}
    </div>
  )
}

/** A thin bar in the club's colours, split evenly between them; nothing when it has none. */
export function ClubStripe({ colours, className = '' }: { colours: string[]; className?: string }) {
  if (colours.length === 0) return null
  return (
    <span aria-hidden="true" data-testid="club-stripe" className={`flex h-1 ${className}`}>
      {colours.map((colour, i) => (
        // Colours need not be different.
        // biome-ignore lint/suspicious/noArrayIndexKey: the list is only shown, never reordered
        <span key={i} className="grow" style={{ backgroundColor: colour }} />
      ))}
    </span>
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
  'h-8 rounded-lg border border-field bg-surface px-2 font-[inherit] text-[13px] text-ink placeholder:text-muted focus:border-brand-600 focus:outline-none'

/** A file input whose "Choose file" button looks like the secondary button. */
export const fileInputClass =
  'text-[13px] file:mr-2 file:h-8 file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-field file:bg-surface file:px-3 file:font-[inherit] file:text-ink hover:file:bg-subtle'

export const visuallyHidden = 'sr-only'
