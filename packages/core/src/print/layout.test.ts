import { describe, expect, it } from 'vitest'
import { addControl, addCourse, insertCourseControl, setPrintSettings } from '../course/commands.ts'
import {
  ALL_CONTROLS,
  CourseError,
  courseById,
  type EventDoc,
  emptyDoc,
  eventDocSchema,
  type Point,
  type PrintSettings,
} from '../course/doc.ts'
import { testEvent } from '../course/test-doc.ts'
import { allControlsSheet } from '../descriptions/sheet.ts'
import { type Primitive, primitivesBounds } from '../render/primitives.ts'
import {
  changePaper,
  changePrintSize,
  defaultPrintSettings,
  FIT_PADDING,
  FIT_STEP,
  fitCourse,
  pageGroundArea,
  pagePosition,
  pageSize,
  pageToPaperOffset,
  placeDescriptions,
  printPage,
  showDescriptions,
} from './layout.ts'

/** A course at 1:10 000 with two controls 1 km apart, east-west. */
function kilometre(): EventDoc {
  let doc = emptyDoc(10000)
  doc = addControl(doc, { id: 'a', kind: 'control', position: [1000, 2000] })
  doc = addControl(doc, { id: 'b', kind: 'control', position: [2000, 2000] })
  doc = addCourse(doc, { id: 'K', name: 'Km', printScale: 10000 })
  doc = insertCourseControl(doc, 'K', 'a')
  return insertCourseControl(doc, 'K', 'b')
}

const settings = (over: Partial<PrintSettings> = {}): PrintSettings => ({
  paper: 'A4',
  orientation: 'portrait',
  center: [1500, 2000],
  margin: 5,
  layout: [],
  ...over,
})

const circles = (ps: Primitive[]) => ps.filter((p): p is Extract<Primitive, { type: 'circle' }> => p.type === 'circle')

describe('pageSize', () => {
  it('gives A4 and A3 in both orientations', () => {
    expect(pageSize('A4', 'portrait')).toEqual([210, 297])
    expect(pageSize('A4', 'landscape')).toEqual([297, 210])
    expect(pageSize('A3', 'portrait')).toEqual([297, 420])
  })
})

describe('printPage', () => {
  it('prints at scale: 1 km is 100 mm at 1:10 000', () => {
    const doc = kilometre()
    const page = printPage(doc, courseById(doc, 'K'), 'Test', settings())
    const [a, b] = circles(page.course).map(c => c.center) as [Point, Point]
    expect(b[0] - a[0]).toBeCloseTo(100, 9)
    expect(b[1] - a[1]).toBeCloseTo(0, 9)
    // The centre of the settings lands in the middle of the map area, which is the page less 5 mm.
    expect(page.mapArea).toEqual({ minX: 5, minY: 5, maxX: 205, maxY: 292 })
    expect((a[0] + b[0]) / 2).toBeCloseTo(105, 9)
    expect(a[1]).toBeCloseTo(148.5, 9)
    expect(pagePosition(courseById(doc, 'K'), settings(), [2000, 2000])).toEqual(b)
  })

  it('shows the ground the map area covers: 200 × 287 mm at 1:10 000 is 2000 × 2870 m round the centre', () => {
    const doc = kilometre()
    const { groundArea } = printPage(doc, courseById(doc, 'K'), 'Test', settings())
    expect(groundArea.minX).toBeCloseTo(500, 9)
    expect(groundArea.maxX).toBeCloseTo(2500, 9)
    expect(groundArea.minY).toBeCloseTo(2000 - 1435, 9)
    expect(groundArea.maxY).toBeCloseTo(2000 + 1435, 9)
  })

  it('places the description sheet at its layout position, measured from the top-left corner of the page', () => {
    const doc = kilometre()
    const page = printPage(doc, courseById(doc, 'K'), 'Test', settings({ layout: [{ kind: 'descriptions', at: [20, 30] }] }))
    const box = page.descriptions?.box
    // 6 mm cells, 8 wide; rows: title, header, control 1, control 2 (no start or finish) = 4 rows.
    const pad = 0.05 * 6 * 0.5
    expect(box?.minX).toBeCloseTo(20 - pad, 9)
    expect(box?.maxX).toBeCloseTo(20 + 48 + pad, 9)
    expect(box?.maxY).toBeCloseTo(297 - 30 + pad, 9)
    expect(box?.minY).toBeCloseTo(297 - 30 - 4 * 6 - pad, 9)
    expect(page.descriptions?.primitives.every(p => p.role === 'description')).toBe(true)
    expect(printPage(doc, courseById(doc, 'K'), 'Test', settings()).descriptions).toBeNull()
  })
})

describe('defaultPrintSettings', () => {
  it('centres the map area on the course, upright for a tall course, sideways for a wide one', () => {
    const doc = testEvent() // course A spans 900 m east-west and 1000 m north-south
    const tall = defaultPrintSettings(doc, courseById(doc, 'A'), 'Test')
    expect(tall.orientation).toBe('portrait')
    expect(tall.center[0]).toBeGreaterThan(300)
    expect(tall.center[0]).toBeLessThan(600)
    expect(tall.center[1]).toBeGreaterThan(400)
    expect(tall.center[1]).toBeLessThan(600)
    expect(defaultPrintSettings(kilometre(), courseById(kilometre(), 'K'), 'Test').orientation).toBe('landscape')
    expect(tall).toMatchObject({ paper: 'A4', margin: 5 })
  })

  it('puts the description sheet in a corner of the map area that hides none of the course', () => {
    const doc = testEvent()
    const course = courseById(doc, 'A')
    const s = defaultPrintSettings(doc, course, 'Test')
    const page = printPage(doc, course, 'Test', s)
    const box = page.descriptions?.box
    if (!box) throw new Error('no sheet')
    // Inside the map area, in a corner.
    expect(box.minX).toBeGreaterThanOrEqual(page.mapArea.minX - 1e-9)
    expect(box.maxY).toBeLessThanOrEqual(page.mapArea.maxY + 1e-9)
    // No control circle under it.
    for (const c of circles(page.course)) {
      const inside = c.center[0] > box.minX && c.center[0] < box.maxX && c.center[1] > box.minY && c.center[1] < box.maxY
      expect(inside).toBe(false)
    }
  })

  it('uses the fallback centre for an empty course', () => {
    let doc = emptyDoc(15000)
    doc = addCourse(doc, { id: 'E', name: 'Empty', printScale: 15000 })
    expect(defaultPrintSettings(doc, courseById(doc, 'E'), 'Test', [123, 456]).center).toEqual([123, 456])
  })
})

describe('pageGroundArea and pageToPaperOffset', () => {
  it('give the whole sheet on the ground and move page primitives onto the course drawing', () => {
    const doc = kilometre()
    const course = courseById(doc, 'K')
    // A4 portrait at 1:10 000 is 2100 × 2970 m round the centre.
    expect(pageGroundArea(course, settings())).toEqual({ minX: 450, maxX: 2550, minY: 2000 - 1485, maxY: 2000 + 1485 })
    // A control circle on the page, moved by the offset, is where the course drawing has it (paper mm
    // from the map frame's origin: ground metres / 10 at 1:10 000).
    const page = printPage(doc, course, 'Test', settings())
    const [dx, dy] = pageToPaperOffset(course, settings())
    const [a] = circles(page.course)
    expect((a?.center[0] ?? 0) + dx).toBeCloseTo(100, 9)
    expect((a?.center[1] ?? 0) + dy).toBeCloseTo(200, 9)
  })
})

describe('placeDescriptions', () => {
  // Course K's sheet: 8 × 6 mm wide, 4 rows of 6 mm, and the thick outer line reaches 0.15 mm beyond.
  const pad = 0.15
  const place = (at: Point, over: Partial<PrintSettings> = {}) => {
    const doc = kilometre()
    return placeDescriptions(doc, courseById(doc, 'K'), 'Test', settings(over), at).layout
  }

  it('puts the sheet where it is dropped', () => {
    expect(place([40, 60])).toEqual([{ kind: 'descriptions', at: [40, 60] }])
  })

  it('keeps it inside the map area', () => {
    expect(place([-50, -50])).toEqual([{ kind: 'descriptions', at: [5 + pad, 5 + pad] }])
    const [element] = place([500, 500])
    expect(element?.at[0]).toBeCloseTo(205 - pad - 48, 9)
    expect(element?.at[1]).toBeCloseTo(292 - pad - 24, 9)
  })

  it('replaces the sheet and keeps other elements', () => {
    const layout = place([40, 60], { layout: [{ kind: 'descriptions', at: [10, 10] }] })
    expect(layout).toEqual([{ kind: 'descriptions', at: [40, 60] }])
  })
})

describe('changePaper', () => {
  const change = (at: Point, paper: 'A4' | 'A3', orientation: 'portrait' | 'landscape') => {
    const doc = kilometre()
    const s = settings({ layout: [{ kind: 'descriptions', at }] })
    return changePaper(doc, courseById(doc, 'K'), 'Test', s, paper, orientation)
  }

  it('keeps the centre and the paper choice', () => {
    expect(change([20, 20], 'A3', 'landscape')).toMatchObject({ paper: 'A3', orientation: 'landscape', center: [1500, 2000] })
  })

  it('keeps a sheet in the bottom-right corner in that corner', () => {
    // 2 mm in from the bottom-right corner of the A4 portrait map area ...
    const right = 205 - 0.15 - 48 - 2
    const bottom = 292 - 0.15 - 24 - 2
    const [element] = change([right, bottom], 'A4', 'landscape').layout
    // ... and 2 mm in from the bottom-right corner of the landscape one (292 × 205).
    expect(element?.at[0]).toBeCloseTo(292 - 0.15 - 48 - 2, 9)
    expect(element?.at[1]).toBeCloseTo(205 - 0.15 - 24 - 2, 9)
  })

  it('keeps a sheet near the top-left where it was', () => {
    expect(change([30, 40], 'A3', 'portrait').layout).toEqual([{ kind: 'descriptions', at: [30, 40] }])
  })
})

describe('changePrintSize', () => {
  // 2 mm in from the bottom-right corner of the A4 portrait map area, with 6 mm cells (48 × 24 mm).
  const corner = (cell: number, rows: number) => [205 - cell * 0.025 - 8 * cell - 2, 292 - cell * 0.025 - rows * cell - 2]
  const placed = () => setPrintSettings(kilometre(), 'K', settings({ layout: [{ kind: 'descriptions', at: corner(6, 4) as Point }] }))

  it('keeps a sheet in its corner when the cells get bigger', () => {
    const course = courseById(changePrintSize(placed(), 'K', 'Test', { descriptionCellSize: 7 }), 'K')
    expect(course.descriptionCellSize).toBe(7)
    const [x, y] = corner(7, 4)
    expect(course.print?.layout[0]?.at[0]).toBeCloseTo(x as number, 9)
    expect(course.print?.layout[0]?.at[1]).toBeCloseTo(y as number, 9)
  })

  it('keeps the page centre and the sheet at another scale', () => {
    const course = courseById(changePrintSize(placed(), 'K', 'Test', { printScale: 7500 }), 'K')
    expect(course.printScale).toBe(7500)
    expect(course.print).toEqual(courseById(placed(), 'K').print)
  })

  it('only changes the course when it has no print settings of its own', () => {
    const course = courseById(changePrintSize(kilometre(), 'K', 'Test', { printScale: 5000 }), 'K')
    expect(course.printScale).toBe(5000)
    expect(course).not.toHaveProperty('print')
  })
})

describe('fitCourse', () => {
  /** A course whose two controls lie `km` apart east-west, printed at `scale`. */
  function long(km: number, scale = 10000): EventDoc {
    let doc = emptyDoc(scale)
    doc = addControl(doc, { id: 'a', kind: 'control', position: [1000, 2000] })
    doc = addControl(doc, { id: 'b', kind: 'control', position: [1000 + km * 1000, 2000] })
    doc = addCourse(doc, { id: 'K', name: 'Km', printScale: scale })
    doc = insertCourseControl(doc, 'K', 'a')
    return insertCourseControl(doc, 'K', 'b')
  }
  /** Whether the course's drawing lies inside the map area with FIT_PADDING round it. */
  const fits = (doc: EventDoc, s: PrintSettings) => {
    const page = printPage(doc, courseById(doc, 'K'), 'Test', s)
    const b = primitivesBounds(page.course)
    const a = page.mapArea
    const pad = FIT_PADDING - 1e-6
    return !!b && b.minX >= a.minX + pad && b.maxX <= a.maxX - pad && b.minY >= a.minY + pad && b.maxY <= a.maxY - pad
  }
  const fitted = (doc: EventDoc, s = settings({ center: [0, 0] })) => {
    const next = fitCourse(setPrintSettings(doc, 'K', s), 'K', 'Test')
    return { doc: next, course: courseById(next, 'K'), settings: courseById(next, 'K').print as PrintSettings }
  }

  it('centres a course that fits and keeps its scale', () => {
    const { course, settings: s, doc } = fitted(long(1))
    expect(course.printScale).toBe(10000)
    expect(s.paper).toBe('A4')
    expect(fits(doc, s)).toBe(true)
    expect(s.center[0]).toBeCloseTo(1500, -1)
    expect(s.center[1]).toBeCloseTo(2000, -1)
  })

  it('makes the scale smaller in steps until the course fits, and no further', () => {
    // 3 km at 1:10 000 is 300 mm: too wide for the 190 mm left on A4 portrait.
    const { course, settings: s, doc } = fitted(long(3))
    expect(course.printScale % FIT_STEP).toBe(0)
    expect(course.printScale).toBeGreaterThan(15000)
    expect(fits(doc, s)).toBe(true)
    const tighter = { ...doc, courses: doc.courses.map(c => ({ ...c, printScale: course.printScale - FIT_STEP })) }
    const page = printPage(tighter, courseById(tighter, 'K'), 'Test', s)
    const b = primitivesBounds(page.course)
    expect(b && b.maxX - b.minX).toBeGreaterThan(page.mapArea.maxX - page.mapArea.minX - 2 * FIT_PADDING)
  })

  it('never makes the scale larger', () => {
    expect(fitted(long(0.2, 15000)).course.printScale).toBe(15000)
  })

  it('centres the course in the part of the map area bands leave free', () => {
    const header = { id: 'h', kind: 'shape', shape: 'rect', anchor: 'tl', offset: [0, 0], stretch: [0, 0], size: [1, 40], pushMap: true }
    const doc = { ...long(1), printLayout: { elements: [header] } } as EventDoc
    const { settings: s, doc: next } = fitted(doc)
    const page = printPage(next, courseById(next, 'K'), 'Test', s)
    const b = primitivesBounds(page.course)
    // The header reaches 40 mm down from the page's top edge.
    expect(page.mapArea.maxY).toBeCloseTo(297 - 40, 6)
    expect(b && (b.minY + b.maxY) / 2).toBeCloseTo((page.mapArea.minY + page.mapArea.maxY) / 2, 6)
    expect(fits(next, s)).toBe(true)
  })

  it('leaves a course with nothing to print as it is', () => {
    const doc = addCourse(emptyDoc(10000), { id: 'K', name: 'Empty', printScale: 10000 })
    expect(fitCourse(doc, 'K', 'Test')).toBe(doc)
  })
})

describe('setPrintSettings', () => {
  it('stores print settings with the course, and null goes back to the defaults', () => {
    const doc = setPrintSettings(kilometre(), 'K', settings({ paper: 'A3', layout: [{ kind: 'descriptions', at: [10, 10] }] }))
    expect(courseById(doc, 'K').print).toMatchObject({ paper: 'A3' })
    expect(eventDocSchema.parse(JSON.parse(JSON.stringify(doc)))).toEqual(doc)
    expect(courseById(setPrintSettings(doc, 'K', null), 'K')).not.toHaveProperty('print')
  })

  it('refuses settings that make no sense', () => {
    const bad = (s: Partial<PrintSettings>) => {
      try {
        setPrintSettings(kilometre(), 'K', settings(s))
      } catch (e) {
        return e instanceof CourseError ? e.code : e
      }
      return null
    }
    expect(bad({ margin: -1 })).toBe('invalid_print')
    expect(bad({ center: [Number.NaN, 0] })).toBe('invalid_print')
    expect(bad({ paper: 'B5' as 'A4' })).toBe('invalid_print')
  })
})

describe('the all-controls page', () => {
  const texts = (ps: Primitive[]) => ps.flatMap(p => (p.type === 'text' ? [p.text] : []))

  it('prints every control with its code, at the first course scale by default, with a sheet of every control by code', () => {
    const doc = testEvent()
    const all = courseById(doc, ALL_CONTROLS)
    expect(all).toMatchObject({ name: 'All controls', printScale: 15000, controls: [] })
    const page = printPage(doc, all, 'Test')
    expect(texts(page.course).sort()).toEqual(['31', '32', '33'])
    const sheet = allControlsSheet(doc, 'Test')
    expect(sheet[1]).toMatchObject({ kind: 'header', name: 'All controls' })
    expect(sheet.slice(2).map(l => (l.kind === 'control' ? (l.start ? 'start' : l.code) : l.kind))).toEqual(['start', '31', '32', '33'])
    expect(page.descriptions).not.toBeNull()
  })

  it('keeps its page, scale and cell size in the event, like a course', () => {
    let doc = setPrintSettings(testEvent(), ALL_CONTROLS, settings({ paper: 'A3', layout: [] }))
    doc = changePrintSize(doc, ALL_CONTROLS, 'Test', { printScale: 7500, descriptionCellSize: 5 })
    expect(doc.allControls).toEqual({ printScale: 7500, descriptionCellSize: 5, print: settings({ paper: 'A3', layout: [] }) })
    expect(courseById(doc, ALL_CONTROLS)).toMatchObject({ printScale: 7500, descriptionCellSize: 5, print: { paper: 'A3' } })
    expect(eventDocSchema.parse(JSON.parse(JSON.stringify(doc)))).toEqual(doc)
    expect(courseById(setPrintSettings(doc, ALL_CONTROLS, null), ALL_CONTROLS)).not.toHaveProperty('print')
    // It is not a course.
    expect(doc.courses.map(c => c.id)).toEqual(['A', 'B'])
    expect(() => eventDocSchema.parse({ ...doc, courses: [{ ...doc.courses[0], id: ALL_CONTROLS }] })).toThrow()
  })
})

describe('showDescriptions', () => {
  it('takes the description sheet off the page and puts it back in the best corner', () => {
    const doc = kilometre()
    const course = courseById(doc, 'K')
    const s = defaultPrintSettings(doc, course, 'Test')
    const off = showDescriptions(doc, course, 'Test', s, false)
    expect(off.layout).toEqual([])
    expect(printPage(doc, course, 'Test', off).descriptions).toBeNull()
    expect(showDescriptions(doc, course, 'Test', off, true).layout).toEqual(s.layout)
    expect(showDescriptions(doc, course, 'Test', s, true)).toBe(s)
  })
})
