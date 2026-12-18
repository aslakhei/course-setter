import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { admin, clubWithPdfMap, createUser, deleteUsers, JOB_WAIT, pageFor, pdfMap, removeClub, type TestUser } from './users.ts'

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

/** A course from a start through one control to a finish. */
async function course(page: Page, name: string, at: number) {
  await page.getByRole('button', { name: 'New course' }).click()
  await page.getByPlaceholder('Course name').fill(name)
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await tool(page, 'Start').click()
  await clickMap(page, 0.3, at)
  await tool(page, 'Control').click()
  await clickMap(page, 0.45, at - 0.05)
  await tool(page, 'Finish').click()
  await clickMap(page, 0.6, at + 0.05)
}

async function waitSaved(page: Page) {
  await expect(page.getByTestId('save-status')).toHaveText(/^Saved/, { timeout: 15_000 })
}

const wcag = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

test('the club library: publish from Print, find, print, rate and comment, edit and delete', async ({ browser }) => {
  test.setTimeout(JOB_WAIT + 120_000)
  const ada = await createUser('Ada Admin')
  const mo = await createUser('Mo Member')
  users.push(ada, mo)
  // A PDF map: printed as vector, so the PDFs are made in seconds.
  const { clubId } = await clubWithPdfMap(ada, `E2E library ${randomUUID().slice(0, 8)}`, pdfMap(420, 297), 15000)
  clubs.push(clubId)
  // Mo is in the club but has no access to Ada's event.
  await admin.from('club_members').insert({ club_id: clubId, user_id: mo.id, role: 'member' })

  const page = await pageFor(browser, ada)
  await page.setViewportSize({ width: 1500, height: 950 })
  await page.goto(`/clubs/${clubId}/events`)
  await page.getByLabel('Name').fill('Tuesday training')
  await page.getByRole('button', { name: 'Create event' }).click()
  await expect(page.getByTestId('editor-map')).toBeVisible()
  await course(page, 'Long', 0.45)
  await course(page, 'Short', 0.6)
  await waitSaved(page)

  // Print both courses and publish them on the way.
  await page.getByRole('button', { name: 'Print', exact: true }).click()
  const panel = page.getByRole('complementary', { name: 'Print' })
  await panel.getByRole('tab', { name: 'Output' }).click()
  await panel.getByRole('checkbox', { name: /^Long/ }).check()
  await panel.getByRole('checkbox', { name: /^Short/ }).check()
  await panel.getByRole('checkbox', { name: 'Also publish to the club library' }).check()
  await panel.getByRole('button', { name: 'Make PDF of 2 pages' }).click()
  const dialog = page.getByRole('dialog', { name: 'Publish to the club library' })
  await expect(dialog).toBeVisible()
  const long = dialog.getByRole('group', { name: 'Long · new entry' })
  const short = dialog.getByRole('group', { name: 'Short · new entry' })
  // A forest map (1:15 000): new entries start as forest; each needs a difficulty.
  await expect(long.getByRole('radio', { name: 'Forest' })).toBeChecked()
  await expect(dialog.getByRole('button', { name: 'Make PDF and publish' })).toBeDisabled()
  await long.getByLabel('Name in the library').fill('Long A')
  await long.getByText('A', { exact: true }).click()
  await long.getByLabel('Description (optional)').fill('Tough legs over the north slope.')
  await short.getByText('C', { exact: true }).click()
  await short.getByText('Sprint', { exact: true }).click()
  await dialog.getByRole('button', { name: 'Make PDF and publish' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(panel.getByText(/In the club library now: Long A, Short\./)).toBeVisible()
  await expect(panel.getByText('In library')).toHaveCount(2)
  await expect(panel.getByText('Making a PDF of Long, Short…')).toBeVisible()

  // Publishing again offers to update Ada's own entries.
  await panel.getByRole('checkbox', { name: 'Also publish to the club library' }).check()
  await panel.getByRole('button', { name: 'Make PDF of 2 pages' }).click()
  await expect(dialog.getByRole('group', { name: /^Long · in the library as “Long A” since/ })).toBeVisible()
  await expect(dialog.getByRole('radio', { name: /^Update the entry/ }).first()).toBeChecked()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)

  // Mo finds the courses in the library, without access to the event.
  const moPage = await pageFor(browser, mo)
  await moPage.setViewportSize({ width: 1400, height: 950 })
  await moPage.goto(`/clubs/${clubId}`)
  await moPage.getByRole('link', { name: 'Library', exact: true }).click()
  await expect(moPage.getByRole('heading', { name: 'Course library' })).toBeVisible()
  const table = moPage.getByRole('table')
  await expect(table.getByRole('row')).toHaveCount(3)
  const filters = moPage.getByRole('search', { name: 'Find courses' })
  await filters.getByRole('button', { name: 'A', exact: true }).click()
  await expect(table.getByRole('row')).toHaveCount(2)
  await expect(table.getByRole('link', { name: 'Long A' })).toBeVisible()
  await filters.getByRole('button', { name: 'All', exact: true }).first().click()
  await filters.getByLabel('Search').fill('short')
  await expect(table.getByRole('row')).toHaveCount(2)
  await expect(table.getByRole('rowheader', { name: /Short/ })).toBeVisible()
  await filters.getByLabel('Search').fill('')
  const axeList = await new AxeBuilder({ page: moPage }).withTags(wcag).include('main').analyze()
  expect(axeList.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(' ')}`)).toEqual([])

  // The entry: the page it prints, its facts, the PDF on demand.
  await table.getByRole('link', { name: 'Long A' }).click()
  await expect(moPage.getByRole('heading', { name: 'Long A', level: 2 })).toBeVisible()
  await expect(moPage.getByRole('img', { name: 'The printed page of Long A' })).toBeVisible()
  await expect(moPage.getByText('Tough legs over the north slope.')).toBeVisible()
  await expect(moPage.getByRole('img', { name: 'Difficulty A, Hard' })).toBeVisible()
  // Only the publisher (and admins) change an entry.
  await expect(moPage.getByRole('button', { name: 'Edit details' })).toHaveCount(0)
  await moPage.getByRole('button', { name: 'Download PDF for Long A' }).click()
  await expect(moPage.getByRole('button', { name: 'Making the PDF… for Long A' })).toBeDisabled()
  const download = moPage.getByRole('button', { name: 'Save PDF for Long A' })
  await expect(download).toBeVisible({ timeout: JOB_WAIT })
  const [file] = await Promise.all([moPage.waitForEvent('download'), download.click()])
  expect(file.suggestedFilename()).toBe('Tuesday training - Long.pdf')
  expect(
    readFileSync(await file.path())
      .subarray(0, 5)
      .toString(),
  ).toBe('%PDF-')

  // Ratings: one each, changeable.
  const ratings = moPage.getByRole('region', { name: 'Ratings' })
  await ratings.getByRole('button', { name: '4 stars' }).click()
  await expect(ratings.getByText('1 rating')).toBeVisible()
  await expect(ratings.getByText('4.0', { exact: true })).toBeVisible()
  await ratings.getByRole('button', { name: '5 stars' }).click()
  await expect(ratings.getByText('5.0', { exact: true })).toBeVisible()
  await expect(ratings.getByRole('button', { name: '5 stars' })).toHaveAttribute('aria-pressed', 'true')
  await expect(ratings.getByText('1 rating')).toBeVisible()

  // Comments.
  const comments = moPage.getByRole('region', { name: /^Comments/ })
  await comments.getByLabel('Add a comment').fill('Ran it on Thursday. Great route choice to 1.')
  await comments.getByRole('button', { name: 'Post' }).click()
  await expect(comments.getByRole('article', { name: 'Mo Member' })).toContainText('Ran it on Thursday.')
  await expect(comments.getByRole('button', { name: 'Delete the comment by Mo Member' })).toBeVisible()
  const axeEntry = await new AxeBuilder({ page: moPage }).withTags(wcag).include('main').analyze()
  expect(axeEntry.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(' ')}`)).toEqual([])

  // On a phone: cards instead of the table.
  await moPage.setViewportSize({ width: 390, height: 844 })
  await moPage.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Library' }).click()
  await expect(moPage.getByRole('table')).toBeHidden()
  const card = moPage.getByRole('listitem').filter({ hasText: 'Long A' }).getByRole('link')
  await expect(card).toBeVisible()
  await expect(card).toContainText('5.0 (1)')
  const axePhone = await new AxeBuilder({ page: moPage }).withTags(wcag).include('main').analyze()
  expect(axePhone.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(' ')}`)).toEqual([])
  await card.click()
  await expect(moPage.getByRole('heading', { name: 'Long A', level: 2 })).toBeVisible()
  const width = await moPage.evaluate(() => document.documentElement.scrollWidth)
  expect(width).toBeLessThanOrEqual(390)

  // Ada edits the details, updates the entry from the event and deletes the other one.
  await page.goto(`/clubs/${clubId}/library`)
  await page.getByRole('table').getByRole('link', { name: 'Long A' }).click()
  const publisher = page.getByRole('region', { name: 'Published by you' })
  await publisher.getByRole('button', { name: 'Edit details' }).click()
  const edit = page.getByRole('dialog', { name: 'Edit the details' })
  await edit.getByLabel('Name in the library').fill('Long A (hard)')
  await edit.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('heading', { name: 'Long A (hard)', level: 2 })).toBeVisible()
  await publisher.getByRole('button', { name: 'Update from event' }).click()
  await expect(publisher.getByRole('status')).toHaveText('The entry now has the course as it is in the event.')
  // Mo's rating and comment stay.
  await expect(page.getByRole('region', { name: 'Ratings' }).getByText('1 rating')).toBeVisible()
  await expect(page.getByRole('article', { name: 'Mo Member' })).toBeVisible()

  await page.goto(`/clubs/${clubId}/library`)
  await page.getByRole('table').getByRole('link', { name: 'Short' }).click()
  page.once('dialog', d => d.accept())
  await page.getByRole('region', { name: 'Published by you' }).getByRole('button', { name: 'Delete' }).click()
  await expect(page).toHaveURL(new RegExp(`/clubs/${clubId}/library$`))
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(2)

  // The event goes; the entry stays, and keeps its map version from being deleted.
  await admin.from('events').delete().eq('club_id', clubId)
  await page.getByRole('table').getByRole('link', { name: 'Long A (hard)' }).click()
  await expect(page.getByText(/from Tuesday training, which is deleted since/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Update from event' })).toBeDisabled()
  await page.goto(`/clubs/${clubId}/maps`)
  await page.getByRole('link', { name: 'Test forest' }).click()
  page.once('dialog', d => d.accept())
  await page.getByRole('button', { name: 'Delete version' }).click()
  await expect(page.getByText('Courses in the club library use this version: Long A (hard).', { exact: false })).toBeVisible()
})
