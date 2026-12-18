// The printed page of a course: paper, the map area on it (the page less a white margin), which part of
// the map it shows, and everything drawn on the page in page millimetres (y up, origin at the page's
// bottom-left corner, as in PDF). The worker draws the map into the map area and these primitives on
// top; the print view shows the same layout, so what the setter sees is what is printed.
import { type CourseChange, setPrintSettings, updateCourse } from '../course/commands.ts'
import {
  ALL_CONTROLS,
  type Course,
  commonSize,
  courseById,
  DEFAULT_CELL_SIZE,
  type EventDoc,
  type LayoutElement,
  type Orientation,
  PAPERS,
  type Paper,
  type Point,
  type PrintPageFields,
  type PrintSettings,
  pageOf,
  type SharedPrint,
  samePage,
} from '../course/doc.ts'
import { specialsDrawing } from '../course/specials.ts'
import { allControlsDrawing, courseDrawing, numberOutlines } from '../course/symbols.ts'
import { descriptionSheet, drawDescriptionSheet, SHEET } from '../descriptions/sheet.ts'
import { type Bounds, type PathCommand, type Primitive, pathPoints, primitivesBounds, transformPrimitives } from '../render/primitives.ts'
import type { FontId } from '../text/fonts.ts'
import type { Extent } from '../tiles.ts'
import { composeLayout, layoutFor, type PageContext, type PlacedElement, whiteAreaPath } from './compose.ts'
import type { PrintLayout } from './elements.ts'
import { roundedRect } from './marks.ts'

export const DEFAULT_MARGIN = 5
const DEFAULT_PAPER: Paper = 'A4'

/** Page width and height in mm. */
export function pageSize(paper: Paper, orientation: Orientation): Point {
  const [w, h] = PAPERS[paper]
  return orientation === 'portrait' ? [w, h] : [h, w]
}

export type PrintPage = {
  /** Page width and height, mm. */
  size: Point
  /**
   * Where the map is drawn on the page, mm (y up): inside the margin, less the layout's bands that keep
   * the map clear. Bands cover the map; they do not move it (`pagePosition` places ground points).
   */
  mapArea: Bounds
  /** The map area's outline (rounded corners when the layout has them): the map and the course are clipped to it. */
  mapClip: PathCommand[]
  /** The part of the map the map area shows, ground metres in the map frame. */
  groundArea: Extent
  printScale: number
  /** Course and special symbols, page mm; to be drawn in purple with Multiply, clipped to the map area. */
  course: Primitive[]
  /** White outlines of the control numbers (when the event has them): drawn under the course, as they are, clipped to the map area. */
  numberOutlines: Primitive[]
  /** The description sheet, page mm, drawn in black on a white box; null when the course prints none. */
  descriptions: { box: Bounds; primitives: Primitive[] } | null
  /** The print layout's elements, bottom to top, with fields filled in for the course; drawn above the course. */
  elements: PlacedElement[]
  /** White areas, page mm (y up): drawn white over the map and under the course, clipped to the map area. */
  whiteAreas: PlacedWhiteArea[]
  /** The line round the map area, if the layout has one: drawn above the course, under the elements. */
  mapOutline: Primitive[]
}

/** A white area on the page: its outline (page mm, y up) and the white fill that draws it. */
export type PlacedWhiteArea = { id: string; on: 'map' | 'page'; commands: PathCommand[]; primitives: Primitive[]; locked: boolean }

/** Ground metres -> page mm for a page showing `center` in the middle of `mapArea`. */
export function groundToPage(center: Point, mapArea: Bounds, printScale: number): (p: Point) => Point {
  const [cx, cy] = [(mapArea.minX + mapArea.maxX) / 2, (mapArea.minY + mapArea.maxY) / 2]
  return ([x, y]) => [cx + ((x - center[0]) * 1000) / printScale, cy + ((y - center[1]) * 1000) / printScale]
}

/** The map area of a page: the page less the margin on every side. */
export function mapAreaOf(size: Point, margin: number): Bounds {
  return { minX: margin, minY: margin, maxX: size[0] - margin, maxY: size[1] - margin }
}

/**
 * The map area a course's page leaves for the map and the description sheet: inside the margin, less
 * the layout's bands. (Fields are left empty: a band's height does not depend on them in practice.)
 */
function freeArea(doc: EventDoc, course: Course, title: string, settings: PrintSettings): Bounds {
  return composeLayout(doc, course, title, settings, pageSize(settings.paper, settings.orientation)).mapArea
}

/** The description sheet's rows, its size in mm and its primitives with the top-left corner at (0, 0). */
function sheetOf(doc: EventDoc, course: Course, title: string) {
  const cell = course.descriptionCellSize ?? DEFAULT_CELL_SIZE
  const lines = descriptionSheet(doc, course, title)
  // The outer thick line reaches half its width beyond the cells.
  const pad = (SHEET.thickLine * cell) / 2
  return { primitives: drawDescriptionSheet(lines, cell), width: SHEET.columns * cell, height: lines.length * cell, pad }
}

/** How much of the course lies in a box (page mm): points of its primitives inside it. */
function covered(primitives: Primitive[], box: Bounds): number {
  let n = 0
  for (const p of primitives) {
    const points: Point[] =
      p.type === 'circle'
        ? [p.center]
        : p.type === 'text' || p.type === 'textLine'
          ? [p.at]
          : p.type === 'polyline'
            ? p.points
            : p.type === 'image'
              ? [
                  [p.box.minX, p.box.minY],
                  [p.box.maxX, p.box.maxY],
                ]
              : pathPoints(p.commands)
    for (const [x, y] of points) if (x >= box.minX && x <= box.maxX && y >= box.minY && y <= box.maxY) n++
  }
  return n
}

/** What a course draws (its symbols and special symbols) in ground metres, or null when it draws nothing. */
function groundBounds(doc: EventDoc, course: Course): Bounds | null {
  const drawing =
    course.id === ALL_CONTROLS
      ? allControlsDrawing(doc, course.printScale)
      : [...courseDrawing(doc, course), ...specialsDrawing(doc, course.id, course.printScale)]
  const b = primitivesBounds(drawing)
  const m = (v: number) => (v * course.printScale) / 1000
  return b && { minX: m(b.minX), minY: m(b.minY), maxX: m(b.maxX), maxY: m(b.maxY) }
}

const union = (boxes: (Bounds | null)[]): Bounds | null =>
  boxes.reduce<Bounds | null>(
    (u, b) =>
      !b
        ? u
        : !u
          ? b
          : {
              minX: Math.min(u.minX, b.minX),
              minY: Math.min(u.minY, b.minY),
              maxX: Math.max(u.maxX, b.maxX),
              maxY: Math.max(u.maxY, b.maxY),
            },
    null,
  )

/**
 * The page of an event that has not placed one: A4, the map area centred on all its courses together
 * (on every control when no course has any; on `fallback` when there are none), portrait or
 * landscape after their shape.
 */
export function defaultPage(doc: EventDoc, fallback: Point = [0, 0]): PrintPageFields {
  const b = union(doc.courses.map(c => groundBounds(doc, c))) ?? groundBounds(doc, courseById(doc, ALL_CONTROLS))
  const center: Point = b ? [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2] : fallback
  const orientation: Orientation = b && b.maxX - b.minX > b.maxY - b.minY ? 'landscape' : 'portrait'
  return { paper: DEFAULT_PAPER, orientation, center, margin: DEFAULT_MARGIN }
}

/** The event's shared page and size: its own, or worked out from its courses. */
export function sharedPrintOf(doc: EventDoc, fallback?: Point): SharedPrint {
  if (doc.print) return doc.print
  const size = commonSize(doc) ?? { printScale: courseById(doc, ALL_CONTROLS).printScale }
  return { ...defaultPage(doc, fallback), ...size }
}

/** The event with its shared page and size written down, so that changes can start from them. */
export function withSharedPrint(doc: EventDoc, fallback?: Point): EventDoc {
  return doc.print ? doc : { ...doc, print: sharedPrintOf(doc, fallback) }
}

/** Whether a course prints the event's shared page (its own is the same, or it has none). */
export function followsPage(doc: EventDoc, course: Course): boolean {
  return !course.print || !doc.print || samePage(course.print, doc.print)
}

/** Whether a course prints at the event's shared scale and description size. */
export function followsSize(doc: EventDoc, course: Course): boolean {
  if (!doc.print) return true
  const cells = (c: { descriptionCellSize?: number | undefined }) => c.descriptionCellSize ?? DEFAULT_CELL_SIZE
  return course.printScale === doc.print.printScale && cells(course) === cells(doc.print)
}

/**
 * Print settings for a course that has none: the event's shared page (see defaultPage when it has
 * none), with the description sheet in the corner of the map area where it covers the least of the course.
 */
export function defaultPrintSettings(doc: EventDoc, course: Course, title: string, fallback: Point = [0, 0]): PrintSettings {
  const settings: PrintSettings = { ...pageOf(sharedPrintOf(doc, fallback)), layout: [] }
  return { ...settings, layout: [{ kind: 'descriptions', at: bestCorner(doc, course, title, settings) }] }
}

/**
 * The top-left corner (page mm, y down) of the corner of the map area that hides the least of the course,
 * and of those the least of the layout's texts and images.
 */
function bestCorner(doc: EventDoc, course: Course, title: string, settings: PrintSettings): Point {
  const size = pageSize(settings.paper, settings.orientation)
  const composed = composeLayout(doc, course, title, settings, size)
  const area = composed.mapArea
  const sheet = sheetOf(doc, course, title)
  // What the layout prints over the map that the sheet should not hide: its texts and images.
  const printed = composed.elements.flatMap(e => {
    const b = e.kind === 'text' || e.kind === 'image' ? primitivesBounds(e.primitives) : null
    return b ? [b] : []
  })
  const overlap = (box: Bounds) =>
    printed.reduce(
      (sum, b) =>
        sum +
        Math.max(0, Math.min(box.maxX, b.maxX) - Math.max(box.minX, b.minX)) *
          Math.max(0, Math.min(box.maxY, b.maxY) - Math.max(box.minY, b.minY)),
      0,
    )
  const toPage = groundToPage(settings.center, area, course.printScale)
  const offset = toPage([0, 0])
  const onPage = transformPrimitives([...courseDrawing(doc, course), ...specialsDrawing(doc, course.id, course.printScale)], 1, offset)
  const [w, h] = [sheet.width + 2 * sheet.pad, sheet.height + 2 * sheet.pad]
  const corners: Point[] = [
    [area.minX, area.maxY], // top left (y up: the top of the box)
    [area.maxX - w, area.maxY],
    [area.minX, area.minY + h],
    [area.maxX - w, area.minY + h],
  ]
  // The least of the course first; between corners that hide as much of it, the least of the layout's texts and images.
  let best = corners[0] as Point
  let least = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY]
  for (const [x, top] of corners) {
    const box = { minX: x, maxX: x + w, minY: top - h, maxY: top }
    const score = [covered(onPage, box), overlap(box)] as const
    if (score[0] < (least[0] as number) || (score[0] === least[0] && score[1] < (least[1] as number))) {
      least = [...score]
      best = [x, top]
    }
  }
  // Stored y down from the page's top edge, at the sheet's own corner (inside its outer line).
  return [best[0] + sheet.pad, size[1] - best[1] + sheet.pad]
}

/** The settings a course prints with: its own, or the event's shared page with the sheet in its best corner. */
export function printSettingsOf(doc: EventDoc, course: Course, title: string, fallback?: Point): PrintSettings {
  return course.print ?? defaultPrintSettings(doc, course, title, fallback)
}

/**
 * The printed page of a course, `title` (the event's name) heading its description sheet; `context`
 * fills in the layout's fields that are not in the document (date, club, map details).
 */
export function printPage(
  doc: EventDoc,
  course: Course,
  title: string,
  settings: PrintSettings = printSettingsOf(doc, course, title),
  context: PageContext = {},
): PrintPage {
  const size = pageSize(settings.paper, settings.orientation)
  // The page shows settings.center in the middle of the area inside the margin, bands or not.
  const frame = mapAreaOf(size, settings.margin)
  const toPage = groundToPage(settings.center, frame, course.printScale)
  const layout = composeLayout(doc, course, title, settings, size, context)
  const { mapArea } = layout
  const ground = (x: number, y: number): Point => [
    settings.center[0] + ((x - (frame.minX + frame.maxX) / 2) * course.printScale) / 1000,
    settings.center[1] + ((y - (frame.minY + frame.maxY) / 2) * course.printScale) / 1000,
  ]
  const [minX, minY] = ground(mapArea.minX, mapArea.minY)
  const [maxX, maxY] = ground(mapArea.maxX, mapArea.maxY)
  const groundArea: Extent = { minX, minY, maxX, maxY }
  // Course symbols are in paper mm from the map frame's origin at the print scale: shift them so the
  // frame's origin lands where toPage puts it.
  const origin = toPage([0, 0])
  const drawing = [...specialsDrawing(doc, course.id, course.printScale), ...courseDrawing(doc, course)]
  const onPage = transformPrimitives(drawing, 1, origin)
  return {
    size,
    mapArea,
    mapClip: layout.mapClip,
    groundArea,
    printScale: course.printScale,
    course: onPage,
    numberOutlines: doc.numberOutline ? numberOutlines(onPage) : [],
    descriptions: descriptionsOn(doc, course, title, settings.layout, size),
    elements: layout.elements,
    mapOutline: mapOutline(layoutFor(doc, settings).mapArea, mapArea, layout.mapClip),
    whiteAreas: (layoutFor(doc, settings).whiteAreas ?? [])
      .filter(a => !a.hidden)
      .map(a => {
        // On the map: through the page's ground mapping; on the page: y down from the top to y up.
        const commands = whiteAreaPath(a.nodes, a.on === 'map' ? toPage : ([x, y]) => [x, size[1] - y])
        const fill: Primitive = { type: 'path', role: 'layout', owner: a.id, commands, lineWidth: 0, filled: true, color: '#ffffff' }
        return { id: a.id, on: a.on, commands, primitives: [fill], locked: a.locked === true }
      }),
  }
}

/**
 * The coloured bands round the map area (outermost first, each just outside the next), the line on its
 * edge, and that line's shifted copies under it.
 */
function mapOutline(spec: PrintLayout['mapArea'], area: Bounds, clip: PathCommand[]): Primitive[] {
  const radius = spec?.radius ?? 0
  const out: Primitive[] = []
  let reach = (spec?.bands ?? []).reduce((sum, band) => sum + band.width, 0)
  for (const band of spec?.bands ?? []) {
    const d = reach - band.width / 2
    reach -= band.width
    const around = { minX: area.minX - d, minY: area.minY - d, maxX: area.maxX + d, maxY: area.maxY + d }
    out.push({
      type: 'path',
      role: 'layout',
      commands: roundedRect(around, radius > 0 ? radius + d : 0),
      lineWidth: band.width,
      join: 'miter',
      color: band.color,
    })
  }
  const stroke = spec?.stroke
  if (!stroke) return out
  // The farthest copy first, so the nearer ones lie over it.
  for (const echo of [...(spec.echoes ?? [])].sort((a, b) => b.shift - a.shift))
    out.push(
      ...transformPrimitives(
        [
          {
            type: 'path',
            role: 'layout',
            commands: clip,
            lineWidth: stroke.width,
            join: 'round',
            color: echo.color,
            ...(echo.opacity !== undefined && echo.opacity < 1 ? { opacity: echo.opacity } : {}),
          },
        ],
        1,
        [echo.shift, -echo.shift],
      ),
    )
  out.push({ type: 'path', role: 'layout', commands: clip, lineWidth: stroke.width, join: 'round', color: stroke.color })
  return out
}

function descriptionsOn(doc: EventDoc, course: Course, title: string, layout: LayoutElement[], size: Point): PrintPage['descriptions'] {
  const element = layout.find(e => e.kind === 'descriptions')
  if (!element) return null
  const sheet = sheetOf(doc, course, title)
  const [x, yDown] = element.at
  const top = size[1] - yDown
  return {
    box: { minX: x - sheet.pad, maxX: x + sheet.width + sheet.pad, minY: top - sheet.height - sheet.pad, maxY: top + sheet.pad },
    primitives: transformPrimitives(sheet.primitives, 1, [x, top]),
  }
}

/** The fonts the page's layout elements use: the ones to embed in its PDF or load in the browser. */
export function fontsOnPage(page: PrintPage): FontId[] {
  const fonts = new Set<FontId>()
  for (const e of page.elements) for (const p of e.primitives) if (p.type === 'textLine') fonts.add(p.font)
  return [...fonts]
}

/** Where a ground point is printed: page mm (y up) for a course with these settings. */
export function pagePosition(course: Course, settings: PrintSettings, p: Point): Point {
  const size = pageSize(settings.paper, settings.orientation)
  return groundToPage(settings.center, mapAreaOf(size, settings.margin), course.printScale)(p)
}

/** The whole sheet of paper (map area and margin) in ground metres: the frame the print view shows. */
export function pageGroundArea(course: Course, settings: PrintSettings): Extent {
  const [w, h] = pageSize(settings.paper, settings.orientation)
  const half = (mm: number) => (mm * course.printScale) / 2000
  const [x, y] = settings.center
  return { minX: x - half(w), maxX: x + half(w), minY: y - half(h), maxY: y + half(h) }
}

/**
 * What to add to page mm (y up) to get paper mm in the map frame at the course's print scale, the
 * coordinates course symbols are drawn in: the print view draws the page's primitives on the map with it.
 */
export function pageToPaperOffset(course: Course, settings: PrintSettings): Point {
  const [x, y] = pagePosition(course, settings, [0, 0])
  return [-x, -y]
}

/** Where the description sheet's top-left corner (page mm, y down) may go: the sheet stays in the map area, clear of bands. */
function sheetRange(doc: EventDoc, course: Course, title: string, settings: PrintSettings) {
  const [, height] = pageSize(settings.paper, settings.orientation)
  const area = freeArea(doc, course, title, settings)
  const sheet = sheetOf(doc, course, title)
  const x = { min: area.minX + sheet.pad, max: area.maxX - sheet.pad - sheet.width }
  const y = { min: height - area.maxY + sheet.pad, max: height - area.minY - sheet.pad - sheet.height }
  return { x, y }
}

const clampTo = (v: number, r: { min: number; max: number }) => Math.max(r.min, Math.min(Math.max(r.min, r.max), v))

/**
 * The settings with the description sheet's top-left corner at `at` (page mm, y down), kept inside the
 * map area (at its top-left when it is bigger than the map area).
 */
export function placeDescriptions(doc: EventDoc, course: Course, title: string, settings: PrintSettings, at: Point): PrintSettings {
  const range = sheetRange(doc, course, title, settings)
  const placed: LayoutElement = { kind: 'descriptions', at: [clampTo(at[0], range.x), clampTo(at[1], range.y)] }
  const others = settings.layout.filter(e => e.kind !== 'descriptions')
  return { ...settings, layout: [...others, placed] }
}

/** The settings with the description sheet on the page (in the corner that hides the least of the course) or off it. */
export function showDescriptions(doc: EventDoc, course: Course, title: string, settings: PrintSettings, show: boolean): PrintSettings {
  const others = settings.layout.filter(e => e.kind !== 'descriptions')
  if (!show) return { ...settings, layout: others }
  if (others.length < settings.layout.length) return settings
  return { ...settings, layout: [...others, { kind: 'descriptions', at: bestCorner(doc, course, title, settings) }] }
}

/**
 * The settings with the description sheet moved from where it is on one page to the same place on
 * another (other paper, or a sheet of another size): it keeps its distance from the nearest side and
 * the nearest top or bottom of the map area, so a sheet in a corner stays in that corner.
 */
function keepSheetPlace(
  doc: EventDoc,
  title: string,
  from: { course: Course; settings: PrintSettings },
  to: { course: Course; settings: PrintSettings },
): PrintSettings {
  const element = from.settings.layout.find(e => e.kind === 'descriptions')
  if (!element) return to.settings
  const a = sheetRange(doc, from.course, title, from.settings)
  const b = sheetRange(doc, to.course, title, to.settings)
  const keep = (v: number, a: { min: number; max: number }, b: { min: number; max: number }) =>
    v - a.min <= a.max - v ? b.min + (v - a.min) : b.max - (a.max - v)
  return placeDescriptions(doc, to.course, title, to.settings, [keep(element.at[0], a.x, b.x), keep(element.at[1], a.y, b.y)])
}

/** The settings on other paper or the other way round: the page keeps its centre, the description sheet its corner. */
export function changePaper(
  doc: EventDoc,
  course: Course,
  title: string,
  settings: PrintSettings,
  paper: Paper,
  orientation: Orientation,
): PrintSettings {
  return keepSheetPlace(doc, title, { course, settings }, { course, settings: { ...settings, paper, orientation } })
}

/** Steps "fit course" takes between scales, and the room it leaves round the course on the page (mm). */
export const FIT_STEP = 500
export const FIT_PADDING = 5
const MAX_PRINT_SCALE = 100000

/** Whether a change is to all courses (the event's shared page and size) or to one course only. */
export type PrintScope = 'all' | 'course'
export type PrintChange = Partial<PrintPageFields> & { printScale?: number; descriptionCellSize?: number }

const PAGE_KEYS = ['paper', 'orientation', 'center', 'margin'] as const

/** The ids of every page the event prints: its courses, and the all-controls page when it has controls. */
const pageIds = (doc: EventDoc): string[] => [
  ...doc.courses.map(c => c.id),
  ...(doc.controls.length || doc.allControls ? [ALL_CONTROLS] : []),
]

/**
 * The event with a change to how a course is printed: its paper, orientation, map area centre or
 * margin (the page), its scale or description cell size (the size). For one course, only that course
 * changes. For all courses, the shared page and size change, and with them every course that follows
 * them (see followsPage, followsSize) and the course the change was made on; courses that differ keep
 * what they have. Description sheets keep their corners. `fallback` centres the page of an event
 * without controls.
 */
export function changePrint(
  doc: EventDoc,
  courseId: string,
  title: string,
  change: PrintChange,
  scope: PrintScope,
  fallback?: Point,
): EventDoc {
  const start = withSharedPrint(doc, fallback)
  const page = Object.fromEntries(PAGE_KEYS.filter(k => change[k] !== undefined).map(k => [k, change[k]])) as Partial<PrintPageFields>
  const size = {
    ...(change.printScale !== undefined ? { printScale: change.printScale } : {}),
    ...(change.descriptionCellSize !== undefined ? { descriptionCellSize: change.descriptionCellSize } : {}),
  }
  let next = start
  for (const id of scope === 'course' ? [courseId] : pageIds(start)) {
    const course = courseById(start, id)
    const here = id === courseId
    next = changeOne(next, id, title, {
      page: here || followsPage(start, course) ? page : {},
      size: here || followsSize(start, course) ? size : {},
      // A course without settings of its own prints the shared page: it needs its own only for a change to it alone.
      write: course.print !== undefined || (scope === 'course' && Object.keys(page).length > 0),
      fallback,
    })
  }
  if (scope === 'course') return next
  const shared = start.print as SharedPrint
  return { ...next, print: { ...shared, ...page, ...size } }
}

/** One course with a page and size change; its own settings are written when it has them or needs them. */
function changeOne(
  doc: EventDoc,
  id: string,
  title: string,
  {
    page,
    size,
    write,
    fallback,
  }: {
    page: Partial<PrintPageFields>
    size: { printScale?: number; descriptionCellSize?: number }
    write: boolean
    fallback?: Point | undefined
  },
): EventDoc {
  const before = courseById(doc, id)
  const settings = printSettingsOf(doc, before, title, fallback)
  const next = Object.keys(size).length ? updateCourse(doc, id, size) : doc
  if (!write || (!Object.keys(page).length && !Object.keys(size).length)) return next
  const after = courseById(next, id)
  const to = { ...settings, ...page }
  return setPrintSettings(next, id, keepSheetPlace(next, title, { course: before, settings }, { course: after, settings: to }))
}

/**
 * The centre and scale that fit courses on a page with these settings: centred on what they draw
 * together, and the scale made smaller (in steps of FIT_STEP, never larger than `from`) until it all fits
 * with FIT_PADDING round it in the map area left free of bands. Null when they draw nothing.
 */
function fitPage(
  doc: EventDoc,
  ids: string[],
  title: string,
  settings: PrintSettings,
  from: number,
): { center: Point; printScale: number } | null {
  const courses = ids.map(id => courseById(doc, id))
  const first = courses[0]
  if (!first) return null
  const frame = mapAreaOf(pageSize(settings.paper, settings.orientation), settings.margin)
  const area = freeArea(doc, first, title, settings)
  const [room, roomY] = [area.maxX - area.minX - 2 * FIT_PADDING, area.maxY - area.minY - 2 * FIT_PADDING]
  // Each course's drawing in paper mm at a print scale (symbols in mm do not grow with the scale).
  const drawingAt = (printScale: number) =>
    union(
      courses.map(c => {
        const course = { ...c, printScale }
        return primitivesBounds(
          c.id === ALL_CONTROLS
            ? allControlsDrawing(doc, printScale)
            : [...courseDrawing(doc, course), ...specialsDrawing(doc, course.id, printScale)],
        )
      }),
    )
  const start = drawingAt(from)
  if (!start) return null
  // Paper mm scale with the print scale, symbols less so: start from the scale the extent alone
  // needs, then step until the symbols fit too.
  const needed = Math.max((start.maxX - start.minX) / room, (start.maxY - start.minY) / roomY) * from
  let printScale = Math.max(from, Math.ceil(needed / FIT_STEP) * FIT_STEP)
  let b = drawingAt(printScale) ?? start
  while (printScale < MAX_PRINT_SCALE && (b.maxX - b.minX > room || b.maxY - b.minY > roomY)) {
    printScale = Math.min(MAX_PRINT_SCALE, (Math.floor(printScale / FIT_STEP) + 1) * FIT_STEP)
    b = drawingAt(printScale) ?? b
  }
  // The drawing's middle goes to the middle of the free area, which bands may have moved off the
  // middle of the frame the page's centre is in.
  const ground = (mm: number) => (mm * printScale) / 1000
  const center: Point = [
    ground((b.minX + b.maxX) / 2 - ((area.minX + area.maxX) / 2 - (frame.minX + frame.maxX) / 2)),
    ground((b.minY + b.maxY) / 2 - ((area.minY + area.maxY) / 2 - (frame.minY + frame.maxY) / 2)),
  ]
  return { center, printScale }
}

/**
 * The event with a page centred on what it prints, at a smaller scale if needed (see fitPage). For one
 * course: that course. For all courses: every course that follows the shared page together, fitted on
 * the shared page and size. Paper and orientation stay; description sheets keep their corners.
 */
export function fitCourse(doc: EventDoc, courseId: string, title: string, scope: PrintScope = 'course', fallback?: Point): EventDoc {
  const start = withSharedPrint(doc, fallback)
  const shared = start.print as SharedPrint
  const settings = printSettingsOf(start, courseById(start, courseId), title, fallback)
  const ids = scope === 'course' ? [courseId] : pageIds(start).filter(id => id === courseId || followsPage(start, courseById(start, id)))
  // The all-controls page counts only when the fit is made on it: every control would make every course's page as big.
  const fitted = ids.filter(id => id !== ALL_CONTROLS || id === courseId)
  const from = scope === 'course' ? courseById(start, courseId).printScale : shared.printScale
  const fit = fitPage(start, fitted, title, scope === 'course' ? settings : { ...settings, ...pageOf(shared) }, from)
  if (!fit) return doc
  return changePrint(
    start,
    courseId,
    title,
    { center: fit.center, ...(fit.printScale !== from ? { printScale: fit.printScale } : {}) },
    scope,
    fallback,
  )
}

/**
 * The event with a course printed at another scale or with another description cell size. A course
 * placed by hand keeps its page centre, and its description sheet stays in its corner.
 */
export function changePrintSize(
  doc: EventDoc,
  courseId: string,
  title: string,
  change: Pick<CourseChange, 'printScale' | 'descriptionCellSize'>,
): EventDoc {
  const next = updateCourse(doc, courseId, change)
  const before = courseById(doc, courseId)
  if (!before.print) return next
  const after = courseById(next, courseId)
  const settings = keepSheetPlace(next, title, { course: before, settings: before.print }, { course: after, settings: before.print })
  return setPrintSettings(next, courseId, settings)
}
