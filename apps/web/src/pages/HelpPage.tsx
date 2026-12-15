import type { ReactElement, ReactNode } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { PageHeader } from '../components/ui.tsx'

const pageClass = 'mx-auto flex max-w-[760px] flex-col gap-6 px-5 pt-8 pb-12 text-[15px] leading-relaxed'

/*
 * The steps are drawn as a course: a start triangle by the introduction, each step's number in a control
 * circle, legs joining them, and the finish by the last words. The course is decoration; the steps are an
 * ordered list.
 */

/** One row of the course: a mark in the left column, with a leg from it down to the next row's mark. */
function CourseRow({
  mark,
  leg = true,
  as: Row = 'div',
  children,
}: {
  mark?: ReactNode
  leg?: boolean
  as?: 'div' | 'li'
  children: ReactNode
}) {
  return (
    <Row className="flex gap-4">
      <span className="flex w-10 shrink-0 flex-col items-center">
        {mark}
        {leg && <span aria-hidden="true" className="w-0.5 grow bg-course" />}
      </span>
      <div className="min-w-0 grow pb-6">{children}</div>
    </Row>
  )
}

function StartMark() {
  return (
    <svg viewBox="0 0 40 36" className="h-9 w-10 shrink-0 text-course" aria-hidden="true">
      <path d="M20 3 L37 33 L3 33 Z" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />
    </svg>
  )
}

function FinishMark() {
  return (
    <svg viewBox="0 0 40 40" className="size-10 shrink-0 text-course" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="2.5">
        <circle cx="20" cy="20" r="18" />
        <circle cx="20" cy="20" r="12" />
      </g>
    </svg>
  )
}

/** A step's number in a control circle. */
function ControlMark({ number }: { number: number }) {
  return (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-full border-[2.5px] border-course text-base font-extrabold text-brand-600">
      {number}
    </span>
  )
}

/** Numbered steps, each with a heading and a paragraph (from `help.<page>.<step>.title/body`). */
function Steps({
  page,
  steps,
  start = 1,
  links,
}: {
  page: string
  steps: readonly string[]
  /** The number of the first step. */
  start?: number
  links?: Record<string, ReactElement>
}) {
  const { t } = useTranslation()
  return (
    <ol start={start} className="m-0 list-none p-0">
      {steps.map((step, i) => (
        <CourseRow key={step} as="li" mark={<ControlMark number={start + i} />}>
          <h2 className="m-0 pt-1.5 text-[17px] font-bold text-ink">{t(`help.${page}.${step}.title` as 'help.start.club.title')}</h2>
          <p className="m-0 mt-1 text-body">
            <Trans i18nKey={`help.${page}.${step}.body` as 'help.start.club.body'} components={links} />
          </p>
        </CourseRow>
      ))}
    </ol>
  )
}

/** A tip on the leg between two steps. */
function Tip({ children }: { children: ReactNode }) {
  return (
    <CourseRow>
      <p className="m-0 rounded-xl border border-brand-100 bg-brand-50 px-4 py-3 text-[14px] text-ink">{children}</p>
    </CourseRow>
  )
}

/** /help: from joining a club to printing a training. */
export function GettingStartedPage() {
  const { t } = useTranslation()
  return (
    <main className={pageClass}>
      <PageHeader title={t('help.start.heading')} />
      <div>
        <CourseRow mark={<StartMark />}>
          <p className="m-0 text-body">{t('help.start.intro')}</p>
        </CourseRow>
        <Steps page="start" steps={['club', 'map', 'event', 'courses', 'level', 'print']} />
        <Tip>{t('help.start.printTip')}</Tip>
        <Steps page="start" steps={['livelox']} start={7} links={{ livelox: <Link to="/help/livelox" /> }} />
        <CourseRow mark={<FinishMark />} leg={false}>
          <p className="m-0 pt-2 text-[14px] text-muted">
            <Trans i18nKey="help.start.account" />
          </p>
        </CourseRow>
      </div>
    </main>
  )
}

/** /help/livelox: how to put a training on Livelox with the IOF XML file. */
export function LiveloxHelpPage() {
  const { t } = useTranslation()
  return (
    <main className={pageClass}>
      <PageHeader title={t('help.livelox.heading')} />
      <div>
        <CourseRow mark={<StartMark />}>
          <p className="m-0 text-body">{t('help.livelox.intro')}</p>
        </CourseRow>
        <Steps page="livelox" steps={['download', 'event', 'map', 'courses', 'publish']} />
        <Tip>{t('help.livelox.pdfNote')}</Tip>
        <CourseRow mark={<FinishMark />} leg={false}>
          <p className="m-0 pt-2 text-[14px] text-muted">
            <Trans
              i18nKey="help.livelox.more"
              components={{
                // biome-ignore lint/a11y/useAnchorContent: Trans puts the link text in.
                docs: <a href="https://www.livelox.com/Documentation/Courses" />,
              }}
            />
          </p>
        </CourseRow>
      </div>
    </main>
  )
}
