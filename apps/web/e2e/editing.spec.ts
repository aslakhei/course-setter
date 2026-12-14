import { randomUUID } from 'node:crypto'
import type { EventDoc, Point } from '@course-setter/core'
import { expect, type Page, test } from '@playwright/test'
import { admin, clubWithPdfMap, createUser, deleteUsers, pageFor, pdfMap, removeClub, type TestUser } from './users.ts'

const users: TestUser[] = []
const clubs: string[] = []

test.afterAll(async () => {
  for (const id of clubs) await removeClub(id)
  await deleteUsers(users)
})

/** A point on the editor's map, as fractions of its width and height. */
type At = [number, number]

async function onMap(page: Page, [fx, fy]: At): Promise<[number, number]> {
  const box = await page.getByTestId('editor-map').boundingBox()
  if (!box) throw new Error('editor map has no size')
  return [box.x + box.width * fx, box.y + box.height * fy]
}

async function clickMap(page: Page, at: At) {
  const [x, y] = await onMap(page, at)
  await page.mouse.click(x, y)
  await page.waitForTimeout(150)
}

/** Press on `from` and drag to `to`, without clicking first. */
async function drag(page: Page, from: At, to: At) {
  const [x0, y0] = await onMap(page, from)
  const [x1, y1] = await onMap(page, to)
  await page.mouse.move(x0, y0)
  await page.mouse.down()
  await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 5 })
  await page.mouse.move(x1, y1, { steps: 5 })
  await page.mouse.up()
  await page.waitForTimeout(150)
}

const tool = (page: Page, name: string) => page.getByRole('toolbar', { name: 'Tools' }).getByRole('button', { name, exact: true })

test('every object in a course: a press and drag moves it, arrow keys nudge it, Delete removes it, undo and redo', async ({ browser }) => {
  test.setTimeout(180_000)
  const ada = await createUser('Ada Admin')
  users.push(ada)
  const { clubId } = await clubWithPdfMap(ada, `E2E editing ${randomUUID().slice(0, 8)}`, pdfMap(420, 297), 15000)
  clubs.push(clubId)

  /** The document as saved, once the editor has saved it. */
  const saved = async (): Promise<EventDoc> => {
    const { data } = await admin.from('events').select('doc').eq('club_id', clubId).single()
    return data?.doc as EventDoc
  }
  const course = async () => (await saved()).courses[0]
  const positionOf = async (kind: string) => (await saved()).controls.find(c => c.kind === kind)?.position as Point
  /** The first point of the first special symbol. */
  const specialAt = async (): Promise<Point> => (await saved()).specials[0]?.points[0] ?? [Number.NaN, Number.NaN]

  const page = await pageFor(browser, ada)
  await page.goto(`/clubs/${clubId}/events`)
  await page.getByLabel('Name').fill('Wednesday training')
  await page.getByRole('button', { name: 'Create event' }).click()
  await expect(page.getByTestId('editor-map')).toBeVisible()
  await page.getByRole('button', { name: 'New course' }).click()
  await page.getByPlaceholder('Course name').fill('Long')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await page.getByRole('heading', { level: 1 }).click()

  await page.keyboard.press('s')
  await clickMap(page, [0.3, 0.5])
  await page.keyboard.press('c')
  await clickMap(page, [0.45, 0.45])
  await page.keyboard.press('f')
  await clickMap(page, [0.65, 0.5])
  await page.keyboard.press('Escape')
  const stops = page.getByRole('list', { name: 'Long' }).getByRole('listitem')
  await expect(stops).toHaveCount(3)
  await expect.poll(async () => (await course())?.controls.length, { timeout: 15_000 }).toBe(3)
  const placed = await positionOf('control')

  // A control: dragged straight away (north-east), without selecting it first.
  await expect(tool(page, 'Select')).toHaveAttribute('aria-pressed', 'true')
  await drag(page, [0.45, 0.45], [0.47, 0.4])
  await expect.poll(async () => (await positionOf('control'))[0] > placed[0] && (await positionOf('control'))[1] > placed[1]).toBe(true)
  // It is selected now: Delete takes it out of the course, undo puts it back, redo takes it out again.
  await page.keyboard.press('Delete')
  await expect(stops).toHaveCount(2)
  await page.keyboard.press('Control+z')
  await expect(stops).toHaveCount(3)
  await page.keyboard.press('Control+y')
  await expect(stops).toHaveCount(2)
  await page.keyboard.press('Control+z')
  await expect(stops).toHaveCount(3)
  // Arrow keys move it a pixel on screen (Shift: ten).
  const dragged = await positionOf('control')
  await page.keyboard.press('Shift+ArrowRight')
  await page.keyboard.press('ArrowRight')
  await expect.poll(async () => (await positionOf('control'))[0] > dragged[0]).toBe(true)
  expect((await positionOf('control'))[1]).toBeCloseTo(dragged[1], 6)

  // A bend point: added with Bend leg on the leg from the control to the finish, then with Select dragged,
  // deleted, and brought back.
  await page.keyboard.press('a')
  await clickMap(page, [0.56, 0.45])
  await page.keyboard.press('v')
  await expect.poll(async () => Object.values((await course())?.bends ?? {}).flat().length).toBe(1)
  const bendAt = Object.values((await course())?.bends ?? {}).flat()[0] as Point
  await drag(page, [0.56, 0.45], [0.56, 0.6])
  await expect(page.getByText('Drag the bend to move it.')).toBeVisible()
  await expect.poll(async () => (Object.values((await course())?.bends ?? {}).flat()[0] as Point)[1] < bendAt[1]).toBe(true)
  await page.keyboard.press('Delete')
  await expect.poll(async () => Object.values((await course())?.bends ?? {}).flat().length).toBe(0)
  await page.keyboard.press('Control+z')
  await expect.poll(async () => Object.values((await course())?.bends ?? {}).flat().length).toBe(1)
  await page.keyboard.press('Control+y')
  await expect.poll(async () => Object.values((await course())?.bends ?? {}).flat().length).toBe(0)

  // An out-of-bounds area: drawn, let go, then dragged by its inside, nudged, deleted, brought back.
  await page.keyboard.press('o')
  await clickMap(page, [0.2, 0.2])
  await clickMap(page, [0.3, 0.2])
  await clickMap(page, [0.25, 0.3])
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect.poll(async () => (await saved()).specials.length).toBe(1)
  const area = await specialAt()
  await drag(page, [0.25, 0.24], [0.25, 0.14])
  await expect.poll(async () => (await specialAt())[1] > area[1]).toBe(true)
  const lifted = await specialAt()
  await page.keyboard.press('Shift+ArrowLeft')
  await expect.poll(async () => (await specialAt())[0] < lifted[0]).toBe(true)
  await page.keyboard.press('Delete')
  await expect.poll(async () => (await saved()).specials.length).toBe(0)
  await page.keyboard.press('Control+z')
  await expect.poll(async () => (await saved()).specials.length).toBe(1)
  await page.keyboard.press('Control+y')
  await expect.poll(async () => (await saved()).specials.length).toBe(0)

  // A marked route: drawn into the course, let go, dragged by its line, taken out of the course and back.
  await page.keyboard.press('r')
  await clickMap(page, [0.7, 0.7])
  await clickMap(page, [0.8, 0.75])
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(stops).toHaveCount(4)
  await expect.poll(async () => (await course())?.controls.length).toBe(4)
  const route = await positionOf('markedRoute')
  await drag(page, [0.75, 0.725], [0.75, 0.8])
  await expect.poll(async () => (await positionOf('markedRoute'))[1] < route[1]).toBe(true)
  await page.keyboard.press('Delete')
  await expect(stops).toHaveCount(3)
  await page.keyboard.press('Control+z')
  await expect(stops).toHaveCount(4)
  await page.keyboard.press('Control+y')
  await expect(stops).toHaveCount(3)

  // A press on empty map lets go of the selection (and pans: nothing moves).
  await page.keyboard.press('Control+z')
  const before = await saved()
  await drag(page, [0.1, 0.9], [0.15, 0.85])
  await page.keyboard.press('Delete')
  await expect(stops).toHaveCount(4)
  expect((await saved()).controls).toEqual(before.controls)
})
