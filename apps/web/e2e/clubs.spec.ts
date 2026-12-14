import { randomUUID } from 'node:crypto'
import { expect, type Locator, test } from '@playwright/test'
import { admin, createUser, deleteUsers, pageFor, type TestUser } from './users.ts'

const users: TestUser[] = []
const clubName = `E2E club ${randomUUID().slice(0, 8)}`

test.afterAll(async () => {
  await admin.from('clubs').delete().eq('name', clubName)
  await deleteUsers(users)
})

test('create a club, invite a member who joins, and keep outsiders out', async ({ browser }) => {
  const [ada, mo, oz] = await Promise.all([createUser('Ada Admin'), createUser('Mo Member'), createUser('Oz Outsider')])
  users.push(ada, mo, oz)

  // Ada creates the club and an invite link.
  const adaPage = await pageFor(browser, ada)
  await adaPage.goto('/')
  await expect(adaPage.getByRole('heading', { name: 'Your clubs' })).toBeVisible()
  await adaPage.getByLabel('Club name').fill(clubName)
  await adaPage.getByRole('button', { name: 'Create club' }).click()
  await expect(adaPage.getByRole('heading', { level: 1, name: clubName })).toBeVisible()
  await expect(adaPage.getByText('1 member · Admin')).toBeVisible()
  const clubUrl = adaPage.url()

  await adaPage.getByRole('navigation', { name: 'Club' }).getByRole('link', { name: 'Members' }).click()
  await adaPage.getByRole('button', { name: 'Create link' }).click()
  const inviteLink = (await adaPage.getByTestId('invite-link').first().textContent()) ?? ''
  expect(inviteLink).toMatch(/\/invite\/[A-Za-z0-9_-]{24}$/)

  // Mo opens the link, joins and lands on the club.
  const moPage = await pageFor(browser, mo)
  await moPage.goto(inviteLink)
  await expect(moPage.getByText(`You have been invited to join ${clubName}.`)).toBeVisible()
  await moPage.getByRole('button', { name: `Join ${clubName}` }).click()
  await expect(moPage.getByRole('heading', { level: 1, name: clubName })).toBeVisible()
  await expect(moPage.getByText('2 members · Member')).toBeVisible()
  await expect(moPage.getByRole('link', { name: 'Settings' })).toHaveCount(0)

  // Opening the link again says Mo is already in.
  await moPage.goto(inviteLink)
  await expect(moPage.getByText(`You are already a member of ${clubName}.`)).toBeVisible()

  // Ada sees Mo in the member list and can make Mo admin.
  await adaPage.reload()
  await expect(adaPage.getByRole('cell', { name: 'Mo Member', exact: true })).toBeVisible()
  await expect(adaPage.getByLabel('Role for Mo Member')).toHaveValue('member')

  // Oz has neither link nor membership: the club stays hidden.
  const ozPage = await pageFor(browser, oz)
  await ozPage.goto(clubUrl)
  await expect(ozPage.getByText('This club does not exist, or you are not a member of it.')).toBeVisible()
  await ozPage.goto('/')
  await expect(ozPage.getByText('You are not in a club yet.', { exact: false })).toBeVisible()

  // Ada revokes the link; it stops working for Oz.
  await adaPage.getByRole('button', { name: 'Revoke' }).click()
  await expect(adaPage.getByText(/^Revoked /)).toBeVisible()
  await ozPage.goto(inviteLink)
  await expect(ozPage.getByText(`This invite link to ${clubName} is no longer valid.`, { exact: false })).toBeVisible()
  await expect(ozPage.getByRole('button', { name: /^Join / })).toHaveCount(0)
})

test('an invite link asks visitors who are not signed in to sign in first', async ({ page }) => {
  await page.goto('/invite/some-token')
  await expect(page.getByText('You have been invited to join a club on Course setter.', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible()
})

// A logo of a big green square and a smaller yellow one on white.
const LOGO = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="#ffffff"/><rect x="10" y="10" width="80" height="80" fill="#1f5a3a"/><rect x="120" y="30" width="40" height="40" fill="#e8b923"/></svg>',
)
const logoClubName = `E2E logo club ${randomUUID().slice(0, 8)}`

test.afterAll(async () => {
  const { data: club } = await admin.from('clubs').select('id').eq('name', logoClubName).maybeSingle()
  if (!club) return
  const { data: assets } = await admin.from('layout_assets').select('original_path, preview_path').eq('club_id', club.id)
  const paths = (assets ?? []).flatMap(a => [a.original_path, ...(a.preview_path ? [a.preview_path] : [])])
  if (paths.length) await admin.storage.from('layout-assets').remove(paths)
  await admin.from('clubs').delete().eq('id', club.id)
})

/** How far apart two #rrggbb colours are. */
const colourDistance = (a: string, b: string) => {
  const rgb = (c: string) => [1, 3, 5].map(i => Number.parseInt(c.slice(i, i + 2), 16))
  const [x, y] = [rgb(a), rgb(b)]
  return Math.hypot(...x.map((v, i) => v - (y[i] ?? 0)))
}

test('a new club gets its logo, and club colours chosen from the logo', async ({ browser }) => {
  test.setTimeout(150_000)
  const ada = await createUser('Ada Admin')
  users.push(ada)
  const page = await pageFor(browser, ada)
  await page.goto('/')
  await page.getByLabel('Club name').fill(logoClubName)
  await page.getByLabel('Logo (optional)').setInputFiles({ name: 'Logo.svg', mimeType: 'image/svg+xml', buffer: LOGO })

  // The logo's two colours are offered, the bigger one first; the yellow one is chosen first.
  const offered = page.getByRole('group', { name: 'Club colours from the logo' }).getByRole('button')
  await expect(offered).toHaveCount(2)
  const [green, yellow] = await offered.evaluateAll(buttons => buttons.map(b => b.getAttribute('title') ?? ''))
  expect(colourDistance(green ?? '', '#1f5a3a')).toBeLessThan(12)
  expect(colourDistance(yellow ?? '', '#e8b923')).toBeLessThan(12)
  await offered.nth(1).click()
  await offered.nth(0).click()
  await expect(offered.nth(1)).toHaveAttribute('aria-pressed', 'true')
  await expect(offered.nth(1)).toHaveText('1')
  await expect(offered.nth(0)).toHaveText('2')

  await page.getByRole('button', { name: 'Create club' }).click()
  await expect(page.getByRole('heading', { level: 1, name: logoClubName })).toBeVisible({ timeout: 120_000 })
  const { data: club } = await admin.from('clubs').select('logo_asset_id, colour, colour2, colour3').eq('name', logoClubName).single()
  expect(club).toMatchObject({ colour: yellow, colour2: green, colour3: null })
  expect(club?.logo_asset_id).toBeTruthy()
  // The club mark shows the logo; the header and the club's card on the clubs list carry its colours.
  await expect(page.getByTestId('club-mark').locator('img')).toBeVisible()
  const rgb = (hex: string) => `rgb(${[1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16)).join(', ')})`
  const stripeColours = (stripe: Locator) =>
    stripe.locator('span').evaluateAll(parts => parts.map(p => getComputedStyle(p).backgroundColor))
  expect(await stripeColours(page.getByTestId('club-stripe'))).toEqual([rgb(yellow ?? ''), rgb(green ?? '')])
  await page.goto('/')
  const card = page.getByTestId('club-card').filter({ hasText: logoClubName })
  await expect(card.getByTestId('club-mark').locator('img')).toBeVisible()
  expect(await stripeColours(card.getByTestId('club-stripe'))).toEqual([rgb(yellow ?? ''), rgb(green ?? '')])
})
