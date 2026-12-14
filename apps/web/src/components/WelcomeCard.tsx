import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { BrandMark } from './BrandMark.tsx'
import { CourseMotif } from './CourseMotif.tsx'

/**
 * A card on its own in the middle of the page (signing in, joining a club): a plum band with the app's
 * name, a small course beside it and `heading`, and the rest below it.
 */
export function WelcomeCard({ heading, children }: { heading: ReactNode; children: ReactNode }) {
  const { t } = useTranslation()
  return (
    <div className="w-full max-w-md overflow-hidden rounded-2xl border border-line bg-surface shadow-menu">
      <div className="flex flex-col gap-3 px-8 pt-6 pb-7 text-on-hero [background-image:linear-gradient(100deg,var(--color-hero-from),var(--color-hero-to))]">
        <span className="flex items-center gap-2 text-[15px] font-extrabold">
          <BrandMark />
          <span className="grow">{t('app.title')}</span>
          <span className="relative h-11 w-32 shrink-0">
            <CourseMotif className="opacity-75" />
          </span>
        </span>
        {heading}
      </div>
      <div className="flex flex-col items-start gap-4 p-8 [&>button]:self-stretch">{children}</div>
    </div>
  )
}
