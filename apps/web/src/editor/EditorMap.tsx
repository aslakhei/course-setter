// The editor's map: the map version's tiles, the course being edited (or all controls), the rest of
// the control pool faintly (to reuse), the selection, a preview of what a click will place, and pointer
// handling for the tools.
import 'ol/ol.css'
import {
  allControlsDrawing,
  type ControlKind,
  type Course,
  courseDrawing,
  type EventDoc,
  legKey,
  MIN_POINTS,
  moveControl,
  nextFreeCode,
  numberOutlines,
  type Point,
  type Primitive,
  type SpecialKind,
  setNumberPosition,
  specialDrawing,
  specialShownOn,
  specialsDrawing,
  symbolSizes,
  type TileGrid,
  toPaperMm,
} from '@course-setter/core'
import { defaults as defaultControls, ScaleLine } from 'ol/control.js'
import Feature from 'ol/Feature.js'
import { Point as OlPoint } from 'ol/geom.js'
import { defaults as defaultInteractions } from 'ol/interaction/defaults.js'
import PointerInteraction from 'ol/interaction/Pointer.js'
import TileLayer from 'ol/layer/Tile.js'
import VectorLayer from 'ol/layer/Vector.js'
import OlMap from 'ol/Map.js'
import type MapBrowserEvent from 'ol/MapBrowserEvent.js'
import VectorSource from 'ol/source/Vector.js'
import { Fill, RegularShape, Stroke, Style } from 'ol/style.js'
import View from 'ol/View.js'
import { type RefObject, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { extentOf, projectionFor, tileSource } from '../components/MapViewer.tsx'
import { COURSE_PURPLE, MAP_BLUE, WHITE } from '../lib/printColours.ts'
import { type Drawing, primitiveLayer } from './courseLayer.ts'
import { followView, type MapView, type ViewRequest, zoomStep } from './mapView.ts'
import { spaceHeld } from './spacePan.ts'
import {
  type BendRef,
  drawingGeometry,
  editPoints,
  isControlTool,
  isDrawingTool,
  isSpecialTool,
  legAt,
  movedPoints,
  numberAt,
  routeAt,
  shapeOf,
  specialAt,
  type Tool,
  vertexAt,
} from './state.ts'

/** The selected control (and a control a click would reuse) is drawn in this colour instead of purple. */
export const HIGHLIGHT = MAP_BLUE
/** Extra pick radius around a symbol, in screen pixels. */
const PICK_PX = 6

/** Tools that place or draw something where the pointer is (a preview follows the pointer). */
const placing = (tool: Tool) => isControlTool(tool) || isSpecialTool(tool) || isDrawingTool(tool)

type Drag =
  | { kind: 'control'; id: string; point: Point; from: Point }
  | { kind: 'bend'; key: string; index: number; point: Point; from: Point }
  /** `startMm`: where the number was, in paper mm, when the drag began. */
  | { kind: 'number'; id: string; point: Point; from: Point; startMm: Point }
  /** A whole special symbol or marked route, or (`index`) one of its points. */
  | { kind: 'shape'; id: string; index: number | null; point: Point; from: Point }

/** The document with a shape's points replaced (a special symbol's or a marked route's). */
function withShapePoints(doc: EventDoc, id: string, points: Point[]): EventDoc {
  if (doc.specials.some(s => s.id === id)) return { ...doc, specials: doc.specials.map(s => (s.id === id ? { ...s, points } : s)) }
  return { ...doc, controls: doc.controls.map(c => (c.id === id && c.route ? { ...c, position: points[0] as Point, route: points } : c)) }
}

/** What a press with the Select tool takes hold of. */
type Grab = { kind: 'control' | 'shape'; id: string } | { kind: 'number'; id: string; atMm: Point } | { kind: 'bend'; bend: BendRef }

/** Where the pointer is while placing: `snapTo` is an existing control the click would reuse. */
export type Hover = { point: Point; snapTo: string | null }

type Props = {
  versionId: string
  grid: TileGrid
  tilesUrl: string
  mapScale: number
  doc: EventDoc
  course: Course | null
  selected: string | null
  /** A selected bend point of the course. */
  bend: BendRef | null
  tool: Tool
  /** Points of a line or area being drawn. */
  draft: Point[]
  /** `tolerance`: a few screen pixels, in metres. */
  onClick: (point: Point, hit: string | null, leg: { leg: number; segment: number } | null, tolerance: number) => void
  /** New points for a special symbol or a marked route (dragged, or a point added or removed). */
  onMoveShape: (id: string, points: Point[]) => void
  onMoveControl: (id: string, point: Point) => void
  onMoveNumber: (id: string, offsetMm: Point) => void
  onMoveBend: (key: string, index: number, point: Point) => void
  /** A bend point clicked (not dragged) with the bend tool. */
  onRemoveBend: (key: string, index: number) => void
  onHover: (hover: Hover | null) => void
  /** A press on a control, its number, a special symbol or a marked route with the Select tool; null: on nothing. */
  onSelect: (id: string | null) => void
  /** A press on a bend point with the Select tool. */
  onSelectBend: (bend: BendRef) => void
  /** The view kept across modes. */
  view: RefObject<MapView | null>
  /** Zoom in or out, or show the whole map. */
  viewRequest: ViewRequest | null
  /** Ctrl+click on a control: take it out of the shown course. */
  onRemoveFromCourse: (controlId: string) => void
  /**
   * Controls and special symbols that are drawn but cannot be taken hold of (the Simple editor's
   * Advanced content): a press on one pans, as on empty map.
   */
  isLocked: (id: string) => boolean
  /** Bend points are drawn but cannot be selected, moved or removed. */
  bendsLocked: boolean
}

const crosshairStyles = [
  new Style({ image: new RegularShape({ points: 4, radius: 9, radius2: 0, angle: 0, stroke: new Stroke({ color: WHITE, width: 4 }) }) }),
  new Style({
    image: new RegularShape({ points: 4, radius: 8, radius2: 0, angle: 0, stroke: new Stroke({ color: HIGHLIGHT, width: 2 }) }),
  }),
]

export function EditorMap(props: Props) {
  const { versionId, grid, tilesUrl, mapScale, doc, course, selected, bend, tool, draft } = props
  const { t } = useTranslation()
  const target = useRef<HTMLDivElement>(null)
  // Course symbols are drawn by primitive layers (white outlines round the numbers, the faint pool, the
  // course, the highlighted control and the preview); the crosshair and bend handles are ordinary
  // OpenLayers features on top.
  const [layers] = useState(() => ({
    outlines: primitiveLayer(),
    pool: primitiveLayer('course-layer', 0.4),
    course: primitiveLayer('course-layer'),
    marks: primitiveLayer(),
    overlay: new VectorSource(),
  }))
  const [drag, setDrag] = useState<Drag | null>(null)
  const [hover, setHover] = useState<Hover | null>(null)
  const latest = useRef(props)
  latest.current = props
  const olMap = useRef<OlMap | null>(null)
  // Zoom keys and "whole map": each request once, none left over from before the map opened.
  const seenRequest = useRef(props.viewRequest?.id)
  const requestId = props.viewRequest?.id
  // biome-ignore lint/correctness/useExhaustiveDependencies: once per request
  useEffect(() => {
    const request = latest.current.viewRequest
    const map = olMap.current
    if (!request || !map || request.id === seenRequest.current) return
    seenRequest.current = request.id
    if (request.view === 'fit') map.getView().fit(extentOf(latest.current.grid), { padding: [24, 24, 24, 24], duration: 150 })
    else zoomStep(map, request.view === 'in' ? 1 : -1)
  }, [requestId])

  const printScale = course?.printScale ?? mapScale
  const sizes = symbolSizes(doc.standard, printScale)
  /** Pick radius of a control symbol in metres (outer finish radius at the print scale). */
  const symbolRadius = (sizes.finishOuter / 2) * (printScale / 1000)
  const latestRadius = useRef(symbolRadius)
  latestRadius.current = symbolRadius

  // While dragging, draw the moved state without recording it.
  const shown = useMemo(() => {
    if (!drag) return doc
    const delta: Point = [drag.point[0] - drag.from[0], drag.point[1] - drag.from[1]]
    if (drag.kind === 'shape') {
      const shape = shapeOf(doc, drag.id)
      return shape ? withShapePoints(doc, drag.id, movedPoints(shape, delta, drag.index)) : doc
    }
    if (drag.kind === 'control') {
      const original = doc.controls.find(c => c.id === drag.id)?.position
      return original ? moveControl(doc, drag.id, [original[0] + delta[0], original[1] + delta[1]]) : doc
    }
    if (!course) return doc
    if (drag.kind === 'number') return setNumberPosition(doc, course.id, drag.id, numberOffset(doc, course, drag))
    const bends = (course.bends[drag.key] ?? []).map((p, i) => (i === drag.index ? drag.point : p))
    return { ...doc, courses: doc.courses.map(c => (c.id === course.id ? { ...c, bends: { ...c.bends, [drag.key]: bends } } : c)) }
  }, [doc, drag, course])
  const shownCourse = course ? (shown.courses.find(c => c.id === course.id) ?? null) : null

  // The map itself, once per version.
  useEffect(() => {
    if (!target.current) return
    const extent = extentOf(grid)
    const projection = projectionFor(versionId, grid)
    const finest = grid.levels.at(-1)?.resolution ?? 1
    const map = new OlMap({
      target: target.current,
      layers: [
        new TileLayer({ source: tileSource(grid, tilesUrl, projection) }),
        layers.outlines.layer,
        layers.pool.layer,
        layers.course.layer,
        layers.marks.layer,
        new VectorLayer({ source: layers.overlay, updateWhileInteracting: true }),
      ],
      view: new View({
        projection,
        resolutions: [...grid.levels.map(l => l.resolution), finest / 2, finest / 4],
        extent,
        constrainOnlyCenter: true,
      }),
      controls: defaultControls({ rotate: false, attribution: false }).extend([
        new ScaleLine({ units: 'metric', bar: true, text: false, minWidth: 120 }),
      ]),
      interactions: defaultInteractions({ doubleClickZoom: false }),
    })
    olMap.current = map
    // The view the other modes left, or the whole map.
    if (!followView(map, latest.current.view, target.current)) map.getView().fit(extent, { padding: [24, 24, 24, 24] })
    const resolution = () => map.getView().getResolution() ?? 1

    /** The control under the pointer; while placing, only controls of the kind being placed count. */
    const hitControl = (coordinate: Point, kind?: ControlKind): string | null => {
      const { doc: d, course: c } = latest.current
      const r = latestRadius.current + PICK_PX * resolution()
      // A marked route is hit along its line, more narrowly than a symbol.
      const lineReach = PICK_PX * resolution()
      const near = d.controls
        .filter(control => (!kind || control.kind === kind) && !latest.current.isLocked(control.id))
        .map(control => ({
          id: control.id,
          distance: control.route
            ? routeAt(d, [control.id], coordinate, lineReach) === control.id
              ? 0
              : Number.POSITIVE_INFINITY
            : Math.hypot(control.position[0] - coordinate[0], control.position[1] - coordinate[1]),
        }))
        .filter(x => x.distance <= r)
        .sort((a, b) => a.distance - b.distance)
      // In a course, its own stops win over pool controls at the same place.
      return (c && near.find(x => c.controls.includes(x.id))?.id) || near[0]?.id || null
    }
    /** A control number (in the all-controls view: a code) under the pointer. */
    const hitNumber = (coordinate: Point): { id: string; atMm: Point } | null => {
      const { doc: d, course: c, mapScale: m } = latest.current
      const scale = c?.printScale ?? m
      const slack = (PICK_PX * resolution() * 1000) / scale
      const number = numberAt(c ? courseDrawing(d, c) : allControlsDrawing(d, m), toPaperMm(coordinate, scale), slack)
      return number && !latest.current.isLocked(number.id) ? number : null
    }
    /** A special symbol shown on the course (or any, in the all-controls view) under the pointer. */
    const hitSpecial = (coordinate: Point): string | null => {
      const { doc: d, course: c, mapScale: m } = latest.current
      const metresPerMm = (c?.printScale ?? m) / 1000
      const shownHere = d.specials.filter(s => specialShownOn(s, c?.id ?? null) && !latest.current.isLocked(s.id))
      return specialAt(shownHere, coordinate, PICK_PX * resolution() + 0.5 * metresPerMm, 2.5 * metresPerMm + PICK_PX * resolution())
    }
    /** A bend point on one of the course's legs under the pointer. */
    const hitBend = (coordinate: Point): BendRef | null => {
      const c = latest.current.course
      if (!c || latest.current.bendsLocked) return null
      for (const [key, points] of Object.entries(c.bends)) {
        if (!c.controls.some((id, i) => legKey(id, c.controls[i + 1] ?? '') === key)) continue
        const index = points.findIndex(p => Math.hypot(p[0] - coordinate[0], p[1] - coordinate[1]) <= PICK_PX * 1.5 * resolution())
        if (index >= 0) return { key, index }
      }
      return null
    }

    /**
     * What a press with the Select tool takes hold of: the selected object if it is under the pointer, else
     * a control (or marked route), a bend point, a number (in the all-controls view, a code: its control),
     * or a special symbol.
     */
    const grabAt = (coordinate: Point): Grab | null => {
      const { doc: d, course: c, selected: sel } = latest.current
      const control = hitControl(coordinate)
      const number = hitNumber(coordinate)
      const special = hitSpecial(coordinate)
      const whole = (id: string): Grab => (shapeOf(d, id) ? { kind: 'shape', id } : { kind: 'control', id })
      if (sel && number?.id === sel && c) return { kind: 'number', id: sel, atMm: number.atMm }
      if (sel && (control === sel || special === sel)) return whole(sel)
      if (control) return whole(control)
      const bendHit = hitBend(coordinate)
      if (bendHit) return { kind: 'bend', bend: bendHit }
      if (number) return c ? { kind: 'number', id: number.id, atMm: number.atMm } : whole(number.id)
      return special ? whole(special) : null
    }

    let dragging: Drag | null = null
    // A press this interaction handled also ends in a map click; that click must not act again (a bend
    // removed by clicking it would otherwise be added back by the same click).
    let handledUpAt = 0
    const pointer = new PointerInteraction({
      handleDownEvent: (e: MapBrowserEvent) => {
        const coordinate = e.coordinate as Point
        const { tool: t } = latest.current
        // Shift+click edits points and Ctrl+click takes a control out of the course (see the click
        // handler), and Space pans: no dragging.
        const press = e.originalEvent as PointerEvent
        if (press.shiftKey || press.ctrlKey || press.metaKey || spaceHeld()) return false
        if (t === 'select') {
          // A press on anything selects it and a drag moves it, as in Layout mode; a press on nothing pans.
          const { doc: d, selected: sel } = latest.current
          // The selected line, area or route: by one of its points first.
          const shape = shapeOf(d, sel)
          const index = shape ? vertexAt(shape, coordinate, PICK_PX * 1.5 * resolution()) : null
          if (shape && index !== null) {
            dragging = { kind: 'shape', id: shape.id, index, point: coordinate, from: coordinate }
            return true
          }
          const grab = grabAt(coordinate)
          if (!grab) {
            // On nothing: let go of the selection, and the map pans.
            latest.current.onSelect(null)
            return false
          }
          const at = { point: coordinate, from: coordinate }
          if (grab.kind === 'bend') {
            latest.current.onSelectBend(grab.bend)
            dragging = { kind: 'bend', ...grab.bend, ...at }
            return true
          }
          latest.current.onSelect(grab.id)
          dragging =
            grab.kind === 'number'
              ? { kind: 'number', id: grab.id, startMm: grab.atMm, ...at }
              : grab.kind === 'shape'
                ? { kind: 'shape', id: grab.id, index: null, ...at }
                : { kind: 'control', id: grab.id, ...at }
          return true
        }
        if (t === 'bend') {
          const bend = hitBend(coordinate)
          if (!bend) return false
          dragging = { kind: 'bend', ...bend, point: coordinate, from: coordinate }
          return true
        }
        return false
      },
      handleDragEvent: (e: MapBrowserEvent) => {
        if (!dragging) return
        dragging = { ...dragging, point: e.coordinate as Point }
        setDrag(dragging)
      },
      handleUpEvent: () => {
        const done = dragging
        dragging = null
        setDrag(null)
        if (!done) return false
        handledUpAt = Date.now()
        const moved = done.point[0] !== done.from[0] || done.point[1] !== done.from[1]
        const { doc: d, course: c } = latest.current
        if (done.kind === 'shape') {
          const shape = shapeOf(d, done.id)
          if (shape && moved) {
            latest.current.onMoveShape(
              done.id,
              movedPoints(shape, [done.point[0] - done.from[0], done.point[1] - done.from[1]], done.index),
            )
          }
        } else if (done.kind === 'control') {
          // A drag moves the control by how far the pointer moved (it need not have grabbed the centre).
          const original = d.controls.find(x => x.id === done.id)?.position
          if (original && moved)
            latest.current.onMoveControl(done.id, [original[0] + done.point[0] - done.from[0], original[1] + done.point[1] - done.from[1]])
        } else if (done.kind === 'number') {
          if (moved && c) latest.current.onMoveNumber(done.id, numberOffset(d, c, done))
        } else if (moved) {
          latest.current.onMoveBend(done.key, done.index, done.point)
        } else if (latest.current.tool === 'bend') {
          // With the Bend leg tool, a click on a bend point removes it (with Select, the press selected it).
          latest.current.onRemoveBend(done.key, done.index)
        }
        return false
      },
    })
    map.addInteraction(pointer)

    // Every click counts at once: setters place controls in quick succession, so no waiting to rule out
    // a double click (and no double-click zoom in the editor).
    map.on('click', e => {
      if (Date.now() - handledUpAt < 300 || spaceHeld()) return
      const coordinate = e.coordinate as Point
      // Ctrl+click (Cmd on a Mac) on a control, as in OCAD: out of the course, whatever the tool.
      const press = e.originalEvent as PointerEvent
      if (press.ctrlKey || press.metaKey) {
        const control = hitControl(coordinate)
        if (control) latest.current.onRemoveFromCourse(control)
        return
      }
      const { doc: d, course: c, tool: t, selected: s } = latest.current
      // Shift+click on the selected line, area or marked route: removes the point clicked, or adds one
      // on an edge.
      const shape = shapeOf(d, s)
      if ((e.originalEvent as PointerEvent).shiftKey && t === 'select' && shape) {
        const points = editPoints(shape, coordinate, PICK_PX * 1.5 * resolution())
        if (points) latest.current.onMoveShape(shape.id, points)
        return
      }
      const leg = t === 'bend' && c ? legAt(d, c, coordinate, PICK_PX * resolution()) : null
      // Selecting: a control or its number, else a special symbol. Placing a control: one of that kind
      // to reuse; starting a marked route on one in the pool: that one, for this course too. Special
      // symbols are always new.
      const hit =
        t === 'select'
          ? (hitControl(coordinate) ?? hitNumber(coordinate)?.id ?? hitSpecial(coordinate))
          : isControlTool(t)
            ? hitControl(coordinate, t)
            : t === 'markedRoute'
              ? hitControl(coordinate, 'markedRoute')
              : isSpecialTool(t)
                ? null
                : hitControl(coordinate)
      // While drawing a line or area, a click this close to the last point (a double-click) finishes it.
      latest.current.onClick(coordinate, hit, leg, PICK_PX * resolution())
    })

    // While placing: preview the symbol at the pointer, or snapped onto a control the click would reuse.
    map.on('pointermove', e => {
      const t = latest.current.tool
      // With Select, a move cursor over what a press would take hold of (none while Space pans).
      if (t === 'select' && !e.dragging) {
        const style = (map.getTargetElement() as HTMLElement).style
        style.cursor = !spaceHeld() && grabAt(e.coordinate as Point) ? 'move' : ''
      }
      if (!placing(t) || e.dragging) return
      const point = e.coordinate as Point
      const next = { point, snapTo: isControlTool(t) ? hitControl(point, t) : null }
      setHover(next)
      latest.current.onHover(next)
    })
    const leave = () => {
      setHover(null)
      latest.current.onHover(null)
    }
    const element = target.current
    element.addEventListener('pointerleave', leave)
    return () => {
      element.removeEventListener('pointerleave', leave)
      map.setTarget(undefined)
    }
  }, [layers, versionId, grid, tilesUrl])

  // No preview once the tool is not placing anything.
  useEffect(() => {
    if (!placing(tool)) setHover(null)
  }, [tool])

  // Course symbols, the faint pool, the highlighted control, the preview and bend handles.
  useEffect(() => {
    const highlighted = new Set([selected, hover?.snapTo].filter((id): id is string => Boolean(id)))
    const isHighlighted = (p: Primitive) => p.owner !== undefined && highlighted.has(p.owner)
    const scale = shownCourse?.printScale ?? mapScale
    const drawing = [
      ...specialsDrawing(shown, shownCourse?.id ?? null, scale),
      ...(shownCourse ? courseDrawing(shown, shownCourse) : allControlsDrawing(shown, mapScale)),
    ]
    const poolDrawing = shownCourse
      ? allControlsDrawing({ ...shown, controls: shown.controls.filter(c => !shownCourse.controls.includes(c.id)) }, scale)
      : []
    const purple = { color: COURSE_PURPLE }
    layers.course.setDrawings([{ primitives: drawing.filter(p => !isHighlighted(p)), printScale: scale, paint: purple }])
    layers.pool.setDrawings([{ primitives: poolDrawing.filter(p => !isHighlighted(p)), printScale: scale, paint: purple }])
    // Under the course (white would vanish with Multiply), as printed.
    layers.outlines.setDrawings(
      shown.numberOutline ? [{ primitives: numberOutlines(drawing), printScale: scale, paint: { color: WHITE } }] : [],
    )

    // The selected control and its number (and a control a click would reuse) in the highlight colour,
    // with a crosshair on the exact centre.
    const marks: Drawing[] = [
      { primitives: [...drawing, ...poolDrawing].filter(isHighlighted), printScale: scale, paint: { color: HIGHLIGHT } },
    ]
    const handles: Feature[] = []
    for (const id of highlighted) {
      // A point symbol gets a crosshair on its centre; a line, area or route a handle on each point; a
      // voluntary crossing point a crosshair and a handle on its direction.
      const shape = shapeOf(shown, id)
      const control = shown.controls.find(c => c.id === id)
      const centres = shape
        ? shape.geometry === 'line' || shape.geometry === 'area'
          ? []
          : shape.points.slice(0, 1)
        : control
          ? [control.position]
          : []
      for (const p of centres) {
        const centre = new Feature(new OlPoint(p))
        centre.setStyle(crosshairStyles)
        handles.push(centre)
      }
      if (shape && shape.geometry !== 'point')
        handles.push(...shape.points.slice(shape.geometry === 'direction' ? 1 : 0).map(p => vertexHandle(p)))
    }

    if (isDrawingTool(tool) || isSpecialTool(tool)) {
      // What is being placed or drawn, with the pointer as its next point. Until a line or area has
      // enough points to be drawn, a dashed guide shows its outline.
      const points = [...draft, ...(hover && !hover.snapTo ? [hover.point] : [])]
      const geometry = drawingGeometry(tool)
      const needed = MIN_POINTS[geometry]
      if (points.length >= needed) {
        const ghostPoints = needed === 1 ? points.slice(-1) : geometry === 'direction' ? points.slice(0, 2) : points
        const primitives =
          tool === 'markedRoute'
            ? allControlsDrawing(
                {
                  ...shown,
                  controls: [{ id: 'preview', kind: 'markedRoute', code: null, position: ghostPoints[0] as Point, route: ghostPoints }],
                },
                scale,
              )
            : specialDrawing(shown, { id: 'preview', kind: tool as SpecialKind, points: ghostPoints }, scale)
        marks.push({ primitives, printScale: scale, paint: { color: COURSE_PURPLE } })
      } else if (points.length > 1) {
        const guide = points.map(p => toPaperMm(p, scale))
        marks.push({
          primitives: [{ type: 'polyline', points: guide, lineWidth: 0.2, closed: false, role: 'special' }],
          printScale: scale,
          paint: { color: COURSE_PURPLE, lineDash: [4, 3] },
        })
      }
      handles.push(...draft.map(p => vertexHandle(p)))
    } else if (hover && !hover.snapTo && isControlTool(tool)) {
      // A preview of the new symbol at the pointer, when the click would not reuse a control.
      const ghost = { id: 'preview', kind: tool, code: tool === 'control' ? nextFreeCode(shown) : null, position: hover.point }
      const preview = allControlsDrawing({ ...shown, controls: [ghost] }, scale)
      marks.push({ primitives: preview, printScale: scale, paint: { color: COURSE_PURPLE, lineDash: [4, 3] } })
    }

    // The selected bend point, filled.
    const bendPoint = bend && tool === 'select' ? shownCourse?.bends[bend.key]?.[bend.index] : undefined
    if (bendPoint) handles.push(vertexHandle(bendPoint, true))

    if (tool === 'bend' && shownCourse) {
      for (const [key, points] of Object.entries(shownCourse.bends)) {
        if (!shownCourse.controls.some((id, i) => legKey(id, shownCourse.controls[i + 1] ?? '') === key)) continue
        handles.push(...points.map(p => vertexHandle(p)))
      }
    }
    layers.marks.setDrawings(marks)
    layers.overlay.clear(true)
    layers.overlay.addFeatures(handles)
  }, [layers, shown, shownCourse, selected, bend, hover, tool, draft, mapScale])

  return (
    <div
      ref={target}
      data-testid="editor-map"
      // A press on the map takes keyboard focus away from any form field, so shortcuts (Delete,
      // Ctrl+Z) reach the editor instead of a drop-down or input that still had focus.
      role="application"
      aria-label={t('editor.mapLabel')}
      onPointerDown={() => (document.activeElement as HTMLElement | null)?.blur()}
      className={`paper absolute inset-0 focus:outline-none ${placing(tool) || tool === 'bend' ? 'cursor-crosshair' : ''}`}
    />
  )
}

const vertexStyle = new Style({
  image: new RegularShape({
    points: 4,
    radius: 6,
    angle: Math.PI / 4,
    fill: new Fill({ color: WHITE }),
    stroke: new Stroke({ color: HIGHLIGHT, width: 2 }),
  }),
})

const vertexSelectedStyle = new Style({
  image: new RegularShape({
    points: 4,
    radius: 7,
    angle: Math.PI / 4,
    fill: new Fill({ color: HIGHLIGHT }),
    stroke: new Stroke({ color: WHITE, width: 2 }),
  }),
})

/** A square handle on a point that can be dragged (a bend, a point of a line or area); filled when selected. */
function vertexHandle(p: Point, selected = false): Feature {
  const handle = new Feature(new OlPoint(p))
  handle.setStyle(selected ? vertexSelectedStyle : vertexStyle)
  return handle
}

/** A dragged number's new offset from its control, in paper mm at the course's print scale. */
function numberOffset(doc: EventDoc, course: Course, drag: { id: string; point: Point; from: Point; startMm: Point }): Point {
  const control = doc.controls.find(c => c.id === drag.id)
  const centre = toPaperMm(control?.position ?? [0, 0], course.printScale)
  const dx = ((drag.point[0] - drag.from[0]) * 1000) / course.printScale
  const dy = ((drag.point[1] - drag.from[1]) * 1000) / course.printScale
  return [drag.startMm[0] + dx - centre[0], drag.startMm[1] + dy - centre[1]]
}
