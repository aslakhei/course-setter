import { randomUUID } from 'node:crypto'
import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, type Page, test } from '@playwright/test'
import { clubWithPdfMap, createUser, deleteUsers, pageFor, pdfMap, removeClub, type TestUser } from './users.ts'

const users: TestUser[] = []
const clubs: string[] = []

test.afterAll(async () => {
  for (const id of clubs) await removeClub(id)
  await deleteUsers(users)
})

const LIGHT_CANVAS = 'rgb(251, 250, 252)'
const DARK_CANVAS = 'rgb(18, 13, 20)'
const WHITE = 'rgb(255, 255, 255)'

const background = (locator: Locator) => locator.evaluate(el => getComputedStyle(el).backgroundColor)
const pageBackground = (page: Page) => background(page.locator('html'))

async function chooseTheme(page: Page, name: 'System' | 'Light' | 'Dark') {
  await page.getByRole('button', { name: /account: /i }).click()
  await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name, exact: true }).click()
  await page.keyboard.press('Escape')
}

test('the theme follows the system until one is chosen in the account menu, and is remembered', async ({ browser }) => {
  const ada = await createUser('Ada Admin')
  users.push(ada)
  const page = await pageFor(browser, ada)
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  await expect(page.getByRole('heading').first()).toBeVisible()
  expect(await pageBackground(page)).toBe(LIGHT_CANVAS)

  await page.emulateMedia({ colorScheme: 'dark' })
  expect(await pageBackground(page)).toBe(DARK_CANVAS)

  // Light, though the system is dark; still light after a reload.
  await chooseTheme(page, 'Light')
  expect(await pageBackground(page)).toBe(LIGHT_CANVAS)
  await page.reload()
  await expect(page.getByRole('heading').first()).toBeVisible()
  expect(await pageBackground(page)).toBe(LIGHT_CANVAS)
  await page.getByRole('button', { name: /account: /i }).click()
  await expect(page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Light', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.keyboard.press('Escape')

  await chooseTheme(page, 'System')
  expect(await pageBackground(page)).toBe(DARK_CANVAS)
})

test('the main pages meet WCAG AA in the light and the dark theme, and the map and print page stay white', async ({ browser }) => {
  test.setTimeout(180_000)
  const ada = await createUser('Ada Admin')
  users.push(ada)
  const { clubId } = await clubWithPdfMap(ada, `E2E theme ${randomUUID().slice(0, 8)}`, pdfMap(420, 297), 15000)
  clubs.push(clubId)
  const page = await pageFor(browser, ada)

  // An event, so the events lists have something in them.
  await page.goto(`/clubs/${clubId}/events`)
  await page.getByLabel('Name').fill('Tuesday training')
  await page.getByRole('button', { name: 'Create event' }).click()
  const editorMap = page.getByTestId('editor-map')
  await expect(editorMap).toBeVisible()
  const eventUrl = page.url()
  // A course with a start, so Print and Layout have a page to show.
  await page.getByRole('button', { name: 'New course' }).click()
  await page.getByPlaceholder('Course name').fill('D16')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  const start = await editorMap.boundingBox()
  if (!start) throw new Error('editor map has no size')
  await page.getByRole('toolbar', { name: 'Tools' }).getByRole('button', { name: 'Start', exact: true }).click()
  await page.mouse.click(start.x + start.width * 0.5, start.y + start.height * 0.5)
  await expect(page.getByTestId('save-status')).toHaveText(/^Saved/, { timeout: 15_000 })

  await page.goto(`/clubs/${clubId}/maps`)
  await page.getByRole('link', { name: 'Test forest' }).first().click()
  await expect(page.getByTestId(/^map-viewer-/)).toBeVisible()
  const mapUrl = page.url()

  const pages = [
    '/',
    `/clubs/${clubId}`,
    `/clubs/${clubId}/maps`,
    mapUrl,
    `/clubs/${clubId}/events`,
    // The editor in each mode.
    eventUrl,
    `${eventUrl}?mode=print`,
    `${eventUrl}?mode=layout`,
    `/clubs/${clubId}/members`,
    `/clubs/${clubId}/settings`,
    '/account',
    '/help',
    '/help/livelox',
  ]

  // An invite link, opened by someone not in the club, and by someone not signed in.
  await page.goto(`/clubs/${clubId}/members`)
  await page.getByRole('button', { name: 'Create link' }).click()
  const inviteUrl = new URL((await page.getByTestId('invite-link').first().textContent()) ?? '').pathname
  const mo = await createUser('Mo Member')
  users.push(mo)
  const moPage = await pageFor(browser, mo)
  const visitor = await (await browser.newContext()).newPage()

  const checks: [Page, string][] = [
    ...pages.map((url): [Page, string] => [page, url]),
    [moPage, inviteUrl],
    [visitor, '/'],
    [visitor, inviteUrl],
  ]
  for (const colorScheme of ['light', 'dark'] as const) {
    for (const [p, url] of checks) {
      await p.emulateMedia({ colorScheme })
      await p.goto(url)
      await expect(p.getByRole('heading').first()).toBeVisible()
      await p.waitForLoadState('networkidle')
      // The map shows the printed colours, not the app's: not part of the check.
      const result = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).exclude('.paper').analyze()
      const found = result.violations.map(v => `${colorScheme} ${url}: ${v.id} (${v.nodes.map(n => n.target.join(' ')).join(', ')})`)
      expect(found).toEqual([])
    }
  }

  // In the dark theme, the map in the editor, on the map page and in the print view is white, as on paper.
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto(mapUrl)
  const viewer = page.getByTestId(/^map-viewer-/)
  await expect(viewer).toBeVisible()
  expect(await background(viewer.locator('..'))).toBe(WHITE)

  await page.goto(eventUrl)
  await expect(editorMap).toBeVisible()
  expect(await background(editorMap)).toBe(WHITE)
  expect(await pageBackground(page)).toBe(DARK_CANVAS)

  await page.getByRole('button', { name: 'New course' }).click()
  await page.getByPlaceholder('Course name').fill('H21')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  const box = await editorMap.boundingBox()
  if (!box) throw new Error('editor map has no size')
  await page.getByRole('toolbar', { name: 'Tools' }).getByRole('button', { name: 'Start', exact: true }).click()
  await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.5)
  await page.getByRole('button', { name: 'Print', exact: true }).click()
  const printMap = page.getByTestId('print-map')
  await expect(printMap).toBeVisible()
  expect(await background(printMap)).toBe(WHITE)
  // Things on the map take the light theme's colours: the page label is dark blue, not the dark theme's light blue.
  expect(await background(page.getByTestId('print-page-label'))).toBe('rgb(11, 98, 164)')
})
