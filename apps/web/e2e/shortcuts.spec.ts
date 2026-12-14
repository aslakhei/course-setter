import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import type { EventDoc } from '@course-setter/core'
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

async function waitSaved(page: Page) {
  await expect(page.getByTestId('save-status')).toHaveText(/^Saved/, { timeout: 15_000 })
}

test('keyboard shortcuts: tools, last tool, Ctrl+click, zoom, Space+drag, modes and the list', async ({ browser }) => {
  test.setTimeout(120_000)
  const ada = await createUser('Ada Admin')
  users.push(ada)
  const { clubId } = await clubWithPdfMap(ada, `E2E keys ${randomUUID().slice(0, 8)}`, pdfMap(420, 297), 15000)
  clubs.push(clubId)

  const page = await pageFor(browser, ada)
  await page.goto(`/clubs/${clubId}/events`)
  await page.getByLabel('Name').fill('Tuesday training')
  await page.getByRole('button', { name: 'Create event' }).click()
  await expect(page.getByTestId('editor-map')).toBeVisible()
  await page.getByRole('button', { name: 'New course' }).click()
  // Letters typed in a field stay in the field (s, o and r are tools).
  await page.getByPlaceholder('Course name').pressSequentially('Short 2')
  await expect(tool(page, 'Select')).toHaveAttribute('aria-pressed', 'true')
  await expect(page).not.toHaveURL(/mode=/)
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('heading', { level: 1 }).click()

  // S, C, F choose the tools (their tooltips say so); a course is set without the tool bar.
  await expect(tool(page, 'Start')).toHaveAttribute('title', 'Start (S)')
  await page.keyboard.press('s')
  await expect(tool(page, 'Start')).toHaveAttribute('aria-pressed', 'true')
  await clickMap(page, 0.3, 0.5)
  await page.keyboard.press('c')
  await clickMap(page, 0.45, 0.45)
  await clickMap(page, 0.55, 0.55)
  await page.keyboard.press('f')
  await clickMap(page, 0.65, 0.5)
  const stops = page.getByRole('list', { name: 'Short 2' }).getByRole('listitem')
  await expect(stops).toHaveCount(4)

  // V selects; P goes back to the last tool used to place something; A is Bend leg.
  await page.keyboard.press('v')
  await expect(tool(page, 'Select')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('p')
  await expect(tool(page, 'Finish')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('a')
  await expect(tool(page, 'Bend leg')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')

  // Ctrl+click takes a control out of the course; it stays on the map.
  await page.keyboard.down('Control')
  await clickMap(page, 0.45, 0.45)
  await page.keyboard.up('Control')
  await expect(stops).toHaveCount(3)
  await waitSaved(page)
  const { data } = await admin.from('events').select('doc').eq('club_id', clubId).single()
  expect((data?.doc as EventDoc | undefined)?.controls).toHaveLength(4)

  // + and − zoom; Home shows the whole map again.
  const map = page.getByTestId('editor-map')
  const whole = (await map.getAttribute('data-view')) ?? ''
  await page.keyboard.press('+')
  await expect(map).not.toHaveAttribute('data-view', whole)
  await page.keyboard.press('Home')
  await expect(map).toHaveAttribute('data-view', whole)
  await page.keyboard.press('-')
  await expect(map).not.toHaveAttribute('data-view', whole)
  await page.keyboard.press('Home')
  await expect(map).toHaveAttribute('data-view', whole)

  // 2 is Print. Space+drag over the page moves the map, not the page.
  await page.keyboard.press('2')
  await expect(page).toHaveURL(/mode=print/)
  const printMap = page.getByTestId('print-map')
  await expect(printMap).toBeVisible()
  await page.waitForTimeout(500)
  const box = await printMap.boundingBox()
  if (!box) throw new Error('print map has no size')
  const before = (await printMap.getAttribute('data-view')) ?? ''
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2]
  await page.keyboard.down(' ')
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 40, y + 20, { steps: 5 })
  await page.mouse.move(x + 80, y + 40, { steps: 5 })
  await page.mouse.up()
  await page.keyboard.up(' ')
  await expect(printMap).not.toHaveAttribute('data-view', before)
  await page.waitForTimeout(2000)
  await expect(page.getByTestId('save-status')).toHaveText(/^Saved/)
  const { data: after } = await admin.from('events').select('doc').eq('club_id', clubId).single()
  expect((after?.doc as EventDoc | undefined)?.print).toBeUndefined()

  // 3 is Layout, 1 back to Courses.
  await page.keyboard.press('3')
  await expect(page.getByRole('complementary', { name: 'Layout' })).toBeVisible()
  await page.keyboard.press('1')
  await expect(page.getByRole('complementary', { name: 'Courses' })).toBeVisible()

  // ? and the header's button show the list.
  await page.keyboard.press('?')
  const list = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
  await expect(list).toBeVisible()
  await expect(list.getByRole('definition').filter({ hasText: 'Bend leg (Courses)' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(list).toHaveCount(0)
  await page.getByRole('button', { name: 'Keyboard shortcuts' }).click()
  await expect(list).toBeVisible()
  // The list meets WCAG AA in both themes.
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .include('[role="dialog"]')
      .analyze()
    expect(result.violations.map(v => `${colorScheme}: ${v.id}`)).toEqual([])
  }
  await list.getByRole('button', { name: 'Close' }).click()
  await expect(list).toHaveCount(0)
})
