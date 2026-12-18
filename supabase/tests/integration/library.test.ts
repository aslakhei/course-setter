// The club course library end to end: a course published from an event prints for any member as it was
// published (whatever happens to the event since), "Update library entry" puts in the course as it is now,
// and an image deleted since is left out of the page instead of failing the PDF.
import { randomUUID } from 'node:crypto'
import {
  addControl,
  addCourse,
  type EventDoc,
  emptyDoc,
  insertCourseControl,
  libraryDoc,
  libraryFacts,
  moveControl,
} from '@course-setter/core'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { PDFDocument, rgb } from 'pdf-lib'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { localSupabase } from './local-supabase.ts'
import { startWorker, type TestWorker, waitFor } from './worker.ts'

const { url, secretKey, publishableKey } = localSupabase()
const admin = createClient(url, secretKey, { auth: { persistSession: false } })
const PT_PER_MM = 72 / 25.4
const LOGO = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60"><rect width="120" height="60" fill="#0b62a4"/></svg>'

async function signedInUser(name: string): Promise<{ id: string; client: SupabaseClient }> {
  const email = `${name}-${randomUUID()}@example.com`
  const password = randomUUID()
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } })
  if (created.error) throw created.error
  const client = createClient(url, publishableKey, { auth: { persistSession: false } })
  const signedIn = await client.auth.signInWithPassword({ email, password })
  if (signedIn.error) throw signedIn.error
  return { id: created.data.user.id, client }
}

async function dotMap(): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([300 * PT_PER_MM, 300 * PT_PER_MM])
  page.drawCircle({ x: 100 * PT_PER_MM, y: 100 * PT_PER_MM, size: 0.6 * PT_PER_MM, color: rgb(0, 0, 0) })
  return doc.save()
}

type Export = {
  id: string
  status: string
  path: string | null
  file_name: string | null
  error: string | null
  created_at: string
  expires_at: string
}

describe('club course library', () => {
  let worker: TestWorker
  let ada: Awaited<ReturnType<typeof signedInUser>>
  let mo: Awaited<ReturnType<typeof signedInUser>>
  let clubId = ''
  let eventId = ''
  let logoId = ''
  let entryId = ''
  let doc: EventDoc
  let revision = 1

  const exportWhen = (id: string) =>
    waitFor(
      `export ${id}`,
      async () => {
        const { data } = await admin
          .from('exports')
          .select('id, status, path, file_name, error, created_at, expires_at')
          .eq('id', id)
          .single()
        return data && (data.status === 'ready' || data.status === 'failed') ? (data as Export) : undefined
      },
      120_000,
    )

  /** The width of the one page of a ready export, mm, as `who` downloads it. */
  async function pageWidth(who: { client: SupabaseClient }, x: Export): Promise<number> {
    const download = await who.client.storage.from('exports').download(x.path as string)
    if (download.error) throw download.error
    const pdf = await PDFDocument.load(new Uint8Array(await download.data.arrayBuffer()))
    expect(pdf.getPageCount()).toBe(1)
    return pdf.getPage(0).getWidth() / PT_PER_MM
  }

  async function save(next: EventDoc) {
    const saved = await ada.client.rpc('save_event', { event: eventId, doc: next, expected_revision: revision })
    if (saved.error) throw saved.error
    revision += 1
    doc = next
  }

  const snapshot = (d: EventDoc) => ({ snapshot: libraryDoc(d, 'K', 'Night'), ...facts(d) })
  const facts = (d: EventDoc) => {
    const f = libraryFacts(d, 'K')
    return { length_m: f.lengthM, climb_m: f.climbM, control_count: f.controlCount }
  }

  beforeAll(async () => {
    worker = await startWorker()
    ada = await signedInUser('ada')
    mo = await signedInUser('mo')
    const club = await ada.client.rpc('create_club', { club_name: 'Library club' })
    if (club.error) throw club.error
    clubId = club.data
    await admin.from('club_members').insert({ club_id: clubId, user_id: mo.id, role: 'member' })

    // A PDF map at 1:10 000, ready.
    const started = await ada.client.rpc('start_map_upload', {
      club: clubId,
      file_name: 'dots.pdf',
      kind: 'pdf',
      map_name: 'Dots',
      scale: 10000,
    })
    if (started.error) throw started.error
    const { version_id, upload_path } = started.data[0]
    const put = await ada.client.storage.from('map-originals').upload(upload_path, await dotMap(), { contentType: 'application/pdf' })
    if (put.error) throw put.error
    const finished = await ada.client.rpc('finish_map_upload', { map_version_id: version_id })
    if (finished.error) throw finished.error
    await waitFor(`version ${version_id}`, async () => {
      const { data } = await admin.from('map_versions').select('status').eq('id', version_id).single()
      return data?.status === 'ready' ? true : undefined
    })

    // The club logo, ready.
    const asset = await ada.client.rpc('start_asset_upload', { scope: 'club', club: clubId, asset_name: 'Logo', kind: 'svg' })
    if (asset.error) throw asset.error
    logoId = asset.data[0].asset_id
    const putLogo = await ada.client.storage.from('layout-assets').upload(asset.data[0].upload_path, LOGO, { contentType: 'image/svg+xml' })
    if (putLogo.error) throw putLogo.error
    const finishedLogo = await ada.client.rpc('finish_asset_upload', { asset_id: logoId })
    if (finishedLogo.error) throw finishedLogo.error
    await waitFor(`image ${logoId}`, async () => {
      const { data } = await admin.from('layout_assets').select('status').eq('id', logoId).single()
      return data?.status === 'ready' ? true : undefined
    })

    // An event with one wide course (two controls 1 km apart east to west) and the logo on its pages.
    const created = await ada.client.rpc('create_event', { club: clubId, event_name: 'Night', map_version: version_id })
    if (created.error) throw created.error
    eventId = created.data
    let d = emptyDoc(10000)
    d = addControl(d, { id: 'a', kind: 'control', position: [1000, 1000] })
    d = addControl(d, { id: 'b', kind: 'control', position: [2000, 1000] })
    d = addCourse(d, { id: 'K', name: 'Short', printScale: 10000 })
    d = insertCourseControl(d, 'K', 'a')
    d = insertCourseControl(d, 'K', 'b')
    d = { ...d, printLayout: { elements: [{ id: 'logo', kind: 'image', asset: logoId, anchor: 'tr', offset: [5, 5], size: [30, 15] }] } }
    await save(d)
  })

  afterAll(async () => {
    const { data: exports } = await admin.from('exports').select('id, path').eq('club_id', clubId)
    const paths = (exports ?? []).map(x => x.path).filter((p): p is string => Boolean(p))
    if (paths.length) await admin.storage.from('exports').remove(paths)
    for (const x of exports ?? []) await worker.sql`delete from public.jobs where payload ->> 'export_id' = ${x.id}`
    const { data: versions } = await admin.from('map_versions').select('id, original_path, tiles_path').eq('club_id', clubId)
    await admin.from('library_courses').delete().eq('club_id', clubId)
    await admin.from('events').delete().eq('club_id', clubId)
    await admin.from('layout_assets').delete().eq('club_id', clubId)
    for (const v of versions ?? []) {
      await admin.storage.from('map-originals').remove([v.original_path])
      if (v.tiles_path) await admin.storage.from('map-tiles').remove([v.tiles_path])
      await worker.sql`delete from public.jobs where payload ->> 'map_version_id' = ${v.id}`
    }
    await admin.from('clubs').delete().eq('id', clubId)
    for (const u of [ada, mo]) if (u) await admin.auth.admin.deleteUser(u.id)
    await worker.stop()
  })

  it('prints the course for any member as it was published', { timeout: 240_000 }, async () => {
    const published = await ada.client.rpc('publish_library_course', {
      event: eventId,
      course_id: 'K',
      name: 'Short C',
      difficulty: 'C',
      area: 'forest',
      asset_ids: [logoId],
      ...snapshot(doc),
    })
    if (published.error) throw published.error
    entryId = published.data
    const { data: entry } = await mo.client.from('library_courses').select('name, length_m, control_count').eq('id', entryId).single()
    expect(entry).toEqual({ name: 'Short C', length_m: 1000, control_count: 2 })

    // The event changes: the course now runs south to north, and prints in portrait.
    await save(moveControl(doc, 'b', [1000, 2000]))
    const own = await ada.client.rpc('request_export', { event: eventId, course_ids: ['K'] })
    if (own.error) throw own.error
    expect(await pageWidth(ada, await exportWhen(own.data))).toBeCloseTo(210, 0)
    // And the logo is deleted.
    const gone = await admin.from('layout_assets').delete().eq('id', logoId)
    if (gone.error) throw gone.error

    // Mo has no access to the event, and gets the course as published: landscape, without the logo.
    const requested = await mo.client.rpc('request_library_export', { entry: entryId })
    if (requested.error) throw requested.error
    const done = await exportWhen(requested.data)
    expect(done).toMatchObject({ status: 'ready', file_name: 'Night - Short.pdf', error: null })
    expect(done.path).toContain(`${clubId}/library/${entryId}/`)
    expect(Date.parse(done.expires_at) - Date.parse(done.created_at)).toBe(24 * 3600 * 1000)
    expect(await pageWidth(mo, done)).toBeCloseTo(297, 0)
    const theirs = await ada.client.storage.from('exports').download(done.path as string)
    expect(theirs.error).not.toBeNull()
  })

  it('puts in the course as it is now on "Update library entry", keeping ratings and comments', { timeout: 180_000 }, async () => {
    const rated = await mo.client.rpc('rate_library_course', { entry: entryId, stars: 4 })
    if (rated.error) throw rated.error
    const commented = await mo.client.rpc('add_library_comment', { entry: entryId, body: 'Nice' })
    if (commented.error) throw commented.error

    const updated = await ada.client.rpc('republish_library_course', { entry: entryId, asset_ids: [], ...snapshot(doc) })
    if (updated.error) throw updated.error
    const requested = await mo.client.rpc('request_library_export', { entry: entryId })
    if (requested.error) throw requested.error
    expect(await pageWidth(mo, await exportWhen(requested.data))).toBeCloseTo(210, 0)
    const { data } = await mo.client
      .from('library_courses')
      .select('name, rating_count, rating_total, comment_count')
      .eq('id', entryId)
      .single()
    expect(data).toEqual({ name: 'Short C', rating_count: 1, rating_total: 4, comment_count: 1 })
  })

  it('keeps printing the course when its event is deleted', { timeout: 180_000 }, async () => {
    const deleted = await ada.client.from('events').delete().eq('id', eventId)
    if (deleted.error) throw deleted.error
    const requested = await mo.client.rpc('request_library_export', { entry: entryId })
    if (requested.error) throw requested.error
    expect(await exportWhen(requested.data)).toMatchObject({ status: 'ready', error: null })
  })
})
