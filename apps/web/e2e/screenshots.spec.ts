// Screenshots of every page in the light and the dark theme, for looking over the app's look by eye.
// Not a check: runs only with SCREENSHOTS=1 (`SCREENSHOTS=1 pnpm test:e2e screenshots`) and saves the
// pictures to test-results/screenshots/.
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { expect, type Page, test } from '@playwright/test'
import { admin, clubWithPdfMap, createUser, deleteUsers, pageFor, pdfMap, removeClub, type TestUser } from './users.ts'

const users: TestUser[] = []
const clubs: string[] = []
const out = join(import.meta.dirname, '..', 'test-results', 'screenshots')

test.skip(!process.env.SCREENSHOTS, 'Screenshots only with SCREENSHOTS=1')

test.afterAll(async () => {
  for (const id of clubs) await removeClub(id)
  await deleteUsers(users)
})

test('screenshots of every page in both themes', async ({ browser }) => {
  test.setTimeout(300_000)
  const [ada, mo] = await Promise.all([createUser('Ada Admin'), createUser('Mo Member')])
  users.push(ada, mo)
  const clubName = `Skogly OK ${randomUUID().slice(0, 4)}`
  const { clubId } = await clubWithPdfMap(ada, clubName, pdfMap(420, 297), 10000)
  clubs.push(clubId)
  await admin.from('clubs').update({ colour: '#1f5a3a', colour2: '#e8b923' }).eq('id', clubId)

  const page = await pageFor(browser, ada)
  await page.setViewportSize({ width: 1280, height: 860 })
  for (const [name, date] of [
    ['Tuesday training', '2026-12-08'],
    ['Night sprint', '2026-11-27'],
    ['Club championship', ''],
  ] as const) {
    await page.goto(`/clubs/${clubId}/events`)
    await page.getByLabel('Name').fill(name)
    if (date) await page.getByLabel('Date').fill(date)
    await page.getByRole('button', { name: 'Create event' }).click()
    await expect(page.getByTestId('editor-map')).toBeVisible()
    for (const course of ['Long', 'Medium', 'Short']) {
      await page.getByRole('button', { name: 'New course' }).click()
      await page.getByPlaceholder('Course name').fill(course)
      await page.getByRole('button', { name: 'Add', exact: true }).click()
    }
    await expect(page.getByTestId('save-status')).toHaveText(/^Saved/, { timeout: 15_000 })
  }
  const eventUrl = page.url()
  await page.goto(`/clubs/${clubId}/maps`)
  await page.getByRole('link', { name: 'Test forest' }).first().click()
  await expect(page.getByTestId(/^map-viewer-/)).toBeVisible()
  const mapUrl = page.url()

  await page.goto(`/clubs/${clubId}/members`)
  await page.getByRole('button', { name: 'Create link' }).click()
  const inviteUrl = new URL((await page.getByTestId('invite-link').first().textContent()) ?? '').pathname

  const moPage = await pageFor(browser, mo)
  const visitor = await (await browser.newContext()).newPage()
  const shots: [string, Page, string][] = [
    ['clubs', page, '/'],
    ['overview', page, `/clubs/${clubId}`],
    ['maps', page, `/clubs/${clubId}/maps`],
    ['map', page, mapUrl],
    ['events', page, `/clubs/${clubId}/events`],
    ['editor', page, eventUrl],
    ['editor-print', page, `${eventUrl}?mode=print`],
    ['editor-layout', page, `${eventUrl}?mode=layout`],
    ['members', page, `/clubs/${clubId}/members`],
    ['settings', page, `/clubs/${clubId}/settings`],
    ['account', page, '/account'],
    ['help', page, '/help'],
    ['help-livelox', page, '/help/livelox'],
    ['not-found', page, '/nowhere'],
    ['invite', moPage, inviteUrl],
    ['signed-out', visitor, '/'],
    ['invite-signed-out', visitor, inviteUrl],
  ]
  for (const colorScheme of ['light', 'dark'] as const) {
    for (const [name, p, url] of shots) {
      await p.setViewportSize({ width: 1280, height: 860 })
      await p.emulateMedia({ colorScheme })
      await p.goto(url)
      await expect(p.getByRole('heading').first()).toBeVisible()
      await p.waitForLoadState('networkidle')
      await p.screenshot({ path: join(out, `${name}-${colorScheme}.png`), fullPage: true })
    }
  }
  // Narrow screens: the clubs list and a club page.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ colorScheme: 'light' })
  for (const [name, url] of [
    ['clubs', '/'],
    ['events', `/clubs/${clubId}/events`],
  ] as const) {
    await page.goto(url)
    await expect(page.getByRole('heading').first()).toBeVisible()
    await page.waitForLoadState('networkidle')
    await page.screenshot({ path: join(out, `${name}-phone.png`), fullPage: true })
  }
})
