/// <reference lib="dom" />
// Placing a PDF map on the background map by hand. The tile services and the place search are
// answered locally, so the test needs no network and puts no load on them.
import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { PDFDocument, rgb } from 'pdf-lib'
import { admin, createUser, deleteUsers, JOB_WAIT, pageFor, type TestUser } from './users.ts'

const users: TestUser[] = []
const clubName = `E2E place ${randomUUID().slice(0, 8)}`

// A plain tile (1 × 1 px, stretched by the map).
const TILE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN4+/r/fwAJbgPpDS0WjQAAAABJRU5ErkJggg==', 'base64')
// The PDF below is 1180 × 640 pt at 1:15 000: 6.24 × 3.39 km. The place found is a box that size round
// a point in Trondheim, so both maps show about the same ground and the same clicks match.
const FOUND = [
  {
    display_name: 'Trondheim, Trøndelag, Norge',
    lat: '63.43',
    lon: '10.40',
    boundingbox: ['63.4148', '63.4452', '10.3374', '10.4626'],
  },
]

async function offline(page: Page) {
  await page.route(/^https:\/\/(cache\.kartverket\.no|tile\.openstreetmap\.org)\//, route =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE, headers: { 'Access-Control-Allow-Origin': '*' } }),
  )
  await page.route(/^https:\/\/nominatim\.openstreetmap\.org\/search/, route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(FOUND),
      headers: { 'Access-Control-Allow-Origin': '*' },
    }),
  )
}

test.afterAll(async () => {
  const { data: club } = await admin.from('clubs').select('id').eq('name', clubName).maybeSingle()
  if (club) {
    const { data: versions } = await admin.from('map_versions').select('original_path, tiles_path').eq('club_id', club.id)
    for (const v of versions ?? []) {
      await admin.storage.from('map-originals').remove([v.original_path])
      if (v.tiles_path) await admin.storage.from('map-tiles').remove([v.tiles_path])
    }
    await admin.from('clubs').delete().eq('id', club.id)
  }
  await deleteUsers(users)
})

test('an admin places a PDF map by matching points on the background map, and can take it away', async ({ browser }) => {
  test.setTimeout(240_000)
  const ada = await createUser('Ada Admin')
  users.push(ada)
  const page = await pageFor(browser, ada)
  await offline(page)
  await page.goto('/')
  await page.getByLabel('Club name').fill(clubName)
  await page.getByRole('button', { name: 'Create club' }).click()
  await expect(page.getByRole('heading', { level: 1, name: clubName })).toBeVisible()
  const clubId = page.url().split('/clubs/')[1] ?? ''

  const pdf = await PDFDocument.create()
  const sheet = pdf.addPage([1180, 640])
  for (const [x, y] of [
    [200, 150],
    [900, 200],
    [600, 500],
  ] as const) {
    sheet.drawCircle({ x, y, size: 12, color: rgb(0, 0, 0) })
  }
  await page.goto(`/clubs/${clubId}/maps`)
  await page
    .getByLabel('Map file')
    .setInputFiles({ name: 'Sentrum.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await pdf.save()) })
  await page.getByLabel('Map scale').fill('15000')
  await page.getByRole('button', { name: 'Upload', exact: true }).click()
  await expect(page.getByText(/^Version 1 · 1:15.000 · PDF$/)).toBeVisible({ timeout: JOB_WAIT })
  await page.getByRole('link', { name: 'Sentrum' }).click()

  const location = page.getByTestId('map-location')
  await expect(location).toHaveText('Not placed yet: PDF maps carry no coordinates.')
  await page.getByRole('link', { name: 'Place on map' }).click()
  await expect(page.getByRole('heading', { name: 'Place Sentrum on the map' })).toBeVisible()
  // Scandinavia before anything is placed; the search takes the map to the place found.
  await page.getByLabel('Find a place').fill('Trondheim')
  await page.getByRole('button', { name: 'Find', exact: true }).click()
  await expect(page.getByText('© OpenStreetMap contributors')).toBeVisible()
  await page.getByRole('button', { name: 'Topo (Kartverket)' }).click()
  await expect(page.getByRole('link', { name: 'Kartverket' })).toBeVisible()
  await page.waitForTimeout(500)

  const own = await page.getByTestId(/^map-viewer/).boundingBox()
  const ground = await page.getByTestId('base-map').boundingBox()
  if (!own || !ground) throw new Error('the maps have no size')
  for (const [fx, fy] of [
    [0.25, 0.3],
    [0.75, 0.35],
    [0.5, 0.75],
  ] as const) {
    await page.mouse.click(own.x + own.width * fx, own.y + own.height * fy)
    await page.waitForTimeout(300)
    await page.mouse.click(ground.x + ground.width * fx, ground.y + ground.height * fy)
    await page.waitForTimeout(300)
  }
  const points = page.getByRole('complementary', { name: 'Points' })
  await expect(points.getByText('Point 3')).toBeVisible()
  await expect(points.getByRole('status')).toHaveText('Enough points. More, spread out, make the fit better.')
  await expect(page.getByTestId('place-fit')).toContainText(/^[\d.]+ m(Good|Rough)/)
  await page.getByLabel('Show your map over the background').check()

  const results = await new AxeBuilder({ page }).include('main').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(results.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(', ')}`)).toEqual([])

  await page.getByRole('button', { name: 'Save placement' }).click()
  await expect(location).toHaveText(/^Placed by hand from 3 points, [\d.]+ m off on average, on .+\.$/)
  const { data: saved } = await admin.from('map_versions').select('placement').eq('club_id', clubId).single()
  const placement = saved?.placement as { epsg: number; points: unknown[] } | null
  expect(placement?.epsg).toBe(32632)
  expect(placement?.points).toHaveLength(3)

  // Placing again starts from the saved points; taking the placement away puts the map off the earth.
  await page.getByRole('link', { name: 'Place again' }).click()
  await expect(points.getByText('Point 3')).toBeVisible()
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: 'Remove the placement' }).click()
  await expect(location).toHaveText('Not placed yet: PDF maps carry no coordinates.')
})
