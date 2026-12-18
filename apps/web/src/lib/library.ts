// The club course library (see migration create_library): courses members publish from their events,
// for every member of the club to find, rate, comment on and print. An entry keeps a snapshot of the
// course, made here by libraryDoc(); its PDF is made on demand from the snapshot. Row-level security lets
// members read their club's library; every change goes through the database functions.
import { type EventDoc, layoutAssetIds, libraryDoc, libraryFacts, type Point, parseDoc, type TileGrid } from '@course-setter/core'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError } from './api.ts'
import { fetchEvent, savesFinished } from './events.ts'
import { type ExportSummary, isPending } from './exports.ts'
import { supabase } from './supabase.ts'

export const DIFFICULTIES = ['A', 'B', 'C', 'N'] as const
export type Difficulty = (typeof DIFFICULTIES)[number]
export const AREAS = ['sprint', 'forest'] as const
export type Area = (typeof AREAS)[number]

/** What the publisher says about a course. */
export type LibraryDetails = { name: string; difficulty: Difficulty; area: Area; description: string }

export type LibraryEntry = LibraryDetails & {
  id: string
  clubId: string
  lengthM: number
  climbM: number | null
  controlCount: number
  ratingCount: number
  ratingTotal: number
  commentCount: number
  /** null: the publisher deleted their account. */
  publishedBy: string | null
  publishedAt: string
  updatedAt: string
  mapVersionId: string
  mapName: string
  mapScale: number | null
  /** The event's name when published (the page's title), its date and who set it. */
  title: string
  eventDate: string | null
  setterId: string | null
  /** null: the event is deleted (the entry stays). */
  sourceEventId: string | null
  sourceCourseId: string
}

export type LibraryEntryDetail = LibraryEntry & { snapshot: unknown; assetIds: string[] }

/** The average of an entry's ratings, or null when it has none. */
export const averageRating = (e: Pick<LibraryEntry, 'ratingCount' | 'ratingTotal'>): number | null =>
  e.ratingCount > 0 ? e.ratingTotal / e.ratingCount : null

export type LibraryRating = { userId: string; stars: number }
export type LibraryComment = { id: string; authorId: string; body: string; createdAt: string }
/** A course of an event that is in the library. */
export type PublishedCourse = { id: string; courseId: string; name: string; publishedBy: string | null; publishedAt: string }

export const libraryKeys = {
  list: (clubId: string) => ['library', clubId] as const,
  entry: (entryId: string) => ['library-entry', entryId] as const,
  ratings: (entryId: string) => ['library-ratings', entryId] as const,
  comments: (entryId: string) => ['library-comments', entryId] as const,
  ofEvent: (eventId: string) => ['library-of-event', eventId] as const,
  exports: (clubId: string) => ['library-exports', clubId] as const,
}

const entryColumns =
  'id, club_id, name, difficulty, area, description, length_m, climb_m, control_count, rating_count, rating_total, comment_count, published_by, published_at, updated_at, map_version_id, title, event_date, setter_id, source_event_id, source_course_id, map_versions(scale, maps(name))'

type EntryRow = {
  id: string
  club_id: string
  name: string
  difficulty: string
  area: string
  description: string
  length_m: number
  climb_m: number | null
  control_count: number
  rating_count: number
  rating_total: number
  comment_count: number
  published_by: string | null
  published_at: string
  updated_at: string
  map_version_id: string
  title: string
  event_date: string | null
  setter_id: string | null
  source_event_id: string | null
  source_course_id: string
  map_versions: { scale: number | null; maps: { name: string } | null } | null
}

function entryOf(r: EntryRow): LibraryEntry {
  return {
    id: r.id,
    clubId: r.club_id,
    name: r.name,
    difficulty: r.difficulty as Difficulty,
    area: r.area as Area,
    description: r.description,
    lengthM: r.length_m,
    climbM: r.climb_m,
    controlCount: r.control_count,
    ratingCount: r.rating_count,
    ratingTotal: r.rating_total,
    commentCount: r.comment_count,
    publishedBy: r.published_by,
    publishedAt: r.published_at,
    updatedAt: r.updated_at,
    mapVersionId: r.map_version_id,
    mapName: r.map_versions?.maps?.name ?? '',
    mapScale: r.map_versions?.scale ?? null,
    title: r.title,
    eventDate: r.event_date,
    setterId: r.setter_id,
    sourceEventId: r.source_event_id,
    sourceCourseId: r.source_course_id,
  }
}

/** The club's library, newest first. */
export function useLibraryCourses(clubId: string) {
  return useQuery({
    queryKey: libraryKeys.list(clubId),
    queryFn: async (): Promise<LibraryEntry[]> => {
      const { data, error } = await supabase
        .from('library_courses')
        .select(entryColumns)
        .eq('club_id', clubId)
        .order('published_at', { ascending: false })
      if (error) throw new ApiError(error)
      return ((data ?? []) as EntryRow[]).map(entryOf)
    },
  })
}

/** One entry with its snapshot; null when it is gone or not in one of the user's clubs. */
export function useLibraryCourse(entryId: string) {
  return useQuery({
    queryKey: libraryKeys.entry(entryId),
    queryFn: async (): Promise<LibraryEntryDetail | null> => {
      const { data, error } = await supabase
        .from('library_courses')
        .select(`${entryColumns}, snapshot, asset_ids`)
        .eq('id', entryId)
        .maybeSingle()
      if (error) throw new ApiError(error)
      if (!data) return null
      const row = data as EntryRow & { snapshot: unknown; asset_ids: string[] }
      return { ...entryOf(row), snapshot: row.snapshot, assetIds: row.asset_ids ?? [] }
    },
  })
}

export function useLibraryRatings(entryId: string) {
  return useQuery({
    queryKey: libraryKeys.ratings(entryId),
    queryFn: async (): Promise<LibraryRating[]> => {
      const { data, error } = await supabase.from('library_ratings').select('user_id, stars').eq('course_id', entryId)
      if (error) throw new ApiError(error)
      return (data ?? []).map(r => ({ userId: r.user_id, stars: r.stars }))
    },
  })
}

/** How many ratings gave each number of stars, 5 first. */
export function starCounts(ratings: LibraryRating[]): { stars: number; count: number }[] {
  return [5, 4, 3, 2, 1].map(stars => ({ stars, count: ratings.filter(r => r.stars === stars).length }))
}

export function useLibraryComments(entryId: string) {
  return useQuery({
    queryKey: libraryKeys.comments(entryId),
    queryFn: async (): Promise<LibraryComment[]> => {
      const { data, error } = await supabase
        .from('library_comments')
        .select('id, author_id, body, created_at')
        .eq('course_id', entryId)
        .order('created_at')
      if (error) throw new ApiError(error)
      return (data ?? []).map(c => ({ id: c.id, authorId: c.author_id, body: c.body, createdAt: c.created_at }))
    },
  })
}

/** The courses of an event that are in the library. */
export function usePublishedCourses(eventId: string) {
  return useQuery({
    queryKey: libraryKeys.ofEvent(eventId),
    queryFn: async (): Promise<PublishedCourse[]> => {
      const { data, error } = await supabase
        .from('library_courses')
        .select('id, source_course_id, name, published_by, published_at')
        .eq('source_event_id', eventId)
      if (error) throw new ApiError(error)
      return (data ?? []).map(r => ({
        id: r.id,
        courseId: r.source_course_id,
        name: r.name,
        publishedBy: r.published_by,
        publishedAt: r.published_at,
      }))
    },
  })
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** What the library keeps of a course: the snapshot, its length, climb and controls, and the images on its page. */
export type LibrarySnapshot = { snapshot: EventDoc; lengthM: number; climbM: number | null; controlCount: number; assetIds: string[] }

/**
 * The course `courseId` of the event as the library keeps it. `title` is the event's name, `fallback`
 * the map's centre (where the page of an event without controls is).
 */
export function librarySnapshot(doc: EventDoc, courseId: string, title: string, fallback: Point): LibrarySnapshot {
  const snapshot = libraryDoc(doc, courseId, title, fallback)
  const facts = libraryFacts(snapshot, courseId)
  return { snapshot, ...facts, assetIds: layoutAssetIds(snapshot, [courseId]).filter(id => UUID.test(id)) }
}

const snapshotArgs = (s: LibrarySnapshot) => ({
  snapshot: s.snapshot as never,
  length_m: s.lengthM,
  control_count: s.controlCount,
  asset_ids: s.assetIds,
  // Left out for no climb: the function's default is null.
  ...(s.climbM === null ? {} : { climb_m: s.climbM }),
})

export async function publishCourse(eventId: string, courseId: string, s: LibrarySnapshot, details: LibraryDetails): Promise<string> {
  const { data, error } = await supabase.rpc('publish_library_course', {
    event: eventId,
    course_id: courseId,
    name: details.name.trim(),
    difficulty: details.difficulty,
    area: details.area,
    description: details.description.trim(),
    ...snapshotArgs(s),
  })
  if (error) throw new ApiError(error)
  return data
}

export async function republishCourse(entryId: string, s: LibrarySnapshot): Promise<void> {
  const { error } = await supabase.rpc('republish_library_course', { entry: entryId, ...snapshotArgs(s) })
  if (error) throw new ApiError(error)
}

/** After a publish or an update: the club's list, the event's published courses and the entry. */
export function useLibraryRefresh() {
  const queryClient = useQueryClient()
  return ({ clubId, eventId, entryId }: { clubId?: string; eventId?: string | null; entryId?: string }) =>
    Promise.all([
      clubId && queryClient.invalidateQueries({ queryKey: libraryKeys.list(clubId) }),
      eventId && queryClient.invalidateQueries({ queryKey: libraryKeys.ofEvent(eventId) }),
      entryId && queryClient.invalidateQueries({ queryKey: libraryKeys.entry(entryId) }),
    ])
}

/** Why an entry cannot be updated from its event. */
export class UpdateError extends Error {
  readonly code: 'eventGone' | 'noEventAccess' | 'courseGone'
  constructor(code: UpdateError['code']) {
    super(code)
    this.code = code
  }
}

/** The course as it is in the event now (as saved), the way the library keeps it. */
export async function snapshotFromEvent(eventId: string | null, courseId: string): Promise<LibrarySnapshot> {
  if (!eventId) throw new UpdateError('eventGone')
  await savesFinished(eventId)
  const event = await fetchEvent(eventId)
  if (!event) throw new UpdateError('noEventAccess')
  const { data, error } = await supabase.from('map_versions').select('scale, tiles').eq('id', event.mapVersionId).single()
  if (error) throw new ApiError(error)
  const doc = parseDoc(event.doc, data.scale ?? 15000)
  if (!doc.courses.some(c => c.id === courseId)) throw new UpdateError('courseGone')
  const grid = data.tiles as TileGrid | null
  const centre: Point = grid ? [(grid.extent.minX + grid.extent.maxX) / 2, (grid.extent.minY + grid.extent.maxY) / 2] : [0, 0]
  return librarySnapshot(doc, courseId, event.name, centre)
}

/** The publisher puts in the course as it is in the event now. */
export function useUpdateFromEvent(entry: Pick<LibraryEntry, 'id' | 'clubId' | 'sourceEventId' | 'sourceCourseId'>) {
  const refresh = useLibraryRefresh()
  return useMutation({
    mutationFn: async () => republishCourse(entry.id, await snapshotFromEvent(entry.sourceEventId, entry.sourceCourseId)),
    onSettled: () => refresh({ clubId: entry.clubId, eventId: entry.sourceEventId, entryId: entry.id }),
  })
}

export function useEditLibraryCourse(entry: Pick<LibraryEntry, 'id' | 'clubId' | 'sourceEventId'>) {
  const refresh = useLibraryRefresh()
  return useMutation({
    mutationFn: async (details: LibraryDetails) => {
      const { error } = await supabase.rpc('edit_library_course', {
        entry: entry.id,
        name: details.name.trim(),
        difficulty: details.difficulty,
        area: details.area,
        description: details.description.trim(),
      })
      if (error) throw new ApiError(error)
    },
    onSettled: () => refresh({ clubId: entry.clubId, eventId: entry.sourceEventId, entryId: entry.id }),
  })
}

export function useDeleteLibraryCourse(entry: Pick<LibraryEntry, 'id' | 'clubId' | 'sourceEventId'>) {
  const refresh = useLibraryRefresh()
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('delete_library_course', { entry: entry.id })
      if (error) throw new ApiError(error)
    },
    onSuccess: () => refresh({ clubId: entry.clubId, eventId: entry.sourceEventId }),
  })
}

/** Rate an entry 1–5 stars, or take one's rating back (null). */
export function useRateLibraryCourse(entry: Pick<LibraryEntry, 'id' | 'clubId'>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (stars: number | null) => {
      // null takes the rating back (the generated types say number only).
      const { error } = await supabase.rpc('rate_library_course', { entry: entry.id, stars: stars as number })
      if (error) throw new ApiError(error)
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: libraryKeys.ratings(entry.id) }),
        queryClient.invalidateQueries({ queryKey: libraryKeys.entry(entry.id) }),
        queryClient.invalidateQueries({ queryKey: libraryKeys.list(entry.clubId) }),
      ]),
  })
}

export function useAddLibraryComment(entry: Pick<LibraryEntry, 'id' | 'clubId'>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (body: string) => {
      const { error } = await supabase.rpc('add_library_comment', { entry: entry.id, body: body.trim() })
      if (error) throw new ApiError(error)
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: libraryKeys.comments(entry.id) }),
        queryClient.invalidateQueries({ queryKey: libraryKeys.list(entry.clubId) }),
      ]),
  })
}

export function useDeleteLibraryComment(entry: Pick<LibraryEntry, 'id' | 'clubId'>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (commentId: string) => {
      const { error } = await supabase.rpc('delete_library_comment', { comment_id: commentId })
      if (error) throw new ApiError(error)
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: libraryKeys.comments(entry.id) }),
        queryClient.invalidateQueries({ queryKey: libraryKeys.list(entry.clubId) }),
      ]),
  })
}

/**
 * The user's PDFs of the club's library courses (made in the last 24 hours): the latest of each entry.
 * Looked at again every 2 s while one is being made.
 */
export function useLibraryExports(clubId: string) {
  return useQuery({
    queryKey: libraryKeys.exports(clubId),
    queryFn: async (): Promise<Map<string, ExportSummary>> => {
      const { data, error } = await supabase
        .from('exports')
        .select('id, library_course_id, course_ids, separate, status, path, file_name, error, created_at, finished_at, expires_at')
        .eq('club_id', clubId)
        .not('library_course_id', 'is', null)
        .neq('status', 'expired')
        .order('created_at', { ascending: false })
        .limit(100)
      if (error) throw new ApiError(error)
      const latest = new Map<string, ExportSummary>()
      for (const x of data ?? []) {
        if (!x.library_course_id || latest.has(x.library_course_id)) continue
        latest.set(x.library_course_id, {
          id: x.id,
          courseIds: x.course_ids,
          separate: x.separate,
          status: x.status,
          path: x.path,
          fileName: x.file_name,
          error: x.error,
          createdAt: x.created_at,
          finishedAt: x.finished_at,
          expiresAt: x.expires_at,
        })
      }
      return latest
    },
    refetchInterval: query => ([...(query.state.data?.values() ?? [])].some(isPending) ? 2000 : false),
  })
}

/** Ask for a PDF of an entry, as it was published. */
export function useRequestLibraryExport(clubId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (entryId: string): Promise<string> => {
      const { data, error } = await supabase.rpc('request_library_export', { entry: entryId })
      if (error) throw new ApiError(error)
      return data
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: libraryKeys.exports(clubId) }),
  })
}
