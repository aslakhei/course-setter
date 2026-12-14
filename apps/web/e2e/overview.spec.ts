import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { clubWithPdfMap, createUser, deleteUsers, pageFor, pdfMap, removeClub, type TestUser } from './users.ts'

const users: TestUser[] = []
const clubs: string[] = []

test.afterAll(async () => {
  for (const id of clubs) await removeClub(id)
  await deleteUsers(users)
})

test('the club overview shows recent events as cards with date, map, setter and courses, and maps with a picture', async ({ browser }) => {
  test.setTimeout(120_000)
  const ada = await createUser('Ada Admin')
  users.push(ada)
  const clubName = `E2E overview ${randomUUID().slice(0, 8)}`
  const { clubId } = await clubWithPdfMap(ada, clubName, pdfMap(420, 297), 10000)
  clubs.push(clubId)
  const page = await pageFor(browser, ada)

  // An event with a date and two courses.
  await page.goto(`/clubs/${clubId}/events`)
  await page.getByLabel('Name').fill('Tuesday training')
  await page.getByLabel('Date').fill('2026-12-08')
  await page.getByRole('button', { name: 'Create event' }).click()
  await expect(page.getByTestId('editor-map')).toBeVisible()
  for (const name of ['Long', 'Short']) {
    await page.getByRole('button', { name: 'New course' }).click()
    await page.getByPlaceholder('Course name').fill(name)
    await page.getByRole('button', { name: 'Add', exact: true }).click()
  }
  await expect(page.getByTestId('save-status')).toHaveText(/^Saved/, { timeout: 15_000 })

  await page.goto(`/clubs/${clubId}`)
  await expect(page.getByRole('heading', { level: 1, name: clubName })).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Club' }).getByRole('link', { name: 'Overview' })).toHaveAttribute(
    'aria-current',
    'page',
  )

  const card = page.getByTestId('event-card')
  await expect(card).toHaveCount(1)
  await expect(card).toContainText('Tuesday training')
  await expect(card).toContainText('Test forest · Ada Admin')
  await expect(card).toContainText('Dec')
  await expect(card).toContainText('8 Dec 2026')
  await expect(card.getByText('Long', { exact: true })).toBeVisible()
  await expect(card.getByText('Short', { exact: true })).toBeVisible()
  await card.click()
  await expect(page.getByTestId('editor-map')).toBeVisible()

  // The map, with a picture made from its tiles.
  await page.goto(`/clubs/${clubId}`)
  const picture = page.getByTestId('map-thumb').locator('img')
  await expect(picture).toBeVisible()
  expect(await picture.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
  await page.getByRole('link', { name: 'Test forest', exact: true }).click()
  await expect(page.getByTestId(/^map-viewer-/)).toBeVisible()

  // The events page shows the same card, with when it was changed, and deletes the event from it.
  await page.goto(`/clubs/${clubId}/events`)
  const listed = page.getByTestId('event-card')
  await expect(listed).toHaveCount(1)
  await expect(listed).toContainText(/Changed \d+ \w+ \d{4}/)
  await expect(page.getByRole('heading', { level: 2, name: 'Events 1' })).toBeVisible()
  page.once('dialog', dialog => void dialog.accept())
  await listed.getByRole('button', { name: 'Delete Tuesday training' }).click()
  await expect(listed).toHaveCount(0)
  await expect(page.getByText('No events yet')).toBeVisible()
})
