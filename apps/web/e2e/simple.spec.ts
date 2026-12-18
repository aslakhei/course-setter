import AxeBuilder from '@axe-core/playwright'
import type { EventDoc, Point } from '@course-setter/core'
import { expect, type Page, test } from '@playwright/test'
import { admin, clubWithPdfMap, createUser, deleteUsers, pageFor, pdfMap, removeClub, type TestUser } from './users.ts'

const users: TestUser[] = []
const clubs: string[] = []

test.afterAll(async () => {
  for (const id of clubs) await removeClub(id)
  await deleteUsers(users)
})

async function saved(eventId: string): Promise<EventDoc> {
  const { data } = await admin.from('events').select('doc').eq('id', eventId).single()
  return data?.doc as EventDoc
}

async function waitSaved(page: Page) {
  await expect(page.getByTestId('save-status')).not.toHaveText(/^Saved/)
  await expect(page.getByTestId('save-status')).toHaveText(/^Saved/, { timeout: 15_000 })
}

async function levelOf(userId: string): Promise<string> {
  const { data } = await admin.from('profiles').select('editor_level').eq('id', userId).single()
  return data?.editor_level ?? ''
}

/** Where a ground point is on screen, from the editor map's view (`data-view`: centre x, centre y, metres per pixel). */
async function onScreen(page: Page, [gx, gy]: Point): Promise<[number, number]> {
  const map = page.getByTestId('editor-map')
  const box = await map.boundingBox()
  const [cx, cy, resolution] = ((await map.getAttribute('data-view')) ?? '').split(',').map(Number)
  if (!box || cx === undefined || cy === undefined || !resolution) throw new Error('editor map has no view')
  return [box.x + box.width / 2 + (gx - cx) / resolution, box.y + box.height / 2 - (gy - cy) / resolution]
}

async function dragOnMap(page: Page, from: Point, by: [number, number]) {
  const [x, y] = await onScreen(page, from)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + by[0] / 2, y + by[1] / 2, { steps: 5 })
  await page.mouse.move(x + by[0], y + by[1], { steps: 5 })
  // Held still before letting go: a pan then stops at once instead of gliding on (the view the next
  // drag is placed by is written when the map stops).
  await page.waitForTimeout(250)
  await page.mouse.up()
  await page.waitForTimeout(250)
}

/**
 * A course with a start, a control, a crossing point and a finish; a short course with a page layout of
 * its own; a bend, a first aid post and outlined numbers.
 */
const madeInAdvanced = (): EventDoc => ({
  schemaVersion: 1,
  standard: 'isom',
  controls: [
    { id: 's', kind: 'start', code: null, position: [1100, 1000] },
    { id: 'a', kind: 'control', code: 31, position: [1400, 1000] },
    { id: 'x', kind: 'crossingPoint', code: null, position: [1700, 1150] },
    { id: 'f', kind: 'finish', code: null, position: [1900, 1000] },
  ],
  courses: [
    {
      id: 'K',
      name: 'Long',
      controls: ['s', 'a', 'x', 'f'],
      printScale: 10000,
      bends: { 'a>x': [[1550, 1300]] },
      numberPositions: {},
    },
    {
      id: 'L',
      name: 'Short',
      controls: ['s', 'a', 'f'],
      printScale: 10000,
      bends: {},
      numberPositions: {},
      print: { paper: 'A4', orientation: 'landscape', center: [1500, 1000], margin: 5, layout: [], ownLayout: { elements: [] } },
    },
  ],
  specials: [{ id: 'aid', kind: 'firstAid', points: [[1300, 700]] }],
  numberOutline: true,
})

test('a new user edits in Simple: the basics only, Advanced content shown, locked and kept, switching stored', async ({ browser }) => {
  test.setTimeout(240_000)
  const ada = await createUser('Ada Admin', 'simple')
  users.push(ada)
  expect(await levelOf(ada.id)).toBe('simple')
  const { clubId, mapVersionId } = await clubWithPdfMap(ada, 'Simple club', pdfMap(300, 200), 10000)
  clubs.push(clubId)
  const doc = madeInAdvanced()
  const created = await admin
    .from('events')
    .insert({ club_id: clubId, name: 'Night', map_version_id: mapVersionId, doc, created_by: ada.id })
    .select('id')
    .single()
  if (created.error) throw created.error
  const eventId = created.data.id
  await admin.from('event_revisions').insert({ event_id: eventId, revision: 1, doc })

  const page = await pageFor(browser, ada)
  await page.setViewportSize({ width: 1500, height: 950 })
  await page.goto(`/clubs/${clubId}/events/${eventId}`)
  const level = page.getByRole('group', { name: 'Editor' })
  await expect(level.getByRole('button', { name: 'Simple' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('combobox', { name: 'Course' }).selectOption('K')

  // Courses: start, control and finish; no special symbols, no bends, and their keys do nothing.
  const tools = page.getByRole('toolbar', { name: 'Tools' })
  for (const name of ['Select', 'Start', 'Control', 'Finish']) await expect(tools.getByRole('button', { name, exact: true })).toBeVisible()
  await expect(tools.getByRole('button', { name: /Special symbols/ })).toHaveCount(0)
  await expect(tools.getByRole('button', { name: 'Bend leg' })).toHaveCount(0)
  await page.getByRole('heading', { level: 1 }).click()
  await page.keyboard.press('a')
  await page.keyboard.press('x')
  await expect(tools.getByRole('button', { name: 'Select', exact: true })).toHaveAttribute('aria-pressed', 'true')

  // The note lists what was made in Advanced.
  const panel = page.getByRole('complementary', { name: 'Courses' })
  const note = panel.getByTestId('advanced-note')
  await expect(note).toContainText(
    '1 special symbol, 1 crossing point, 1 bend in a leg, own page layout for Short, outlined control numbers.',
  )

  // The crossing point is in the list, but cannot be selected, moved in the course or removed.
  const stops = panel.getByRole('list', { name: 'Long' })
  await expect(stops.getByRole('button', { name: /Crossing point/ })).toBeDisabled()
  await expect(stops.getByRole('button', { name: 'Remove Crossing point from the course' })).toHaveCount(0)
  await expect(stops.getByRole('button', { name: 'Remove Code 31 from the course' })).toBeVisible()

  // On the map, a drag on the first aid post, the crossing point or the bend pans instead; Delete removes nothing.
  for (const point of [
    [1300, 700],
    [1700, 1150],
    [1550, 1300],
  ] as Point[]) {
    await dragOnMap(page, point, [40, 30])
    await page.keyboard.press('Delete')
  }
  // A control is dragged as ever.
  await dragOnMap(page, [1400, 1000], [30, 0])
  await waitSaved(page)
  let now = await saved(eventId)
  expect(now.controls.find(c => c.id === 'a')?.position[0]).toBeGreaterThan(1400)
  expect(now.specials).toEqual(doc.specials)
  expect(now.controls.find(c => c.id === 'x')).toEqual(doc.controls[2])
  expect(now.courses[0]?.bends).toEqual(doc.courses[0]?.bends)
  expect(now.courses[0]?.controls).toEqual(['s', 'a', 'x', 'f'])

  // The shortcut list has the Simple keys only.
  await page.keyboard.press('?')
  const list = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
  await expect(list.getByRole('definition').filter({ hasText: /^Start \(/ })).toHaveCount(1)
  await expect(list.getByRole('definition').filter({ hasText: /^Bend leg/ })).toHaveCount(0)
  await list.getByRole('button', { name: 'Close' }).click()

  // Print: Page and Output; changes go to every course; no description size, files or course data.
  const modes = page.getByRole('group', { name: 'Mode' })
  await modes.getByRole('button', { name: 'Print' }).click()
  const print = page.getByRole('complementary', { name: 'Print' })
  await expect(print.getByRole('tab')).toHaveText(['Page', 'Output'])
  await expect(print.getByRole('group', { name: 'Applies to' })).toHaveCount(0)
  await expect(print.getByRole('checkbox', { name: 'Description sheet' })).toBeChecked()
  // The description sheet goes off on every page, not only the shown one.
  await print.getByRole('checkbox', { name: 'Description sheet' }).uncheck()
  await waitSaved(page)
  now = await saved(eventId)
  for (const settings of [now.courses[0]?.print, now.courses[1]?.print, now.allControls?.print])
    expect(settings?.layout.some(e => e.kind === 'descriptions')).toBe(false)
  await expect(print.getByTestId('advanced-note')).toBeVisible()
  await print.getByRole('tab', { name: 'Output' }).click()
  await expect(print.getByRole('heading', { name: 'Course data (IOF XML)' })).toHaveCount(0)
  await expect(print.getByRole('group', { name: 'Files' })).toHaveCount(0)
  await expect(print.getByRole('button', { name: /Make PDF/ })).toBeVisible()

  // Layout: a ready-made layout for every course, nothing to add or edit by hand.
  await modes.getByRole('button', { name: 'Layout' }).click()
  const layout = page.getByRole('complementary', { name: 'Layout' })
  await expect(layout.getByRole('tab')).toHaveCount(0)
  await expect(page.getByRole('toolbar', { name: 'Add' })).toHaveCount(0)
  await expect(layout.getByTestId('keeps-own-layout')).toHaveCount(0)
  // Short keeps the layout of its own made in Advanced, and says so.
  const picker = page.getByRole('combobox', { name: 'Course' })
  await picker.selectOption('L')
  await expect(layout.getByTestId('keeps-own-layout')).toContainText('Short has a page layout of its own')
  await layout.getByRole('button', { name: 'Choose a layout' }).click()
  const gallery = page.getByRole('dialog')
  await expect(gallery.getByText(/Short has a page layout of its own/)).toBeVisible()
  await expect(gallery.getByText('Use for')).toHaveCount(0)
  await expect(gallery.getByLabel('Save the current layout as a template')).toHaveCount(0)
  await gallery.getByRole('button', { name: 'Use this template' }).click()
  await expect(gallery).toHaveCount(0)
  await waitSaved(page)
  now = await saved(eventId)
  expect(now.printLayout?.elements.length).toBeGreaterThan(0)
  expect(now.courses[0]?.print?.ownLayout).toBeUndefined()
  expect(now.courses[1]?.print?.ownLayout).toEqual({ elements: [] })
  await picker.selectOption('K')

  // Accessible in Simple, the note included.
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .include('aside')
    .include('header')
    .analyze()
  expect(result.violations.map(v => v.id)).toEqual([])

  // The note switches to Advanced, which is stored: after a reload everything is back.
  await layout.getByRole('button', { name: 'Switch to Advanced' }).click()
  await expect(level.getByRole('button', { name: 'Advanced' })).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => levelOf(ada.id)).toBe('advanced')
  await page.reload()
  await expect(level.getByRole('button', { name: 'Advanced' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('complementary', { name: 'Layout' }).getByRole('tab', { name: 'Layers' })).toBeVisible()
  await expect(page.getByTestId('advanced-note')).toHaveCount(0)
  await modes.getByRole('button', { name: 'Courses' }).click()
  await tools.getByRole('button', { name: 'Bend leg' }).click()
  await expect(tools.getByRole('button', { name: 'Bend leg' })).toHaveAttribute('aria-pressed', 'true')

  // And back to Simple from the header: the Bend leg tool is let go of; nothing made in Advanced was lost.
  await level.getByRole('button', { name: 'Simple' }).click()
  await expect.poll(() => levelOf(ada.id)).toBe('simple')
  await expect(tools.getByRole('button', { name: 'Bend leg' })).toHaveCount(0)
  await expect(tools.getByRole('button', { name: 'Select', exact: true })).toHaveAttribute('aria-pressed', 'true')
  now = await saved(eventId)
  expect(now.specials).toEqual(doc.specials)
  expect(now.numberOutline).toBe(true)
  expect(now.controls.map(c => c.kind)).toEqual(['start', 'control', 'crossingPoint', 'finish'])
})

test('Simple layouts: pick a template, then fill in its title, date and note', async ({ browser }) => {
  test.setTimeout(180_000)
  const cy = await createUser('Cy Setter', 'simple')
  users.push(cy)
  const { clubId, mapVersionId } = await clubWithPdfMap(cy, 'Layout club', pdfMap(300, 200), 10000)
  clubs.push(clubId)
  const doc: EventDoc = {
    schemaVersion: 1,
    standard: 'isom',
    controls: [
      { id: 's', kind: 'start', code: null, position: [1100, 1000] },
      { id: 'a', kind: 'control', code: 31, position: [1400, 1000] },
      { id: 'f', kind: 'finish', code: null, position: [1900, 1000] },
    ],
    courses: [{ id: 'K', name: 'Long', controls: ['s', 'a', 'f'], printScale: 10000, bends: {}, numberPositions: {} }],
    specials: [],
  }
  const created = await admin
    .from('events')
    .insert({ club_id: clubId, name: 'Night', map_version_id: mapVersionId, doc, created_by: cy.id })
    .select('id')
    .single()
  if (created.error) throw created.error
  const eventId = created.data.id
  await admin.from('event_revisions').insert({ event_id: eventId, revision: 1, doc })

  const page = await pageFor(browser, cy)
  await page.setViewportSize({ width: 1500, height: 950 })
  await page.goto(`/clubs/${clubId}/events/${eventId}?mode=layout`)
  const layout = page.getByRole('complementary', { name: 'Layout' })

  // A template for every course, chosen in the gallery.
  await layout.getByRole('button', { name: 'Choose a layout' }).click()
  const gallery = page.getByRole('dialog', { name: 'Templates' })
  await gallery.getByRole('button', { name: /^Ribbons/ }).click()
  await gallery.getByRole('button', { name: 'Use this template' }).click()
  await expect(gallery).toHaveCount(0)
  await waitSaved(page)
  const applied = await saved(eventId)
  expect(applied.printLayout?.mapArea?.bands?.length).toBeGreaterThan(0)
  expect(applied.printLayout?.elements.some(e => e.kind === 'text' && e.text === '{note}')).toBe(true)

  // Its texts in the short form under it: the title and date are the event's, the note the document's.
  const texts = layout.getByRole('region', { name: 'Texts on the page' })
  await expect(texts.getByLabel('Title')).toHaveValue('Night')
  await texts.getByLabel('Title').fill('Autumn cup, round 3')
  await texts.getByLabel('Title').press('Enter')
  await texts.getByLabel('Date').fill('2026-12-24')
  await texts.getByLabel('Note').fill('Water at control 4. Bring a headlamp.')
  await texts.getByLabel('Note').blur()
  await waitSaved(page)
  expect((await saved(eventId)).printNote).toBe('Water at control 4. Bring a headlamp.')
  await expect
    .poll(async () => (await admin.from('events').select('name, event_date').eq('id', eventId).single()).data)
    .toEqual({ name: 'Autumn cup, round 3', event_date: '2026-12-24' })
  // The editor's header follows the new title at once.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Autumn cup, round 3')

  // A blank title is not taken; after a reload the form shows what was saved.
  await texts.getByLabel('Title').fill('  ')
  await texts.getByLabel('Title').press('Enter')
  await expect(texts.getByLabel('Title')).toHaveValue('Autumn cup, round 3')
  await page.reload()
  await expect(texts.getByLabel('Title')).toHaveValue('Autumn cup, round 3')
  await expect(texts.getByLabel('Date')).toHaveValue('2026-12-24')
  await expect(texts.getByLabel('Note')).toHaveValue('Water at control 4. Bring a headlamp.')

  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).include('aside').analyze()
  expect(result.violations.map(v => v.id)).toEqual([])
})

test('the account page switches the editor level', async ({ browser }) => {
  const bo = await createUser('Bo Member', 'simple')
  users.push(bo)
  const page = await pageFor(browser, bo)
  await page.goto('/account')
  const level = page.getByRole('region', { name: 'Editor' }).getByRole('group', { name: 'Editor' })
  await expect(level.getByRole('button', { name: 'Simple' })).toHaveAttribute('aria-pressed', 'true')
  await level.getByRole('button', { name: 'Advanced' }).click()
  await expect.poll(() => levelOf(bo.id)).toBe('advanced')
  await page.reload()
  await expect(level.getByRole('button', { name: 'Advanced' })).toHaveAttribute('aria-pressed', 'true')
})
