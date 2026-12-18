// A course's print layout on its page: the event's shared layout with the course's changes (or the
// course's own layout), fields filled in for the course, each element placed by its anchor and drawn as
// primitives in page mm (y up), and the map area that is left for the map.

import { ALL_CONTROLS, type Course, controlById, courseById, type EventDoc, type Point, type PrintSettings } from '../course/doc.ts'
import { courseLength } from '../course/length.ts'
import type { Bounds, PathCommand, Primitive } from '../render/primitives.ts'
import { layoutText, textPrimitives } from '../text/lines.ts'
import { anchorAxes, type PageElementSpec, type PrintLayout, type WhiteAreaNode } from './elements.ts'
import { northArrowDrawing, qrDrawing, roundedRect, scaleBarDrawing, shapeDrawing } from './marks.ts'

/** What fields need besides the event document: the event, its club and the map (absent values print nothing). */
export type PageContext = {
  /** The event's date, YYYY-MM-DD. */
  eventDate?: string | null
  clubName?: string | null
  /** Who set the courses. */
  setter?: string | null
  map?: { name?: string | null; contour?: number | null; mapper?: string | null; year?: number | null }
}

/** Fields a text element can hold, as {name}. */
export const FIELDS = [
  'event',
  'date',
  'course',
  'length',
  'climb',
  'controls',
  'scale',
  'contour',
  'map',
  'mapper',
  'mapYear',
  'club',
  'setter',
  'note',
] as const
export type Field = (typeof FIELDS)[number]

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

/** "1:10 000" */
export const formatScaleText = (scale: number) => `1:${String(scale).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}`

/** Each field's text on a course's page: the event's name is `title`, as on the description sheet. */
export function fieldValues(doc: EventDoc, course: Course, title: string, context: PageContext = {}): Record<Field, string> {
  const all = course.id === ALL_CONTROLS
  const controls = all
    ? doc.controls.filter(c => c.kind === 'control').length
    : course.controls.filter(id => controlById(doc, id).kind === 'control').length
  const date =
    context.eventDate && /^\d{4}-\d{2}-\d{2}$/.test(context.eventDate) ? dateFormat.format(new Date(`${context.eventDate}T00:00:00Z`)) : ''
  const map = context.map ?? {}
  return {
    event: title,
    date,
    course: course.name,
    length: all ? '' : `${(courseLength(doc, course) / 1000).toFixed(1)} km`,
    climb: course.climb == null ? '' : `${course.climb} m`,
    controls: String(controls),
    scale: formatScaleText(course.printScale),
    contour: map.contour == null ? '' : `${map.contour} m`,
    map: map.name ?? '',
    mapper: map.mapper ?? '',
    mapYear: map.year == null ? '' : String(map.year),
    club: context.clubName ?? '',
    setter: context.setter ?? '',
    note: doc.printNote ?? '',
  }
}

/** Between the parts of a line of fields: "Long · 5.2 km · 120 m". */
const SEPARATOR = ' · '

/**
 * The text with each known {field} replaced; unknown braces stay as they are. A part of a line (between
 * " · ") whose fields are all empty is left out, and so is a line left with nothing: "Contour {contour}"
 * prints nothing for a map without a contour interval, "{course} · {climb}" no dangling dot.
 */
export function fillFields(text: string, values: Record<Field, string>): string {
  const known = (name: string): name is Field => Object.hasOwn(values, name)
  const fill = (part: string) => part.replace(/\{(\w+)\}/g, (whole, name: string) => (known(name) ? values[name] : whole))
  // Only parts with fields can go: the fields in them, all empty.
  const empty = (part: string) => {
    const names = [...part.matchAll(/\{(\w+)\}/g)].map(m => m[1] as string).filter(known)
    return names.length > 0 && names.every(name => values[name].trim() === '')
  }
  return text
    .split('\n')
    .flatMap(line => {
      const parts = line.split(SEPARATOR)
      const kept = parts.filter(part => !empty(part))
      if (kept.length === 0) return []
      return [kept.map(fill).join(SEPARATOR)]
    })
    .join('\n')
}

/**
 * The layout a course prints with: its own, or the event's shared one with the course's changes to single
 * elements (moved, resized, hidden). `settings` are the course's print settings (absent: none of its own).
 */
export function layoutFor(doc: EventDoc, settings: PrintSettings | undefined): PrintLayout {
  if (settings?.ownLayout) return settings.ownLayout
  const shared = doc.printLayout ?? { elements: [] }
  const overrides = settings?.overrides ?? {}
  return {
    ...shared,
    elements: shared.elements.flatMap(e => {
      const o = overrides[e.id]
      if (!o) return [e]
      if (o.hidden) return []
      return [{ ...e, ...(o.offset ? { offset: o.offset } : {}), ...(o.size ? { size: o.size } : {}) }]
    }),
    ...(shared.whiteAreas ? { whiteAreas: shared.whiteAreas.filter(a => !overrides[a.id]?.hidden) } : {}),
  }
}

/**
 * A white area's closed outline with each point mapped by `to` (into page mm): straight between corners,
 * a cubic where a point has a handle on that side.
 */
export function whiteAreaPath(nodes: WhiteAreaNode[], to: (p: Point) => Point): PathCommand[] {
  const first = nodes[0]
  if (!first) return []
  const commands: PathCommand[] = [['M', ...to(first.at)]]
  nodes.forEach((n, i) => {
    const next = nodes[(i + 1) % nodes.length] as WhiteAreaNode
    if (!n.out && !next.in) commands.push(['L', ...to(next.at)])
    else commands.push(['C', ...to(n.out ?? n.at), ...to(next.in ?? next.at), ...to(next.at)])
  })
  commands.push(['Z'])
  return commands
}

/** The images (asset ids) the layouts of these courses show, each once: what an export of them needs. */
export function layoutAssetIds(doc: EventDoc, courseIds: string[]): string[] {
  const ids = new Set<string>()
  for (const id of courseIds) for (const e of layoutFor(doc, courseById(doc, id).print).elements) if (e.kind === 'image') ids.add(e.asset)
  return [...ids]
}

/** An element on the page: its box (page mm, y up) and what it draws, a white backing box first. */
export type PlacedElement = { id: string; kind: PageElementSpec['kind']; box: Bounds; primitives: Primitive[]; locked: boolean }

/** The whole page of `size` as a box (y up): the frame elements are pinned to unless pinned to the map. */
export const pageFrame = (size: Point): Bounds => ({ minX: 0, minY: 0, maxX: size[0], maxY: size[1] })

/** What an element is pinned to on a page: the page itself, or the map area. */
export const frameOf = (spec: Pick<PageElementSpec, 'pinTo'>, page: { size: Point; mapArea: Bounds }): Bounds =>
  spec.pinTo === 'map' ? page.mapArea : pageFrame(page.size)

/**
 * Where an element of this width and height lies in `frame` (the page, or the map area it is pinned to;
 * y up), by its anchor, offset and stretch.
 */
export function elementBox(spec: PageElementSpec, frame: Bounds, width: number, height: number): Bounds {
  const [frameW, frameH] = [frame.maxX - frame.minX, frame.maxY - frame.minY]
  const [dx, dy] = spec.offset
  const { h, v } = anchorAxes(spec.anchor)
  const left = spec.stretch ? spec.stretch[0] : h === 'left' ? dx : h === 'right' ? frameW - dx - width : (frameW - width) / 2 + dx
  // From the top edge, y down; the box is returned y up.
  const top = spec.stretchY ? spec.stretchY[0] : v === 'top' ? dy : v === 'bottom' ? frameH - dy - height : (frameH - height) / 2 + dy
  return { minX: frame.minX + left, maxX: frame.minX + left + width, minY: frame.maxY - top - height, maxY: frame.maxY - top }
}

/** The element's width and height in its frame: between its stretch insets, or its own. */
export function sizeIn(spec: PageElementSpec, frame: Bounds): Point {
  const width = spec.stretch ? Math.max(0.5, frame.maxX - frame.minX - spec.stretch[0] - spec.stretch[1]) : spec.size[0]
  const height = spec.stretchY ? Math.max(0.5, frame.maxY - frame.minY - spec.stretchY[0] - spec.stretchY[1]) : spec.size[1]
  return [width, height]
}

function drawElement(spec: PageElementSpec, box: Bounds, values: Record<Field, string>, printScale: number): Primitive[] {
  const owner = spec.id
  switch (spec.kind) {
    case 'text':
      return textPrimitives(
        {
          text: fillFields(spec.text, values),
          font: spec.font,
          sizePt: spec.sizePt,
          width: box.maxX - box.minX,
          ...(spec.align ? { align: spec.align } : {}),
          ...(spec.lineHeight ? { lineHeight: spec.lineHeight } : {}),
        },
        [box.minX, box.maxY],
        { color: spec.color },
      ).map(p => ({ ...p, owner }))
    case 'image':
      return [{ type: 'image', role: 'layout', owner, box, asset: spec.asset }]
    case 'shape':
      return shapeDrawing(box, spec, owner)
    case 'northArrow':
      return northArrowDrawing(box, spec.style, spec.color, owner)
    case 'scaleBar':
      return scaleBarDrawing(box, printScale, spec.color, owner)
    case 'qr':
      return qrDrawing(box, spec.url, spec.color, owner)
  }
}

export type ComposedLayout = {
  elements: PlacedElement[]
  /**
   * What is left for the map: the area inside the margin, less the elements that keep the map clear and
   * the coloured bands round it.
   */
  mapArea: Bounds
  /** The map area's outline (rounded when the layout says so), to clip the map and the course to. */
  mapClip: PathCommand[]
}

/**
 * The layout on a course's page of `size` mm with a white `margin`: every element placed and drawn, and
 * the map area that is left. Elements that keep the map clear (`pushMap`) end the map area at their edge:
 * a wide one at the bottom of it in the upper half of the page, at its top in the lower half; a tall one
 * at its right side in the left half, at its left side in the right half. Bands and padding round the map
 * come off what is left; then the elements pinned to the map area are placed on it.
 */
export function composeLayout(
  doc: EventDoc,
  course: Course,
  title: string,
  settings: PrintSettings,
  size: Point,
  context: PageContext = {},
): ComposedLayout {
  const layout = layoutFor(doc, settings)
  const values = fieldValues(doc, course, title, context)
  const area: Bounds = { minX: settings.margin, minY: settings.margin, maxX: size[0] - settings.margin, maxY: size[1] - settings.margin }
  const place = (spec: PageElementSpec, frame: Bounds): { placed: PlacedElement; outer: Bounds } => {
    const [width, ownHeight] = sizeIn(spec, frame)
    const text =
      spec.kind === 'text'
        ? layoutText({
            text: fillFields(spec.text, values),
            font: spec.font,
            sizePt: spec.sizePt,
            width,
            ...(spec.align ? { align: spec.align } : {}),
            ...(spec.lineHeight ? { lineHeight: spec.lineHeight } : {}),
          })
        : null
    const height = text ? text.height : ownHeight
    const box = elementBox(spec, frame, width, height)
    const primitives = drawElement(spec, box, values, course.printScale)
    // A text with nothing to print (its fields all empty) has no white box and keeps no map clear.
    const blank = text !== null && !text.lines.some(l => l.text !== '')
    const pad = blank ? undefined : spec.backing?.padding
    // A text's white box hugs its lines (not its whole width), covering no more map than it must.
    const printed = text?.lines.filter(l => l.width > 0) ?? []
    const behind =
      text && printed.length
        ? {
            ...box,
            minX: box.minX + Math.min(...printed.map(l => l.x)),
            maxX: box.minX + Math.max(...printed.map(l => l.x + l.width)),
          }
        : box
    const outer =
      pad === undefined ? box : { minX: behind.minX - pad, minY: behind.minY - pad, maxX: behind.maxX + pad, maxY: behind.maxY + pad }
    if (pad !== undefined)
      primitives.unshift({
        type: 'path',
        role: 'layout',
        owner: spec.id,
        commands: roundedRect(outer),
        lineWidth: 0,
        filled: true,
        color: '#ffffff',
      })
    return { placed: { id: spec.id, kind: spec.kind, box, primitives, locked: spec.locked === true }, outer }
  }
  const shown = layout.elements.filter(spec => !spec.hidden)
  // On the page first: they decide where the map area ends.
  const onPage = new Map<PageElementSpec, PlacedElement>()
  for (const spec of shown) {
    if (spec.pinTo === 'map') continue
    const { placed, outer } = place(spec, pageFrame(size))
    onPage.set(spec, placed)
    if (!spec.pushMap || (spec.kind === 'text' && placed.primitives.length === 0)) continue
    const tall = outer.maxY - outer.minY > outer.maxX - outer.minX
    if (tall && (outer.minX + outer.maxX) / 2 < size[0] / 2) area.minX = Math.max(area.minX, outer.maxX)
    else if (tall) area.maxX = Math.min(area.maxX, outer.minX)
    else if ((outer.minY + outer.maxY) / 2 > size[1] / 2) area.maxY = Math.min(area.maxY, outer.minY)
    else area.minY = Math.max(area.minY, outer.maxY)
  }
  // Bands round the map and the room round them take their width from the map area.
  const bands = (layout.mapArea?.bands ?? []).reduce((sum, band) => sum + band.width, 0) + (layout.mapArea?.padding ?? 0)
  area.minX += bands
  area.maxX -= bands
  area.minY += bands
  area.maxY -= bands
  if (area.maxX < area.minX) area.maxX = area.minX = (area.minX + area.maxX) / 2
  if (area.maxY < area.minY) area.maxY = area.minY
  const elements = shown.map(spec => onPage.get(spec) ?? place(spec, area).placed)
  return { elements, mapArea: area, mapClip: roundedRect(area, layout.mapArea?.radius ?? 0) }
}
