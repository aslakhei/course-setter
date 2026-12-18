import type { Course } from '@course-setter/core'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as library from '../lib/library.ts'
import { ada, mo } from '../test/helpers.tsx'
import { initialPlans, PublishDialog } from './PublishDialog.tsx'

vi.mock('../lib/supabase.ts', () => ({ supabase: {} }))
vi.mock('../lib/library.ts', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/library.ts')>()),
  publishCourse: vi.fn(async () => 'new-entry'),
  republishCourse: vi.fn(async () => undefined),
}))

const course = (id: string, name: string) => ({ id, name, controls: [], printScale: 10000 }) as unknown as Course
const long = course('c1', 'Long')
const short = course('c2', 'Short')
const night = course('c3', 'Night')
const published: library.PublishedCourse[] = [
  { id: 'e2', courseId: 'c2', name: 'Short C', publishedBy: ada.userId, publishedAt: '2026-12-03T10:00:00Z' },
  { id: 'e3', courseId: 'c3', name: 'Night run', publishedBy: mo.userId, publishedAt: '2026-12-04T10:00:00Z' },
]
const snapshot = (courseId: string): library.LibrarySnapshot => ({
  snapshot: { courses: [{ id: courseId }] } as unknown as library.LibrarySnapshot['snapshot'],
  lengthM: 1000,
  climbM: null,
  controlCount: 5,
  assetIds: [],
})

describe('what publishing does with each course', () => {
  it('makes a new entry, offers the user an update of their own, and leaves others’ alone', () => {
    const plans = initialPlans([long, short, night], published, ada.userId, 'forest')
    expect(plans.get('c1')).toEqual({ kind: 'new', draft: { name: 'Long', difficulty: null, area: 'forest', description: '' } })
    expect(plans.get('c2')).toMatchObject({ kind: 'mine', update: true, entry: { id: 'e2' } })
    expect(plans.get('c3')).toMatchObject({ kind: 'other', entry: { id: 'e3' } })
  })
})

describe('publish dialog', () => {
  beforeEach(() => {
    vi.mocked(library.publishCourse).mockClear()
    vi.mocked(library.republishCourse).mockClear()
  })

  const open = (onDone = vi.fn()) => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <PublishDialog
          eventId="ev1"
          clubId="club-1"
          clubName="Skogly OK"
          courses={[long, short, night]}
          published={published}
          members={[ada, mo]}
          userId={ada.userId}
          area="forest"
          snapshotOf={snapshot}
          onCancel={vi.fn()}
          onDone={onDone}
        />
      </QueryClientProvider>,
    )
    return onDone
  }

  it('needs a difficulty, then publishes the new course, updates the user’s own and makes the PDF', async () => {
    const onDone = open()
    const dialog = within(screen.getByRole('dialog', { name: 'Publish to the club library' }))
    expect(dialog.getByText('Published by Mo Lund. Only they can update it.')).toBeInTheDocument()
    const make = dialog.getByRole('button', { name: 'Make PDF and publish' })
    expect(make).toBeDisabled()
    const longFields = within(dialog.getByRole('group', { name: 'Long · new entry' }))
    await userEvent.clear(longFields.getByLabelText('Name in the library'))
    await userEvent.type(longFields.getByLabelText('Name in the library'), 'Long A')
    await userEvent.click(longFields.getByRole('radio', { name: 'A' }))
    await userEvent.click(make)
    expect(library.publishCourse).toHaveBeenCalledWith('ev1', 'c1', snapshot('c1'), {
      name: 'Long A',
      difficulty: 'A',
      area: 'forest',
      description: '',
    })
    expect(library.republishCourse).toHaveBeenCalledWith('e2', snapshot('c2'))
    expect(onDone).toHaveBeenCalledWith(['Long A', 'Short C'], true)
  })

  it('leaves the user’s entry as it is when asked, and publishes without a PDF', async () => {
    const onDone = open()
    const dialog = within(screen.getByRole('dialog'))
    await userEvent.click(within(dialog.getByRole('group', { name: 'Long · new entry' })).getByRole('radio', { name: 'C' }))
    await userEvent.click(dialog.getByRole('radio', { name: 'Leave it as it is' }))
    await userEvent.click(dialog.getByRole('button', { name: 'Only publish' }))
    expect(library.republishCourse).not.toHaveBeenCalled()
    expect(onDone).toHaveBeenCalledWith(['Long'], false)
  })

  it('says which course could not be published, and stays open', async () => {
    vi.mocked(library.publishCourse).mockRejectedValueOnce(new Error('network'))
    const onDone = open()
    const dialog = within(screen.getByRole('dialog'))
    await userEvent.click(within(dialog.getByRole('group', { name: 'Long · new entry' })).getByRole('radio', { name: 'B' }))
    await userEvent.click(dialog.getByRole('button', { name: 'Make PDF and publish' }))
    expect(await dialog.findByText('Long could not be published.')).toBeInTheDocument()
    expect(onDone).not.toHaveBeenCalled()
  })
})
