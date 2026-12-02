// Courses of an event share one page and size unless one is changed on its own.
import { describe, expect, it } from 'vitest'
import { addControl, addCourse, insertCourseControl, setPrintSettings } from '../course/commands.ts'
import { ALL_CONTROLS, courseById, type EventDoc, emptyDoc, type PrintSettings, parseDoc } from '../course/doc.ts'
import { changePrint, fitCourse, followsPage, followsSize, printPage, printSettingsOf } from './layout.ts'

/** Two courses on controls 1 km apart and one far east, at 1:10 000; nothing placed yet. */
function event(): EventDoc {
  let doc = emptyDoc(10000)
  doc = addControl(doc, { id: 'a', kind: 'control', position: [1000, 2000] })
  doc = addControl(doc, { id: 'b', kind: 'control', position: [2000, 2000] })
  doc = addControl(doc, { id: 'c', kind: 'control', position: [2400, 2000] })
  doc = addCourse(doc, { id: 'K', name: 'Long', printScale: 10000 })
  doc = addCourse(doc, { id: 'L', name: 'Short', printScale: 10000 })
  doc = insertCourseControl(doc, 'K', 'a')
  doc = insertCourseControl(doc, 'K', 'b')
  doc = insertCourseControl(doc, 'L', 'b')
  return insertCourseControl(doc, 'L', 'c')
}

const settingsOf = (doc: EventDoc, id: string) => printSettingsOf(doc, courseById(doc, id), 'Test')
const centreOf = (doc: EventDoc, id: string) => settingsOf(doc, id).center

describe('a shared page', () => {
  it('prints every course of a new event on one page, centred on all of them', () => {
    const doc = event()
    expect(centreOf(doc, 'K')).toEqual(centreOf(doc, 'L'))
    // From the west edge of control a to the east edge of control c, give or take the symbols.
    expect(centreOf(doc, 'K')[0]).toBeCloseTo(1700, -1)
    expect(settingsOf(doc, 'K').orientation).toBe('landscape')
  })

  it('moves every course that follows it, and not one that has its own', () => {
    let doc = changePrint(event(), 'K', 'Test', { center: [1500, 2100] }, 'all')
    expect(centreOf(doc, 'K')).toEqual([1500, 2100])
    expect(centreOf(doc, 'L')).toEqual([1500, 2100])
    expect(centreOf(doc, ALL_CONTROLS)).toEqual([1500, 2100])
    doc = changePrint(doc, 'L', 'Test', { center: [2200, 2000] }, 'course')
    expect(followsPage(doc, courseById(doc, 'L'))).toBe(false)
    expect(centreOf(doc, 'K')).toEqual([1500, 2100])
    doc = changePrint(doc, 'K', 'Test', { center: [1600, 2000] }, 'all')
    expect(centreOf(doc, 'K')).toEqual([1600, 2000])
    expect(centreOf(doc, 'L')).toEqual([2200, 2000])
    expect(doc.print?.center).toEqual([1600, 2000])
  })

  it('takes a course back when it is changed for all courses, or placed where the others are', () => {
    let doc = changePrint(event(), 'L', 'Test', { center: [2200, 2000] }, 'course')
    expect(followsPage(doc, courseById(doc, 'L'))).toBe(false)
    const shared = doc.print?.center ?? [0, 0]
    doc = changePrint(doc, 'L', 'Test', { center: shared }, 'course')
    expect(followsPage(doc, courseById(doc, 'L'))).toBe(true)
    doc = changePrint(doc, 'L', 'Test', { center: [2200, 2000] }, 'course')
    doc = changePrint(doc, 'L', 'Test', { center: [1800, 2000] }, 'all')
    expect(followsPage(doc, courseById(doc, 'L'))).toBe(true)
    expect(centreOf(doc, 'K')).toEqual([1800, 2000])
  })

  it('changes the paper of the courses that follow it, each sheet keeping its corner', () => {
    let doc = changePrint(event(), 'K', 'Test', { center: [1500, 2000] }, 'all')
    // K's sheet in the top-left corner of the map area, L's in its own best corner.
    const k = settingsOf(doc, 'K')
    doc = setPrintSettings(doc, 'K', { ...k, layout: [{ kind: 'descriptions', at: [5.15, 5.15] }] })
    doc = setPrintSettings(doc, 'L', settingsOf(doc, 'L'))
    doc = changePrint(doc, 'L', 'Test', { paper: 'A3', orientation: 'portrait' }, 'all')
    for (const id of ['K', 'L']) {
      expect(settingsOf(doc, id)).toMatchObject({ paper: 'A3', orientation: 'portrait', center: [1500, 2000] })
      const page = printPage(doc, courseById(doc, id), 'Test')
      const sheet = page.descriptions?.box
      if (!sheet) throw new Error(`${id} has no description sheet`)
      expect(sheet.maxX).toBeLessThanOrEqual(page.mapArea.maxX + 1e-9)
      expect(sheet.minY).toBeGreaterThanOrEqual(page.mapArea.minY - 1e-9)
    }
    expect(settingsOf(doc, 'K').layout).toEqual([{ kind: 'descriptions', at: [5.15, 5.15] }])
  })
})

describe('a shared size', () => {
  it('changes the scale and description size of the courses that follow it', () => {
    let doc = changePrint(event(), 'K', 'Test', { printScale: 7500 }, 'all')
    expect(courseById(doc, 'K').printScale).toBe(7500)
    expect(courseById(doc, 'L').printScale).toBe(7500)
    expect(courseById(doc, ALL_CONTROLS).printScale).toBe(7500)
    doc = changePrint(doc, 'L', 'Test', { printScale: 5000 }, 'course')
    expect(followsSize(doc, courseById(doc, 'L'))).toBe(false)
    doc = changePrint(doc, 'K', 'Test', { descriptionCellSize: 7 }, 'all')
    expect(courseById(doc, 'K').descriptionCellSize).toBe(7)
    expect(courseById(doc, 'L')).toMatchObject({ printScale: 5000 })
    expect(courseById(doc, 'L').descriptionCellSize).toBeUndefined()
  })

  it('gives a new course the shared size', () => {
    const doc = changePrint(event(), 'K', 'Test', { printScale: 7500, descriptionCellSize: 5.5 }, 'all')
    const next = addCourse(doc, { id: 'M', name: 'New', printScale: 15000 })
    expect(courseById(next, 'M')).toMatchObject({ printScale: 7500, descriptionCellSize: 5.5 })
    expect(followsSize(next, courseById(next, 'M'))).toBe(true)
  })
})

describe('fitCourse for all courses', () => {
  it('fits every course that follows the shared page on it together, and only those', () => {
    let doc = changePrint(event(), 'L', 'Test', { center: [9000, 9000] }, 'course')
    doc = fitCourse(doc, 'K', 'Test', 'all')
    // Only K follows: the page is centred on K alone, and L keeps its own.
    expect(centreOf(doc, 'K')[0]).toBeCloseTo(1500, -1)
    expect(centreOf(doc, 'L')).toEqual([9000, 9000])
    doc = changePrint(doc, 'L', 'Test', { center: centreOf(doc, 'K') }, 'course')
    doc = fitCourse(doc, 'K', 'Test', 'all')
    expect(centreOf(doc, 'K')[0]).toBeCloseTo(1700, -1)
    expect(centreOf(doc, 'L')).toEqual(centreOf(doc, 'K'))
  })
})

describe('events saved before courses shared their page', () => {
  const placed = (center: [number, number]): PrintSettings => ({ paper: 'A4', orientation: 'portrait', center, margin: 5, layout: [] })

  it('share the page and scale most courses have; the others keep theirs', () => {
    const before = event()
    const old: EventDoc = {
      ...before,
      courses: [
        ...before.courses.map(c => ({ ...c, print: placed([1500, 2000]) })),
        { id: 'M', name: 'Odd', controls: ['c'], printScale: 15000, bends: {}, numberPositions: {}, print: placed([3000, 3000]) },
        { id: 'N', name: 'Unplaced', controls: ['a'], printScale: 10000, bends: {}, numberPositions: {} },
      ],
    }
    const doc = parseDoc(JSON.parse(JSON.stringify(old)), 10000)
    expect(doc.print).toEqual({ paper: 'A4', orientation: 'portrait', center: [1500, 2000], margin: 5, printScale: 10000 })
    for (const id of ['K', 'L', 'N']) {
      expect(followsPage(doc, courseById(doc, id))).toBe(true)
      expect(followsSize(doc, courseById(doc, id))).toBe(true)
    }
    expect(centreOf(doc, 'M')).toEqual([3000, 3000])
    expect(followsSize(doc, courseById(doc, 'M'))).toBe(false)
    // Placed courses keep exactly what they had.
    expect(courseById(doc, 'K').print).toEqual(placed([1500, 2000]))
    expect(parseDoc(JSON.parse(JSON.stringify(doc)), 10000)).toEqual(doc)
  })

  it('stay as they are when no course was placed', () => {
    const doc = parseDoc(JSON.parse(JSON.stringify(event())), 10000)
    expect(doc.print).toBeUndefined()
  })
})

describe('setPrintSettings', () => {
  it('makes the first settings an event gets its shared page, which the other courses then print', () => {
    const s = placed()
    const doc = setPrintSettings(event(), 'K', s)
    expect(doc.print).toMatchObject({ paper: 'A4', orientation: 'portrait', center: [1234, 2000], printScale: 10000 })
    expect(centreOf(doc, 'L')).toEqual([1234, 2000])
    function placed(): PrintSettings {
      return { paper: 'A4', orientation: 'portrait', center: [1234, 2000], margin: 5, layout: [] }
    }
  })
})
