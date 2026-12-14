import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { courseById, type EventDoc, type PrintSettings, parseDoc, printSettingsOf } from '@course-setter/core'
import { expect, type Page, test } from '@playwright/test'
import { admin, clubWithPdfMap, createUser, deleteUsers, pageFor, pdfMap, removeClub, type TestUser } from './users.ts'

const users: TestUser[] = []
const clubs: string[] = []

test.afterAll(async () => {
  for (const id of clubs) await removeClub(id)
  await deleteUsers(users)
})

async function clickMap(page: Page, fx: number, fy: number) {
  const box = await page.getByTestId('editor-map').boundingBox()
  if (!box) throw new Error('editor map has no size')
  await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy)
  await page.waitForTimeout(150)
}

const tool = (page: Page, name: string) => page.getByRole('toolbar', { name: 'Tools' }).getByRole('button', { name, exact: true })

async function newCourse(page: Page, name: string) {
  await page.getByRole('button', { name: 'New course' }).click()
  await page.getByPlaceholder('Course name').fill(name)
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Course', exact: true })).toHaveValue(/.+/)
}

/** Chooses a course (or All controls) in the course picker, by the start of its name. */
async function pick(page: Page, name: string) {
  const picker = page.getByRole('combobox', { name: 'Course', exact: true })
  const option = picker.locator('option').filter({ hasText: new RegExp(`^${name}( ·| \\()`) })
  await picker.selectOption((await option.getAttribute('value')) ?? '')
}

async function waitSaved(page: Page) {
  await expect(page.getByTestId('save-status')).toHaveText(/^Saved/, { timeout: 15_000 })
}

/** Wait for the change just made to be saved (autosave waits 1.5 s before saving). */
async function waitChangeSaved(page: Page) {
  await expect(page.getByTestId('save-status')).not.toHaveText(/^Saved/)
  await waitSaved(page)
}

const widthOf = (s: PrintSettings) => (s.orientation === 'landscape' ? 1 : 0) + (s.paper === 'A3' ? 2 : 0)
const WIDTHS = [210, 297, 297, 420]

/** The print settings a course prints with, as saved: its own, or the event's shared page. */
async function savedPrint(clubId: string, courseName: string): Promise<PrintSettings | undefined> {
  const { data } = await admin.from('events').select('doc').eq('club_id', clubId).single()
  const doc = data?.doc ? parseDoc(data.doc, 15000) : undefined
  const course = doc?.courses.find(c => c.name === courseName)
  return doc && course ? printSettingsOf(doc, courseById(doc, course.id), 'Tuesday training') : undefined
}

/**
 * Where the page is on screen: the label above the frame sits on its top-left corner, and the view is
 * fitted to the page, so its centre is the map's centre (shifted by the fit's extra top padding).
 */
async function pageOnScreen(page: Page, widthMm: number) {
  const map = await page.getByTestId('print-map').boundingBox()
  const label = await page.getByTestId('print-page-label').boundingBox()
  if (!map || !label) throw new Error('no print map')
  const centre = { x: map.x + map.width / 2, y: map.y + (map.height + 16) / 2 }
  const left = label.x
  const top = label.y + label.height
  return { centre, left, top, pxPerMm: (centre.x - left) / (widthMm / 2) }
}

test('the print view: place the page and the description sheet, keep them, and download the PDF', async ({ browser }) => {
  test.setTimeout(180_000)
  const ada = await createUser('Ada Admin')
  users.push(ada)
  // A PDF map: printed as vector, so the PDF is made in seconds and keeps the worker free for other tests.
  const { clubId } = await clubWithPdfMap(ada, `E2E print ${randomUUID().slice(0, 8)}`, pdfMap(420, 297), 15000)
  clubs.push(clubId)

  const page = await pageFor(browser, ada)
  await page.goto(`/clubs/${clubId}/events`)
  await page.getByLabel('Name').fill('Tuesday training')
  await page.getByRole('button', { name: 'Create event' }).click()
  await expect(page.getByTestId('editor-map')).toBeVisible()
  // No course yet: nothing to print.
  await expect(page.getByRole('button', { name: 'Print', exact: true })).toBeDisabled()

  await newCourse(page, 'H21')
  await tool(page, 'Start').click()
  await clickMap(page, 0.3, 0.5)
  await tool(page, 'Control').click()
  await clickMap(page, 0.45, 0.45)
  await tool(page, 'Finish').click()
  await clickMap(page, 0.6, 0.55)
  await newCourse(page, 'D16')
  await tool(page, 'Start').click()
  await clickMap(page, 0.3, 0.5)
  await tool(page, 'Control').click()
  await clickMap(page, 0.5, 0.6)
  await waitSaved(page)

  // The print view shows the page of the course being edited.
  const courses = page.getByRole('combobox', { name: 'Course', exact: true })
  await courses.selectOption((await courses.locator('option', { hasText: 'H21' }).getAttribute('value')) ?? '')
  await page.getByRole('button', { name: 'Print', exact: true }).click()
  await expect(page).toHaveURL(/mode=print/)
  const toolbar = page.getByRole('toolbar', { name: 'Page' })
  const panel = page.getByRole('complementary', { name: 'Print' })
  await expect(courses.locator('option:checked')).toHaveText(/^H21 · /)
  await expect(page.getByTestId('print-map')).toBeVisible()
  // Nothing is saved until the page is changed.
  await expect(toolbar.getByRole('button', { name: 'Reset page' })).toBeDisabled()

  // A3 for all courses: they share one page (both courses together are wide: landscape).
  await expect(panel.getByRole('radio', { name: 'All courses' })).toBeChecked()
  await panel.getByText('A3', { exact: true }).click()
  await expect(panel.getByRole('radio', { name: 'A3' })).toBeChecked()
  await waitChangeSaved(page)
  expect(await savedPrint(clubId, 'H21')).toMatchObject({ paper: 'A3', orientation: 'landscape' })
  expect(await savedPrint(clubId, 'D16')).toMatchObject({ paper: 'A3', orientation: 'landscape' })
  await expect(page.getByTestId('print-page-label')).toHaveText(/^H21 · A3 landscape · 1:15\s000$/)
  await expect(toolbar.getByRole('button', { name: 'Reset page' })).toBeEnabled()

  // D16 on A4 on its own: H21 keeps A3, and D16 says it has its own page until it uses the shared one again.
  await pick(page, 'D16')
  await panel.getByText('Only D16', { exact: true }).click()
  await panel.getByText('A4', { exact: true }).click()
  await waitChangeSaved(page)
  expect(await savedPrint(clubId, 'D16')).toMatchObject({ paper: 'A4' })
  expect(await savedPrint(clubId, 'H21')).toMatchObject({ paper: 'A3' })
  await expect(page.getByTestId('print-own')).toHaveText('This course has its own page')
  await toolbar.getByRole('button', { name: 'Use the shared page' }).click()
  await waitChangeSaved(page)
  expect(await savedPrint(clubId, 'D16')).toMatchObject({ paper: 'A3' })
  await expect(page.getByTestId('print-own')).toHaveCount(0)
  await panel.getByText('All courses', { exact: true }).click()
  await pick(page, 'H21')

  // Drag the page (shown whole): it shows what is under it after the move.
  await toolbar.getByRole('button', { name: 'Whole page' }).click()
  const before = (await savedPrint(clubId, 'H21')) as PrintSettings
  const width = WIDTHS[widthOf(before)] ?? 0
  let at = await pageOnScreen(page, width)
  await page.mouse.move(at.centre.x, at.centre.y)
  await page.mouse.down()
  await page.mouse.move(at.centre.x + 40, at.centre.y + 10, { steps: 5 })
  await page.mouse.move(at.centre.x + 80, at.centre.y + 20, { steps: 5 })
  await page.mouse.up()
  await waitChangeSaved(page)
  const moved = (await savedPrint(clubId, 'H21')) as PrintSettings
  // 80 px right, 20 px down, in ground metres at 1:15 000.
  const metres = (px: number) => (px / at.pxPerMm) * 15
  expect(moved.center[0] - before.center[0]).toBeCloseTo(metres(80), -1)
  expect(moved.center[1] - before.center[1]).toBeCloseTo(-metres(20), -1)

  // Drag the description sheet 30 mm to the right and 10 mm down on the page (or as far as it goes).
  await page.reload()
  await expect(page.getByTestId('print-map')).toBeVisible()
  await page.waitForTimeout(500)
  at = await pageOnScreen(page, width)
  const sheet = moved.layout.find(e => e.kind === 'descriptions')?.at ?? [0, 0]
  const grab = { x: at.left + (sheet[0] + 5) * at.pxPerMm, y: at.top + (sheet[1] + 5) * at.pxPerMm }
  await page.mouse.move(grab.x, grab.y)
  await page.mouse.down()
  await page.mouse.move(grab.x + 15 * at.pxPerMm, grab.y + 5 * at.pxPerMm, { steps: 5 })
  await page.mouse.move(grab.x + 30 * at.pxPerMm, grab.y + 10 * at.pxPerMm, { steps: 5 })
  await page.mouse.up()
  await waitChangeSaved(page)
  const placed = (await savedPrint(clubId, 'H21')) as PrintSettings
  expect(placed.center).toEqual(moved.center)
  const after = placed.layout.find(e => e.kind === 'descriptions')?.at ?? [0, 0]
  expect(after[0] - sheet[0]).toBeCloseTo(30, -0.5)
  expect(after[1] - sheet[1]).toBeCloseTo(10, -0.5)

  // Undo puts the sheet back.
  await page.keyboard.press('Control+z')
  await waitChangeSaved(page)
  expect((await savedPrint(clubId, 'H21'))?.layout).toEqual(moved.layout)

  // One PDF with both courses and the page of every control.
  await panel.getByRole('tab', { name: 'Output' }).click()
  await panel.getByRole('checkbox', { name: /^D16/ }).check()
  await panel.getByRole('checkbox', { name: /^All controls/ }).check()
  await expect(panel.getByText('3 of 3 selected')).toBeVisible()
  await panel.getByRole('button', { name: 'Make PDF of 3 pages' }).click()
  await expect(panel.getByText('Making a PDF of H21, D16, All controls…')).toBeVisible()
  const download = panel.getByRole('button', { name: 'Download Tuesday training.pdf' })
  await expect(download).toBeVisible({ timeout: 90_000 })
  const [file] = await Promise.all([page.waitForEvent('download'), download.click()])
  expect(file.suggestedFilename()).toBe('Tuesday training.pdf')
  const bytes = readFileSync(await file.path())
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')

  // The course data as IOF XML, made in the browser, and the Livelox how-to.
  const [xmlFile] = await Promise.all([page.waitForEvent('download'), panel.getByRole('button', { name: 'Download IOF XML' }).click()])
  expect(xmlFile.suggestedFilename()).toBe('Tuesday training.xml')
  const xml = readFileSync(await xmlFile.path(), 'utf8')
  expect(xml).toContain('<CourseData xmlns="http://www.orienteering.org/datastandard/3.0" iofVersion="3.0"')
  expect([...xml.matchAll(/<Course>\s*<Name>([^<]+)<\/Name>/g)].map(m => m[1])).toEqual(['H21', 'D16'])
  // D16 has no finish yet, but a start and a control are two stops: it is in the file.
  await expect(panel.getByText(/^Left out/)).toHaveCount(0)
  const [help] = await Promise.all([
    page.waitForEvent('popup'),
    panel.getByRole('link', { name: 'How to put a training on Livelox' }).click(),
  ])
  await expect(help.getByRole('heading', { name: 'Put a training on Livelox' })).toBeVisible()
  await help.close()

  // The page of every control: chosen like a course, its sheet can be left off, and it is kept in the event.
  await pick(page, 'All controls')
  await expect(page.getByTestId('print-page-label')).toHaveText(/^All controls · /)
  await panel.getByRole('tab', { name: 'Symbols and look' }).click()
  await panel.getByRole('checkbox', { name: 'Description sheet' }).uncheck()
  await waitChangeSaved(page)
  const { data: withAll } = await admin.from('events').select('doc').eq('club_id', clubId).single()
  expect((withAll?.doc as EventDoc | undefined)?.allControls?.print?.layout).toEqual([])
  await pick(page, 'H21')

  // Back to Courses, with the mode switch.
  await page.getByRole('group', { name: 'Mode' }).getByRole('button', { name: 'Courses' }).click()
  await expect(page.getByTestId('editor-map')).toBeVisible()
  await expect(page).not.toHaveURL(/mode=print/)

  // Scale and description size are chosen on the page. Leaving the event straight after a change saves
  // it, and opening the event again starts from it, without a conflict.
  await page.getByRole('button', { name: 'Print', exact: true }).click()
  await panel.getByRole('combobox', { name: 'Scale' }).selectOption('10000')
  await panel.getByRole('tab', { name: 'Symbols and look' }).click()
  await panel.getByRole('combobox', { name: 'Description size' }).selectOption('7')
  await page.getByRole('link', { name: 'Events', exact: true }).click()
  await page.getByRole('link', { name: 'Tuesday training' }).first().click()
  await page.getByRole('button', { name: 'Print', exact: true }).click()
  await expect(page.getByTestId('print-page-label')).toHaveText(/^H21 · A3 landscape · 1:10\s000$/)
  await panel.getByRole('tab', { name: 'Symbols and look' }).click()
  await expect(panel.getByRole('combobox', { name: 'Description size' })).toHaveValue('7')
  const { data } = await admin.from('events').select('doc').eq('club_id', clubId).single()
  const saved = data?.doc as EventDoc | undefined
  expect(saved?.courses.find(c => c.name === 'H21')).toMatchObject({ printScale: 10000, descriptionCellSize: 7 })
  await panel.getByRole('combobox', { name: 'Description size' }).selectOption('6.5')
  await waitChangeSaved(page)
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // Any scale can be typed; it joins the list. A wrong one is not taken.
  await panel.getByRole('tab', { name: 'Page' }).click()
  await panel.getByRole('combobox', { name: 'Scale' }).selectOption('other')
  await panel.getByRole('textbox', { name: 'Scale' }).fill('1:120')
  await panel.getByRole('textbox', { name: 'Scale' }).press('Enter')
  await expect(panel.getByRole('textbox', { name: 'Scale' })).toHaveAttribute('aria-invalid', 'true')
  await panel.getByRole('textbox', { name: 'Scale' }).fill('12 500')
  await panel.getByRole('textbox', { name: 'Scale' }).press('Enter')
  await expect(panel.getByRole('combobox', { name: 'Scale' })).toHaveValue('12500')
  await expect(page.getByTestId('print-page-label')).toHaveText(/ · 1:12\s500$/)

  // Fit course keeps a scale the course fits at, and centres the page on the course.
  await toolbar.getByRole('button', { name: 'Fit course' }).click()
  await expect(page.getByTestId('print-page-label')).toHaveText(/ · 1:12\s500$/)
  await waitChangeSaved(page)
  const { data: fitted } = await admin.from('events').select('doc').eq('club_id', clubId).single()
  expect((fitted?.doc as EventDoc | undefined)?.courses.find(c => c.name === 'H21')?.printScale).toBe(12500)
})

test('switching mode keeps the course, the selection and the map view', async ({ browser }) => {
  test.setTimeout(120_000)
  const ada = await createUser('Ada Admin')
  users.push(ada)
  const { clubId } = await clubWithPdfMap(ada, `E2E modes ${randomUUID().slice(0, 8)}`, pdfMap(420, 297), 15000)
  clubs.push(clubId)

  const page = await pageFor(browser, ada)
  await page.goto(`/clubs/${clubId}/events`)
  await page.getByLabel('Name').fill('Tuesday training')
  await page.getByRole('button', { name: 'Create event' }).click()
  await expect(page.getByTestId('editor-map')).toBeVisible()
  await newCourse(page, 'H21')
  await tool(page, 'Start').click()
  await clickMap(page, 0.3, 0.5)
  await tool(page, 'Control').click()
  await clickMap(page, 0.5, 0.6)
  await newCourse(page, 'D16')
  await pick(page, 'H21')
  const course = await page.getByRole('combobox', { name: 'Course', exact: true }).inputValue()

  // The control selected, and the map zoomed in on it.
  await tool(page, 'Select').click()
  await clickMap(page, 0.5, 0.6)
  await expect(page.getByRole('textbox', { name: 'Code' })).toHaveValue('31')
  const map = page.getByTestId('editor-map')
  const box = await map.boundingBox()
  if (!box) throw new Error('editor map has no size')
  const fitted = await map.getAttribute('data-view')
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.6)
  await page.mouse.wheel(0, -400)
  await expect(map).not.toHaveAttribute('data-view', fitted ?? '')
  await page.waitForTimeout(500)
  const view = (await map.getAttribute('data-view')) ?? ''
  expect(view).not.toBe('')

  // Print and Layout show the same spot and the same course.
  const modes = page.getByRole('group', { name: 'Mode' })
  const picker = page.getByRole('combobox', { name: 'Course', exact: true })
  await modes.getByRole('button', { name: 'Print' }).click()
  await expect(page.getByTestId('print-map')).toHaveAttribute('data-view', view)
  await expect(picker).toHaveValue(course)
  await modes.getByRole('button', { name: 'Layout' }).click()
  await expect(page).toHaveURL(/mode=layout/)
  await expect(page.getByRole('complementary', { name: 'Layout' })).toBeVisible()
  await expect(page.getByTestId('print-map')).toHaveAttribute('data-view', view)
  await expect(picker).toHaveValue(course)

  // Back in Courses: the same course, the control still selected, the same view.
  await modes.getByRole('button', { name: 'Courses' }).click()
  await expect(map).toHaveAttribute('data-view', view)
  await expect(picker).toHaveValue(course)
  await expect(page.getByRole('textbox', { name: 'Code' })).toHaveValue('31')
})
