/// <reference lib="dom" />
// The club's maps on a background map. The maps are put in the database directly (the overview only
// needs where they lie); tiles are answered locally, so the test needs no network.
import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { admin, clientFor, createUser, deleteUsers, pageFor, removeClub, type TestUser } from './users.ts'

const users: TestUser[] = []
const clubs: string[] = []
const suffix = randomUUID().slice(0, 8)

const TILE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mN4+/r/fwAJbgPpDS0WjQAAAABJRU5ErkJggg==', 'base64')
async function offline(page: Page) {
  await page.route(/^https:\/\/(cache\.kartverket\.no|tile\.openstreetmap\.org)\//, route =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE, headers: { 'Access-Control-Allow-Origin': '*' } }),
  )
}

const tiles = (size: number) => ({ extent: { minX: 0, minY: 0, maxX: size, maxY: size }, origin: [0, size], tileSize: 256, levels: [] })

/** A map with one ready version; `place` sets how it lies on the earth. */
async function addMap(clubId: string, name: string, kind: 'ocad' | 'pdf', place: { georef?: object; placement?: object }) {
  const { data: map, error } = await admin.from('maps').insert({ club_id: clubId, name }).select('id').single()
  if (error || !map) throw error
  const { data: version, error: versionError } = await admin
    .from('map_versions')
    .insert({
      map_id: map.id,
      club_id: clubId,
      version: 1,
      kind,
      status: 'ready',
      file_name: `${name}.${kind === 'ocad' ? 'ocd' : 'pdf'}`,
      original_path: `e2e-overview/${randomUUID()}`,
      scale: kind === 'ocad' ? 10000 : 4000,
      tiles: tiles(kind === 'ocad' ? 3000 : 800),
      georef: (place.georef ?? null) as never,
      placement: (place.placement ?? null) as never,
      placed_at: place.placement ? new Date().toISOString() : null,
    })
    .select('id')
    .single()
  if (versionError || !version) throw versionError
  return map.id
}

test.afterAll(async () => {
  for (const id of clubs) await removeClub(id)
  await deleteUsers(users)
})

test('members see the club’s maps on a background map, and never another club’s', async ({ browser }) => {
  test.setTimeout(120_000)
  const [ada, mo, oz] = [await createUser('Ada Admin'), await createUser('Mo Member'), await createUser('Oz Other')]
  users.push(ada, mo, oz)
  const { data: clubId } = await (await clientFor(ada)).rpc('create_club', { club_name: `E2E map overview ${suffix}` })
  const { data: otherId } = await (await clientFor(oz)).rpc('create_club', { club_name: `E2E other club ${suffix}` })
  if (!clubId || !otherId) throw new Error('no clubs')
  clubs.push(clubId, otherId)
  await admin.from('club_members').insert({ club_id: clubId, user_id: mo.id, role: 'member' })

  // Near Trondheim: an OCAD map placed by its own coordinates, a PDF placed by hand, one not placed.
  await addMap(clubId, 'Granåsen nord', 'ocad', {
    georef: { epsg: 32632, easting: 566_000, northing: 7_032_000, grivationDeg: 1.5, ocadGridId: null },
  })
  const sentrum = await addMap(clubId, 'Sentrum', 'pdf', {
    placement: { epsg: 32632, transform: { a: 1, b: 0, tx: 569_500, ty: 7_034_500 }, method: 'points', rms: 1.2, points: [] },
  })
  await addMap(clubId, 'Storskogen', 'pdf', {})
  await addMap(otherId, 'Hemmelig skog', 'pdf', {
    placement: { epsg: 32632, transform: { a: 1, b: 0, tx: 567_000, ty: 7_033_000 }, method: 'points', rms: 1, points: [] },
  })

  const page = await pageFor(browser, mo)
  await offline(page)
  await page.goto(`/clubs/${clubId}/maps`)
  await page.getByRole('button', { name: 'Map', exact: true }).click()
  await expect(page).toHaveURL(/view=map/)
  const placed = page.getByRole('region', { name: 'On the map' })
  await expect(placed.getByRole('button')).toHaveText(['Granåsen nord1:10 000', 'Sentrum1:4 000'])
  const unplaced = page.getByRole('region', { name: 'Not placed yet' })
  await expect(unplaced.getByRole('link', { name: 'Storskogen' })).toBeVisible()
  // Members cannot place maps; other clubs' maps are nowhere.
  await expect(unplaced.getByRole('link', { name: /Place on map/ })).toHaveCount(0)
  await expect(page.getByText('Hemmelig skog')).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Kartverket' })).toBeVisible()

  // Picking a map by name shows its card; closing it and clicking its outline shows it again.
  await placed.getByRole('button', { name: /Granåsen nord/ }).click()
  const card = page.getByRole('region', { name: 'Granåsen nord' })
  await expect(card.getByText('Placed from the OCAD file (UTM zone 32N)')).toBeVisible()
  await expect(card.getByRole('link', { name: 'Open Granåsen nord' })).toBeVisible()
  await card.getByRole('button', { name: 'Close' }).click()
  await expect(card).toHaveCount(0)
  await page.waitForTimeout(500)
  const box = await page.getByTestId('maps-overview').boundingBox()
  if (!box) throw new Error('no map')
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(card).toBeVisible()

  const results = await new AxeBuilder({ page }).include('main').withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
  expect(results.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(', ')}`)).toEqual([])

  await card.getByRole('link', { name: 'Open Granåsen nord' }).click()
  await expect(page).toHaveURL(new RegExp(`/clubs/${clubId}/maps/[0-9a-f-]{36}$`))

  // On a phone the lists come under the map, with nothing wider than the screen.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/clubs/${clubId}/maps?view=map`)
  await expect(page.getByTestId('maps-overview')).toBeVisible()
  await expect(placed).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)

  // Admins can place the others, and get from a map's page to it on the club map.
  const adaPage = await pageFor(browser, ada)
  await offline(adaPage)
  await adaPage.goto(`/clubs/${clubId}/maps?view=map`)
  await expect(adaPage.getByRole('link', { name: 'Place on map: Storskogen' })).toHaveAttribute(
    'href',
    /\/maps\/[0-9a-f-]{36}\/place\/[0-9a-f-]{36}$/,
  )
  await adaPage.goto(`/clubs/${clubId}/maps/${sentrum}`)
  await expect(adaPage.getByTestId('map-location')).toHaveText(/^Placed by hand from/)
  await adaPage.getByRole('link', { name: 'Show on club map' }).click()
  await expect(adaPage).toHaveURL(new RegExp(`view=map&map=${sentrum}`))
  await expect(adaPage.getByRole('region', { name: 'Sentrum' }).getByText('Placed by hand')).toBeVisible()
})
