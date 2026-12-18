// The export_pdf job (see migrations create_exports and create_library): print the courses of an export
// (of an event, or a course of the club library from its snapshot), upload the file, mark the export ready. Afterwards it removes files of exports that have expired, so cleaning up needs
// no scheduled wake-ups of the worker.
import { type EventDoc, layoutAssetIds, type PageContext, parseDoc, withoutMissingImages } from '@course-setter/core'
import { MissingAssetError } from '@course-setter/core/pdf'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { AssetFile, AssetKind } from '../assets/image.ts'
import { ASSETS } from '../assets/jobs.ts'
import type { JobHandler } from '../jobs.ts'
import { MapError } from '../maps/source.ts'
import { makeExport } from './render.ts'

const EXPORTS = 'exports'
const ORIGINALS = 'map-originals'

type ExportRow = {
  id: string
  event_id: string | null
  library_course_id: string | null
  club_id: string
  revision: number | null
  course_ids: string[]
  separate: boolean
  status: string
}

export function exportJobHandlers(db: SupabaseClient): Record<string, JobHandler> {
  async function fail(id: string, message: string) {
    const { error } = await db
      .from('exports')
      .update({ status: 'failed', error: message, finished_at: new Date().toISOString() })
      .eq('id', id)
    if (error) throw new Error(`marking export ${id} failed: ${error.message}`)
  }

  async function removeExpired(): Promise<number> {
    const { data, error } = await db
      .from('exports')
      .select('id, path')
      .in('status', ['ready', 'failed'])
      .lt('expires_at', new Date().toISOString())
      .limit(100)
    if (error) throw new Error(`reading expired exports: ${error.message}`)
    const rows = (data ?? []) as { id: string; path: string | null }[]
    const paths = rows.map(r => r.path).filter((p): p is string => Boolean(p))
    if (paths.length) {
      const removed = await db.storage.from(EXPORTS).remove(paths)
      if (removed.error) throw new Error(`removing expired exports: ${removed.error.message}`)
    }
    if (rows.length) {
      const updated = await db
        .from('exports')
        .update({ status: 'expired', path: null })
        .in(
          'id',
          rows.map(r => r.id),
        )
      if (updated.error) throw new Error(`marking exports expired: ${updated.error.message}`)
    }
    return rows.length
  }

  /** The images among `ids` the event may print (see event_layout_assets), downloaded. */
  async function layoutAssets(eventId: string, ids: string[]): Promise<Map<string, AssetFile>> {
    const uuids = ids.filter(isUuid)
    if (uuids.length === 0) return new Map()
    const { data, error } = await db.rpc('event_layout_assets', { event: eventId, ids: uuids })
    if (error) throw new Error(`reading the layout's images: ${error.message}`)
    return downloadAssets((data ?? []) as AssetRow[])
  }

  /** The ready images among `ids` that the library course may print (those its event could when published). */
  async function libraryAssets(allowed: string[], ids: string[]): Promise<Map<string, AssetFile>> {
    const uuids = ids.filter(id => isUuid(id) && allowed.includes(id))
    if (uuids.length === 0) return new Map()
    const { data, error } = await db.from('layout_assets').select('id, kind, original_path').in('id', uuids).eq('status', 'ready')
    if (error) throw new Error(`reading the layout's images: ${error.message}`)
    return downloadAssets((data ?? []) as AssetRow[])
  }

  async function downloadAssets(rows: AssetRow[]): Promise<Map<string, AssetFile>> {
    const out = new Map<string, AssetFile>()
    for (const row of rows) {
      const download = await db.storage.from(ASSETS).download(row.original_path)
      if (download.error) throw new Error(`downloading image ${row.id}: ${download.error.message}`)
      out.set(row.id, { kind: row.kind, file: Buffer.from(await download.data.arrayBuffer()) })
    }
    return out
  }

  /** What to print for an export of an event: the document at the export's revision, with the event's images. */
  async function eventSource(x: ExportRow & { event_id: string }, courseIds: string[]): Promise<Source> {
    const event = await db
      .from('events')
      .select('name, map_version_id, event_date, clubs(name), profiles!events_created_by_fkey(display_name)')
      .eq('id', x.event_id)
      .single()
    if (event.error) throw new Error(`reading event: ${event.error.message}`)
    const revision = await db.from('event_revisions').select('doc').eq('event_id', x.event_id).eq('revision', x.revision).single()
    if (revision.error) throw new Error(`reading event revision ${x.revision}: ${revision.error.message}`)
    return {
      title: event.data.name,
      mapVersionId: event.data.map_version_id,
      raw: revision.data.doc,
      page: { event_date: event.data.event_date, clubs: event.data.clubs, profiles: event.data.profiles },
      folder: x.event_id,
      prepare: async doc => ({ doc, assets: await layoutAssets(x.event_id, layoutAssetIds(doc, courseIds)) }),
    }
  }

  /**
   * What to print for an export of a library course: its snapshot, with the images its event could print
   * when it was published; one deleted since is left out of the page.
   */
  async function librarySource(entryId: string, courseIds: string[]): Promise<Source> {
    const entry = await db
      .from('library_courses')
      .select('title, map_version_id, snapshot, event_date, asset_ids, clubs(name), profiles!library_courses_setter_id_fkey(display_name)')
      .eq('id', entryId)
      .single()
    if (entry.error) throw new Error(`reading library course: ${entry.error.message}`)
    return {
      title: entry.data.title,
      mapVersionId: entry.data.map_version_id,
      raw: entry.data.snapshot,
      page: { event_date: entry.data.event_date, clubs: entry.data.clubs, profiles: entry.data.profiles },
      folder: `library/${entryId}`,
      prepare: async doc => {
        const assets = await libraryAssets(entry.data.asset_ids ?? [], layoutAssetIds(doc, courseIds))
        return { doc: withoutMissingImages(doc, new Set(assets.keys())), assets }
      },
    }
  }

  return {
    async export_pdf(job) {
      const id = job.payload.export_id
      if (typeof id !== 'string') throw new Error('payload.export_id missing')
      const found = await db
        .from('exports')
        .select('id, event_id, library_course_id, club_id, revision, course_ids, separate, status')
        .eq('id', id)
        .maybeSingle()
      if (found.error) throw new Error(`reading export ${id}: ${found.error.message}`)
      const x = found.data as ExportRow | null
      if (!x || (x.status !== 'queued' && x.status !== 'running')) return { skipped: x?.status ?? 'missing' }
      await db.from('exports').update({ status: 'running' }).eq('id', id)

      try {
        const source = x.library_course_id
          ? await librarySource(x.library_course_id, x.course_ids)
          : x.event_id
            ? await eventSource({ ...x, event_id: x.event_id }, x.course_ids)
            : null
        if (!source) throw new Error(`export ${id} has neither an event nor a library course`)
        const version = await db
          .from('map_versions')
          .select('kind, scale, original_path, contour_interval, mapper, map_year, maps(name)')
          .eq('id', source.mapVersionId)
          .single()
        if (version.error) throw new Error(`reading map version: ${version.error.message}`)
        const download = await db.storage.from(ORIGINALS).download(version.data.original_path)
        if (download.error) throw new Error(`downloading the map: ${download.error.message}`)

        const { doc, assets } = await source.prepare(parseDoc(source.raw, version.data.scale))
        const file = await makeExport({
          doc,
          assets,
          eventName: source.title,
          context: pageContext(source.page, version.data),
          courseIds: x.course_ids,
          separate: x.separate,
          map: { kind: version.data.kind, scale: version.data.scale, file: Buffer.from(await download.data.arrayBuffer()) },
        })
        // Storage keys stay plain; the file name people see is kept on the row (and used for the download).
        const path = `${x.club_id}/${source.folder}/${x.id}/export.${file.contentType === 'application/zip' ? 'zip' : 'pdf'}`
        const upload = await db.storage.from(EXPORTS).upload(path, file.bytes, { contentType: file.contentType, upsert: true })
        if (upload.error) throw new Error(`uploading the export: ${upload.error.message}`)
        const done = await db
          .from('exports')
          .update({ status: 'ready', path, file_name: file.fileName, error: null, finished_at: new Date().toISOString() })
          .eq('id', id)
        if (done.error) throw new Error(`saving the export: ${done.error.message}`)
        const expired = await removeExpired()
        return { bytes: file.bytes.length, fileName: file.fileName, expired }
      } catch (err) {
        if (err instanceof MapError || err instanceof MissingAssetError) {
          await fail(id, err.message)
          return { failed: err.code }
        }
        // Unexpected (network, storage, a bug): retried; the last attempt marks the export failed.
        if (job.attempts >= job.max_attempts) await fail(id, (err as Error).message)
        throw err
      }
    },
  }
}

type AssetRow = { id: string; kind: AssetKind; original_path: string }

/** Where an export's pages come from: an event at a revision, or a library course's snapshot. */
type Source = {
  /** The page's title: the event's name. */
  title: string
  mapVersionId: string
  /** The event document, as stored. */
  raw: unknown
  page: { event_date: string | null; clubs: unknown; profiles: unknown }
  /** The export's folder in the bucket, under the club's. */
  folder: string
  /** The document to print and the images it may show. */
  prepare: (doc: EventDoc) => Promise<{ doc: EventDoc; assets: Map<string, AssetFile> }>
}

// Asset ids are uuids; anything else in a document cannot be one.
const isUuid = (id: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)

/** A related row as supabase-js returns it: an object, or (without generated types) possibly an array. */
const one = <T>(v: T | T[] | null | undefined): T | null => (Array.isArray(v) ? (v[0] ?? null) : (v ?? null))

/** The print layout's fields that are not in the event document. */
function pageContext(
  event: { event_date: string | null; clubs: unknown; profiles: unknown },
  version: { contour_interval: number | null; mapper: string | null; map_year: number | null; maps: unknown },
): PageContext {
  return {
    eventDate: event.event_date,
    clubName: one(event.clubs as { name: string } | null)?.name ?? null,
    setter: one(event.profiles as { display_name: string | null } | null)?.display_name ?? null,
    map: {
      name: one(version.maps as { name: string } | null)?.name ?? null,
      contour: version.contour_interval === null ? null : Number(version.contour_interval),
      mapper: version.mapper,
      year: version.map_year,
    },
  }
}
