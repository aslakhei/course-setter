import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as library from '../lib/library.ts'
import { ada, clubContext, mo, mutation, query, renderClubPage } from '../test/helpers.tsx'
import { ClubLibraryPage, filterEntries, type LibraryFilter } from './ClubLibraryPage.tsx'

vi.mock('../lib/supabase.ts', () => ({ supabase: {} }))
vi.mock('../lib/library.ts', async importOriginal => ({
  ...(await importOriginal<typeof import('../lib/library.ts')>()),
  useLibraryCourses: vi.fn(),
  useLibraryExports: vi.fn(() => ({ data: new Map() })),
  useRequestLibraryExport: vi.fn(),
}))

const entry = (extra: Partial<library.LibraryEntry>): library.LibraryEntry => ({
  id: 'e1',
  clubId: 'club-1',
  name: 'Long A',
  difficulty: 'A',
  area: 'forest',
  description: '',
  lengthM: 6800,
  climbM: 145,
  controlCount: 18,
  ratingCount: 12,
  ratingTotal: 55,
  commentCount: 3,
  publishedBy: ada.userId,
  publishedAt: '2026-12-08T10:00:00Z',
  updatedAt: '2026-12-08T10:00:00Z',
  mapVersionId: 'v1',
  mapName: 'Granåsen nord',
  mapScale: 10000,
  title: 'Tuesday training',
  eventDate: null,
  setterId: ada.userId,
  sourceEventId: 'ev1',
  sourceCourseId: 'c1',
  ...extra,
})

const entries = [
  entry({}),
  entry({
    id: 'e2',
    name: 'Sprint B',
    difficulty: 'B',
    area: 'sprint',
    lengthM: 2900,
    mapName: 'Sentrum',
    ratingCount: 9,
    ratingTotal: 38,
    publishedBy: mo.userId,
    setterId: mo.userId,
    publishedAt: '2026-12-10T10:00:00Z',
  }),
  entry({
    id: 'e3',
    name: 'Park sprint',
    difficulty: 'C',
    area: 'sprint',
    lengthM: 2100,
    mapName: 'Sentrum',
    ratingCount: 0,
    ratingTotal: 0,
    publishedBy: null,
    setterId: null,
    publishedAt: '2026-10-12T10:00:00Z',
  }),
]

const names = (id: string | null) => ({ [ada.userId]: ada.name, [mo.userId]: mo.name })[id ?? ''] ?? ''
const all: LibraryFilter = { search: '', difficulty: null, area: null, mapName: null, sort: 'newest' }
const ids = (f: Partial<LibraryFilter>) => filterEntries(entries, { ...all, ...f }, names).map(e => e.id)

describe('filtering and sorting the library', () => {
  it('sorts newest first, best rated (unrated last), shortest and longest', () => {
    expect(ids({})).toEqual(['e2', 'e1', 'e3'])
    expect(ids({ sort: 'rated' })).toEqual(['e1', 'e2', 'e3'])
    expect(ids({ sort: 'shortest' })).toEqual(['e3', 'e2', 'e1'])
    expect(ids({ sort: 'longest' })).toEqual(['e1', 'e2', 'e3'])
  })

  it('filters by difficulty, area and map, and finds course, map, event and setter names', () => {
    expect(ids({ difficulty: 'A' })).toEqual(['e1'])
    expect(ids({ area: 'sprint' })).toEqual(['e2', 'e3'])
    expect(ids({ mapName: 'Sentrum', difficulty: 'C' })).toEqual(['e3'])
    expect(ids({ search: 'granåsen' })).toEqual(['e1'])
    expect(ids({ search: 'mo sprint' })).toEqual(['e2'])
    expect(ids({ search: 'tuesday' })).toEqual(['e2', 'e1', 'e3'])
    expect(ids({ search: 'nothing like it' })).toEqual([])
  })
})

describe('library page', () => {
  beforeEach(() => {
    vi.mocked(library.useRequestLibraryExport).mockReturnValue(mutation() as ReturnType<typeof library.useRequestLibraryExport>)
  })

  it('lists the courses with level, length, rating and publisher, and filters them', async () => {
    vi.mocked(library.useLibraryCourses).mockReturnValue(query(entries))
    renderClubPage(<ClubLibraryPage />, clubContext(mo))
    expect(screen.getByText('3 courses')).toBeInTheDocument()
    const table = within(screen.getByRole('table'))
    const long = within(table.getByRole('row', { name: /Long A/ }))
    expect(long.getByRole('link', { name: 'Long A' })).toHaveAttribute('href', '/e1')
    expect(long.getByRole('img', { name: 'Difficulty A, Hard' })).toBeInTheDocument()
    expect(long.getByText('6.8 km')).toBeInTheDocument()
    expect(long.getByRole('img', { name: 'Rated 4.6 of 5 by 12 members' })).toBeInTheDocument()
    expect(long.getByText('Ada Hansen')).toBeInTheDocument()
    expect(long.getByRole('button', { name: 'PDF for Long A' })).toBeInTheDocument()
    // The publisher of Park sprint deleted their account.
    const park = within(table.getByRole('row', { name: /Park sprint/ }))
    expect(park.getByText('Former member')).toBeInTheDocument()
    expect(park.getByText('No ratings yet')).toBeInTheDocument()

    const filters = within(screen.getByLabelText('Find courses'))
    await userEvent.click(filters.getByRole('button', { name: 'Sprint' }))
    expect(table.getAllByRole('row')).toHaveLength(3)
    await userEvent.click(filters.getByRole('button', { name: 'A' }))
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(4)
  })

  it('asks for a PDF of a course', async () => {
    const request = mutation()
    vi.mocked(library.useRequestLibraryExport).mockReturnValue(request as ReturnType<typeof library.useRequestLibraryExport>)
    vi.mocked(library.useLibraryCourses).mockReturnValue(query(entries))
    renderClubPage(<ClubLibraryPage />, clubContext(mo))
    await userEvent.click(within(screen.getByRole('table')).getByRole('button', { name: 'PDF for Sprint B' }))
    expect(request.mutate).toHaveBeenCalledWith('e2')
  })

  it('says how courses get into an empty library', () => {
    vi.mocked(library.useLibraryCourses).mockReturnValue(query<library.LibraryEntry[]>([]))
    renderClubPage(<ClubLibraryPage />, clubContext(mo))
    expect(screen.getByText('No courses in the library yet')).toBeInTheDocument()
    expect(screen.getByText(/tick “Also publish to the club library”/)).toBeInTheDocument()
  })
})
