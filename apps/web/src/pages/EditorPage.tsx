import {
  ALL_CONTROLS,
  addCourse,
  addWhiteArea,
  allControlsCourse,
  applyLayout,
  type Branding,
  type Course,
  changePrint,
  courseById,
  DEFAULT_CELL_SIZE,
  defaultPage,
  deleteControl,
  type EventDoc,
  fieldValues,
  fitCourse,
  fitImages,
  followsPage,
  followsSize,
  frameToLonLat,
  layoutFor,
  moveControl,
  moveDocToVersion,
  moveNodes,
  type PageContext,
  type PageElementSpec,
  type Point,
  type PrintChange,
  type PrintLayout,
  type PrintSettings,
  pageFrame,
  pageOf,
  pageSize,
  parseDoc,
  printPage,
  printSettingsOf,
  removeCourseControl,
  removeNode,
  samePage,
  setNumberOutline,
  setNumberPosition,
  setPrintSettings,
  setRoute,
  setSpecialPoints,
  sharedPrintOf,
  showDescriptions,
  specForBox,
  tokenizeLayout,
  transformBetween,
  updateWhiteArea,
  versionPlacement,
} from '@course-setter/core'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { useSession } from '../auth/useSession.ts'
import { LevelSwitch } from '../components/LevelSwitch.tsx'
import { Button, ErrorMessage, Loading } from '../components/ui.tsx'
import { CoursePanel, stopName } from '../editor/CoursePanel.tsx'
import { onMap } from '../editor/courseLayer.ts'
import { AccessDialog, ConflictDialog, MoveDialog } from '../editor/Dialogs.tsx'
import { EditorMap, type Hover } from '../editor/EditorMap.tsx'
import { AdvancedNote, CoursePicker, EditorPanel, type Mode, modeOf } from '../editor/EditorPanel.tsx'
import { LayoutBar, LayoutPanel, type LayoutTab, MAP_LAYER, SimpleLayoutBar, SimpleLayoutPanel } from '../editor/LayoutPanel.tsx'
import { LayoutProperties } from '../editor/LayoutProperties.tsx'
import {
  type AppliesTo,
  areaCoordinates,
  nextSelection,
  nudged,
  type Pen,
  placeElement,
  placeMany,
  removeArea,
  removeMany,
  shownElement,
  whiteAreaOf,
} from '../editor/layout.ts'
import { advancedContent, allowedSelection, bendsLocked, isLocked, toolAllowed } from '../editor/level.ts'
import type { MapView, ViewRequest } from '../editor/mapView.ts'
import { PageTexts } from '../editor/PageTexts.tsx'
import { type LayoutEditing, PrintMap } from '../editor/PrintMap.tsx'
import { PrintBar, PrintPanel } from '../editor/PrintView.tsx'
import { ShortcutsDialog } from '../editor/ShortcutsDialog.tsx'
import { ariaKeysOf, type Command, commandFor, type ViewCommand, withKeys } from '../editor/shortcuts.ts'
import { useSpacePan } from '../editor/spacePan.ts'
import {
  addBend,
  clickAction,
  currentCourse,
  deleteSelection,
  initialState,
  isDrawingTool,
  isSpecialTool,
  moveBend,
  nudgeSelection,
  reducer,
  removeBend,
  shapeOf,
  type Tool,
} from '../editor/state.ts'
import { TemplateGallery } from '../editor/TemplateGallery.tsx'
import { Toolbar, UndoRedo } from '../editor/Toolbar.tsx'
import { type SaveStatus, useAutosave } from '../editor/useAutosave.ts'
import { type Member, useClub, useMembers } from '../lib/api.ts'
import { aspectOf, fetchAssets, useCopyToEvent, useLibrary } from '../lib/assets.ts'
import { type EventDetail, eventKeys, fetchEvent, moveEvent, SaveConflict, saveAsCopy, useEvent } from '../lib/events.ts'
import { formatScale } from '../lib/format.ts'
import { librarySnapshot } from '../lib/library.ts'
import { type MapVersionDetail, useMaps, useMapVersion, useTilesUrl, useVersionLinks } from '../lib/maps.ts'
import { type EditorLevel, useEditorLevel } from '../lib/profile.ts'
import { useDeleteTemplate, useSaveTemplate, useTemplates } from '../lib/templates.ts'

/** /clubs/:clubId/events/:eventId: the course editor (full window, below the app's top bar). */
export function EditorPage() {
  const { t } = useTranslation()
  const { clubId = '', eventId = '' } = useParams()
  const event = useEvent(eventId)
  const version = useMapVersion(event.data?.mapVersionId)
  const tilesUrl = useTilesUrl(version.data?.tilesPath)
  const members = useMembers(clubId)
  const level = useEditorLevel()

  if (event.isError || version.isError || tilesUrl.isError || members.isError) {
    return (
      <main className="mx-auto max-w-[1200px] px-5 py-6">
        <ErrorMessage>{t('common.error')}</ErrorMessage>
      </main>
    )
  }
  if (event.data === null) {
    return (
      <main className="mx-auto flex max-w-[1200px] flex-col items-start gap-2 px-5 py-6">
        <p className="m-0">{t('events.notFound')}</p>
        <Link to={`/clubs/${clubId}/events`}>{t('events.backToEvents')}</Link>
      </main>
    )
  }
  if (!event.data || !version.data?.tiles || !tilesUrl.data || !members.data || !level.ready) return <Loading label={t('common.loading')} />
  // A move to another map version starts the editor afresh on that version.
  return (
    <Editor
      key={`${event.data.id}:${event.data.mapVersionId}`}
      event={event.data}
      version={version.data}
      tilesUrl={tilesUrl.data}
      members={members.data}
      level={level.level}
      onLevel={level.setLevel}
      levelFailed={level.failed}
    />
  )
}

function Editor({
  event,
  version,
  tilesUrl,
  members,
  level,
  onLevel,
  levelFailed,
}: {
  event: EventDetail
  version: MapVersionDetail
  tilesUrl: string
  members: Member[]
  /** Simple or Advanced: Simple hides what it does not offer and locks what was made in Advanced. */
  level: EditorLevel
  onLevel: (level: EditorLevel) => void
  /** The last switch of level could not be stored. */
  levelFailed: boolean
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const mapScale = version.scale ?? 15000
  const initialDoc = useMemo(() => parseDoc(event.doc, mapScale), [event.doc, mapScale])
  const [state, dispatch] = useReducer(reducer, initialDoc, initialState)
  const doc = state.history.present
  const course = currentCourse(state)
  const simple = level === 'simple'
  const lockedId = useCallback((id: string) => isLocked(level, doc, id), [level, doc])
  // In Simple: what was made in Advanced, listed under the picker in every mode.
  const advanced = useMemo(() => (simple ? advancedContent(doc) : []), [simple, doc])
  // In Simple, however the level came to change (the header, the note, or the account page in another
  // tab, read again when this one gets focus): let go of a tool and a selection Simple does not offer.
  const { tool, selected, bend } = state
  useEffect(() => {
    if (level !== 'simple') return
    if (!toolAllowed(level, tool)) dispatch({ type: 'tool', tool: 'select' })
    const kept = allowedSelection(level, doc, { selected, bend })
    if (kept.selected !== selected || kept.bend !== bend) dispatch({ type: 'select', controlId: kept.selected })
  }, [level, doc, tool, selected, bend])
  const note = <AdvancedNote items={advanced} onAdvanced={() => onLevel('advanced')} />
  const autosave = useAutosave(event.id, doc, event.revision)
  const [accessOpen, setAccessOpen] = useState(false)
  const [resolving, setResolving] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [hover, setHover] = useState<Hover | null>(null)
  const maps = useMaps(event.clubId)
  const mapName = maps.data?.find(m => m.id === version.mapId)?.name ?? ''
  const club = useClub(event.clubId)
  // What the print layout's fields need besides the document: the event's date, the club, the setter
  // (whoever created the event) and the map's details.
  const pageContext = useMemo<PageContext>(
    () => ({
      eventDate: event.date,
      clubName: club.data?.name ?? null,
      setter: members.find(m => m.userId === event.createdBy)?.name ?? null,
      map: { name: mapName, contour: version.contourInterval, mapper: version.mapper, year: version.year },
    }),
    [event.date, event.createdBy, club.data?.name, members, mapName, version.contourInterval, version.mapper, version.year],
  )
  const queryClient = useQueryClient()

  // The mode (?mode=print, ?mode=layout; none: Courses). Print shows a course's page on the map and makes
  // PDFs; it shows the course being edited, or all controls, or the first course.
  const [params, setParams] = useSearchParams()
  const mode = modeOf(params)
  // In the all-controls view, the page of every control (for setting them out).
  const allPage = useMemo(() => allControlsCourse(doc), [doc])
  const hasControls = doc.controls.length > 0
  const printCourse = course ?? (hasControls ? allPage : (doc.courses[0] ?? null))
  const printPages = useMemo(() => [...doc.courses, ...(hasControls ? [allPage] : [])], [doc.courses, hasControls, allPage])
  const grid = version.tiles as NonNullable<typeof version.tiles>
  // An empty course's page is centred on the map, as the worker does.
  const settingsOf = useCallback(
    (c: Course, inDoc: EventDoc = doc) => {
      const centre: Point = [(grid.extent.minX + grid.extent.maxX) / 2, (grid.extent.minY + grid.extent.maxY) / 2]
      return printSettingsOf(inDoc, c, event.name, centre)
    },
    [doc, event.name, grid],
  )
  // Worked out once per change: the defaults of a course without its own settings are a new object each time.
  const printSettings = useMemo(() => (printCourse ? settingsOf(printCourse) : null), [printCourse, settingsOf])
  // The IOF XML file: positions in mm on the map, at the map's scale, and on the earth when the map is placed.
  const links = useVersionLinks(version.mapId)
  const placement = useMemo(() => (links.data ? versionPlacement(links.data, version.id) : null), [links.data, version.id])
  const courseData = useMemo(
    () => ({
      eventName: event.name,
      date: event.date,
      mapScale,
      extent: grid.extent,
      toLonLat: placement ? frameToLonLat(placement) : null,
    }),
    [event.name, event.date, mapScale, grid, placement],
  )
  const printing = mode !== 'courses' && printCourse !== null && printSettings !== null
  const setPrint = (c: Course, settings: PrintSettings | null) => edit(setPrintSettings(doc, c.id, settings))
  const mapCentre: Point = [(grid.extent.minX + grid.extent.maxX) / 2, (grid.extent.minY + grid.extent.maxY) / 2]
  // Layout mode: the page's elements, edited on the page.
  const layoutMode = printing && mode === 'layout'
  const shownMode: Mode = printing ? mode : 'courses'
  const [layoutTab, setLayoutTab] = useState<LayoutTab>('layers')
  // Where the map is looked at, kept across modes; and "Whole page" presses in Print and Layout.
  const mapView = useRef<MapView | null>(null)
  // Zoom in, out or to the whole map or page, from keys and buttons.
  const [viewRequest, setViewRequest] = useState<ViewRequest | null>(null)
  const requestView = (view: ViewCommand) => setViewRequest(old => ({ id: (old?.id ?? 0) + 1, view }))
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  // Full screen: only the map and the bar above it, in the browser's full screen where it allows.
  const [fullScreen, setFullScreen] = useState(false)
  useSpacePan()
  // The last tool used to place something, for P (as in OCAD); a control until one is used.
  const lastTool = useRef<Tool>('control')
  useEffect(() => {
    if (state.tool !== 'select') lastTool.current = state.tool
  }, [state.tool])
  const [layoutSelected, setLayoutSelected] = useState<string[]>([])
  // Drawing a white area with the pen, and the selected point of a selected white area.
  const [pen, setPen] = useState<Pen | null>(null)
  // Nothing on the page is selected or drawn in Simple.
  useEffect(() => {
    if (!simple) return
    setLayoutSelected([])
    setPen(null)
  }, [simple])
  const [templatesOpen, setTemplatesOpen] = useState(false)
  // What templates fill in: the club's logo and colours, and its sponsor images in the order they came.
  const clubImages = useLibrary({ scope: 'club', clubId: event.clubId })
  const branding = useMemo<Branding>(
    () => ({
      logo: club.data?.logoAssetId ?? null,
      colour: club.data?.colour ?? null,
      colour2: club.data?.colour2 ?? null,
      colour3: club.data?.colour3 ?? null,
      sponsors: (clubImages.data ?? [])
        .filter(a => a.sponsor && a.status === 'ready')
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map(a => a.id),
    }),
    [club.data, clubImages.data],
  )
  const templateTarget = useCallback(
    (to: 'all' | 'course') =>
      to === 'all' || !printCourse || !printSettings ? ('all' as const) : { courseId: printCourse.id, settings: printSettings },
    [printCourse, printSettings],
  )
  /** The shown course's page with a template's layout applied, for the gallery's previews. */
  const pageWith = useCallback(
    (layout: PrintLayout, to: 'all' | 'course') => {
      const next = applyLayout(doc, layout, templateTarget(to))
      const c = courseById(next, printCourse?.id ?? '')
      return printPage(next, c, event.name, settingsOf(c, next), pageContext)
    },
    [doc, printCourse, event.name, pageContext, templateTarget, settingsOf],
  )
  // Saved templates (the club's and one's own), and who may save club ones.
  const session = useSession()
  const userId = session?.user.id ?? ''
  const isAdmin = members.some(m => m.userId === userId && m.role === 'admin')
  const templates = useTemplates(event.clubId)
  const saveTemplate = useSaveTemplate(event.clubId, userId)
  const deleteTemplate = useDeleteTemplate(event.clubId)
  const copyToEvent = useCopyToEvent(event.id)
  /**
   * The layout's images made usable in this event: the club's library and the event's own stay; others
   * the person may see (theirs, or another club's or event's) are copied into the event; the rest go.
   */
  const usableImages = async (layout: PrintLayout): Promise<{ layout: PrintLayout; dropped: number }> => {
    const ids = [...new Set(layout.elements.flatMap(e => (e.kind === 'image' ? [e.asset] : [])))]
    if (ids.length === 0) return { layout, dropped: 0 }
    const rows = new Map((await fetchAssets(ids)).map(a => [a.id, a]))
    const replaced = new Map<string, string | null>()
    for (const id of ids) {
      const a = rows.get(id)
      const here = a && !a.ownerId && a.clubId === event.clubId && (a.eventId === null || a.eventId === event.id)
      replaced.set(id, here ? id : a ? await copyToEvent.mutateAsync(a).catch(() => null) : null)
    }
    let dropped = 0
    // Each image in its own shape inside the template's box (the gallery fits them too, once it knows them).
    const fitted = fitImages(layout, id => {
      const a = rows.get(id)
      return a ? aspectOf(a) : null
    })
    const elements = fitted.elements.flatMap((e): PageElementSpec[] => {
      if (e.kind !== 'image') return [e]
      const id = replaced.get(e.asset)
      if (!id) dropped++
      return id ? [{ ...e, asset: id }] : []
    })
    return { layout: { ...fitted, elements }, dropped }
  }
  const applyTemplate = async (template: PrintLayout, to: 'all' | 'course', keepSheets: boolean) => {
    if (!printCourse) return
    const { layout, dropped } = await usableImages(template)
    if (dropped > 0) window.alert(t('templates.imagesDropped', { count: dropped }))
    let next = applyLayout(doc, layout, templateTarget(to))
    if (!keepSheets) {
      // Description sheets go to the corner that hides the least, now that the layout has changed.
      const ids = to === 'all' ? [...next.courses.map(c => c.id), ...(next.allControls?.print ? [ALL_CONTROLS] : [])] : [printCourse.id]
      for (const id of ids) {
        const c = courseById(next, id)
        if (!c.print?.layout.some(e => e.kind === 'descriptions')) continue
        const moved = showDescriptions(next, c, event.name, showDescriptions(next, c, event.name, c.print, false), true)
        next = setPrintSettings(next, id, moved)
      }
    }
    edit(next)
    setTemplatesOpen(false)
    setLayoutSelected([])
  }
  const [layoutNode, setLayoutNode] = useState<number | null>(null)
  // After an undo or redo, what is gone from the page is no longer selected.
  useEffect(() => {
    if (!printSettings) return
    const there = (id: string) => id === MAP_LAYER || shownElement(doc, printSettings, id) || whiteAreaOf(doc, printSettings, id)
    setLayoutSelected(old => (old.every(there) ? old : old.filter(there)))
  }, [doc, printSettings])
  // Selecting anything lets go of a white area's selected point.
  const selectLayout = useCallback((id: string | null, additive = false) => {
    setLayoutSelected(old => nextSelection(old, id, additive, MAP_LAYER))
    setLayoutNode(null)
  }, [])
  const [chosenAppliesTo, setAppliesTo] = useState<AppliesTo>('all')
  // Simple has no "Changes apply to": every change goes to all courses.
  const appliesTo: AppliesTo = simple ? 'all' : chosenAppliesTo
  /** A change to the shown course's page or size: for all courses, or this one only, as "Applies to" says. */
  const changeCoursePrint = (change: PrintChange) => {
    if (printCourse) edit(changePrint(doc, printCourse.id, event.name, change, appliesTo, mapCentre))
  }
  useEffect(() => {
    if (!layoutMode) setPen(null)
  }, [layoutMode])
  const finishPen = useCallback(() => {
    if (!pen || pen.nodes.length < 3 || !printCourse || !printSettings) return
    const id = crypto.randomUUID()
    dispatch({ type: 'edit', doc: addWhiteArea(doc, printCourse.id, printSettings, { id, on: pen.on, nodes: pen.nodes }) })
    setPen(null)
    setLayoutSelected([id])
    setLayoutNode(null)
  }, [pen, printCourse, printSettings, doc])
  const shownPage = useMemo(
    () => (printCourse && printSettings ? printPage(doc, printCourse, event.name, printSettings, pageContext) : null),
    [doc, printCourse, printSettings, event.name, pageContext],
  )
  const layoutEditing = useMemo((): LayoutEditing | null => {
    if (!layoutMode || !printCourse || !printSettings) return null
    const size = pageSize(printSettings.paper, printSettings.orientation)
    const frames = { size, mapArea: pageFrame(size) }
    return {
      selected: layoutSelected,
      // A selection on the page shows its properties.
      onSelect: (id, additive) => {
        selectLayout(id, additive)
        if (id) setLayoutTab('properties')
      },
      place: (id, box) => {
        const spec = shownElement(doc, printSettings, id)
        return spec ? placeElement(doc, printCourse, printSettings, appliesTo, specForBox(spec, box, shownPage ?? frames)) : doc
      },
      onEdit: next => dispatch({ type: 'edit', doc: next }),
      pen,
      onPen: setPen,
      onPenDone: finishPen,
      setAreaNodes: (id, nodes) => updateWhiteArea(doc, printCourse.id, printSettings, id, a => ({ ...a, nodes })),
      selectedNode: layoutNode,
      onSelectNode: setLayoutNode,
      locked: simple,
      aspectOf: id => {
        const placed = shownPage?.elements.find(e => e.id === id)
        if (placed?.kind !== 'image') return undefined
        const b = placed.box
        return (b.maxX - b.minX) / (b.maxY - b.minY)
      },
    }
  }, [layoutMode, printCourse, printSettings, layoutSelected, selectLayout, doc, appliesTo, shownPage, pen, finishPen, layoutNode, simple])
  // Switching mode keeps the course, the selection and the map view. Print and Layout stop any tool, and
  // show the first course when there are no controls for an all-controls page.
  const setMode = (next: Mode) => {
    if (next !== 'courses') {
      dispatch({ type: 'tool', tool: 'select' })
      if (!course && printCourse && printCourse.id !== ALL_CONTROLS) dispatch({ type: 'course', courseId: printCourse.id })
    }
    setParams(next === 'courses' ? {} : { mode: next })
  }
  /** Runs a shortcut's command. */
  const runCommand = useRef<(command: Command) => void>(() => {})
  runCommand.current = command => {
    if (command.kind === 'tool') dispatch({ type: 'tool', tool: command.tool })
    else if (command.kind === 'lastTool')
      dispatch({ type: 'tool', tool: toolAllowed(level, lastTool.current) ? lastTool.current : 'control' })
    else if (command.kind === 'mode') {
      // Print and Layout need a page, as the mode switch does.
      if (command.mode !== shownMode && (command.mode === 'courses' || printCourse)) setMode(command.mode)
    } else if (command.kind === 'view') requestView(command.view)
    else if (command.kind === 'fullScreen') toggleFullScreen()
    else setShortcutsOpen(true)
  }
  const toggleFullScreen = () => {
    setFullScreen(!fullScreen)
    if (fullScreen) {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    } else document.documentElement.requestFullscreen?.().catch(() => {})
  }
  // Leaving the browser's full screen (Esc) leaves the editor's too.
  useEffect(() => {
    if (!fullScreen) return
    const onChange = () => !document.fullscreenElement && setFullScreen(false)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [fullScreen])
  // And leaving the editor leaves the browser's full screen.
  useEffect(
    () => () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    },
    [],
  )
  /** Ctrl+click on a control: out of the shown course (if it is in it). */
  const removeFromCourse = (controlId: string) => {
    if (!course || lockedId(controlId)) return
    const index = course.controls.lastIndexOf(controlId)
    if (index >= 0) edit(removeCourseControl(doc, course.id, index))
  }

  // A newer ready version of the map, and whether the courses can be moved to it.
  const newer = (links.data ?? []).filter(v => v.status === 'ready' && v.version > version.version).sort((a, b) => b.version - a.version)[0]
  const toNewer = newer && links.data ? transformBetween(links.data, version.id, newer.id) : null
  const [moveOpen, setMoveOpen] = useState(false)
  const [moving, setMoving] = useState(false)
  const [moveError, setMoveError] = useState<string | null>(null)
  const moved = useMemo(() => (toNewer && newer?.tiles ? moveDocToVersion(doc, toNewer, newer.tiles.extent) : null), [doc, toNewer, newer])

  const moveToNewer = async () => {
    if (!moved || !newer) return
    setMoving(true)
    setMoveError(null)
    try {
      await moveEvent(event.id, newer.id, moved.doc, autosave.revision())
      // The editor reopens on the new version (its key includes the map version).
      await queryClient.invalidateQueries({ queryKey: eventKeys.detail(event.id) })
    } catch (err) {
      setMoveError(err instanceof SaveConflict ? t('editor.newVersion.conflict') : t('common.error'))
      setMoving(false)
    }
  }

  const edit = useCallback((next: EventDoc, select?: string | null) => dispatch({ type: 'edit', doc: next, select }), [])

  const onClick = (point: Point, hit: string | null, leg: { leg: number; segment: number } | null, tolerance: number) => {
    setNotice(null)
    if (state.tool === 'bend') {
      if (course && leg) edit(addBend(doc, course, leg.leg, leg.segment, point))
      return
    }
    if (state.tool !== 'select' && !hit && !onMap(version.tiles as NonNullable<typeof version.tiles>, point)) {
      setNotice(t('editor.outsideMap'))
      return
    }
    const action = clickAction(state, point, hit, () => crypto.randomUUID(), tolerance)
    if (action) dispatch(action)
  }

  // Keyboard: undo/redo, delete the selection, Escape back to selecting.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Leave keys alone only while typing (a text field) or in a dialog; a focused button, drop-down or
      // the map still gets the shortcuts.
      const target = e.target as HTMLElement
      const typing =
        target.closest('textarea, [contenteditable="true"]') ||
        (target instanceof HTMLInputElement && !['checkbox', 'radio', 'button', 'submit'].includes(target.type))
      if (typing || target.closest('[role="dialog"]')) return
      // The shortcuts' commands (tools, modes, zoom, the list); a drop-down keeps its letters for choosing.
      const command = target instanceof HTMLSelectElement ? null : commandFor(e, shownMode, level)
      if (command) {
        e.preventDefault()
        runCommand.current(command)
        return
      }
      const mod = e.ctrlKey || e.metaKey
      // Layout mode: arrow keys move the selected elements (Shift: 5 mm), Delete removes them (only this
      // course: hides them there), Escape lets go of them.
      // Drawing a white area: Enter closes it, Backspace takes back the last point, Escape stops.
      if (layoutMode && pen && !mod) {
        if (e.key === 'Enter') {
          e.preventDefault()
          finishPen()
          return
        }
        if (e.key === 'Backspace') {
          e.preventDefault()
          setPen({ ...pen, nodes: pen.nodes.slice(0, -1) })
          return
        }
        if (e.key === 'Escape') {
          setPen(null)
          return
        }
      }
      const chosen = layoutSelected.filter(id => id !== MAP_LAYER)
      // A selected white area: arrow keys move it, Delete removes its selected point (or the area), Escape lets go.
      const area =
        layoutMode && printCourse && printSettings && chosen.length === 1 ? whiteAreaOf(doc, printSettings, chosen[0] ?? '') : undefined
      if (area && printCourse && printSettings && !mod) {
        const step = e.shiftKey ? 5 : 1
        const arrows: Record<string, [number, number]> = {
          ArrowLeft: [-step, 0],
          ArrowRight: [step, 0],
          ArrowUp: [0, step],
          ArrowDown: [0, -step],
        }
        const delta = arrows[e.key]
        if (delta && !area.locked) {
          e.preventDefault()
          const d = areaCoordinates(printCourse, printSettings).delta(area.on, delta)
          edit(updateWhiteArea(doc, printCourse.id, printSettings, area.id, a => ({ ...a, nodes: moveNodes(a.nodes, d) })))
          return
        }
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault()
          if (layoutNode !== null && area.nodes.length > 3 && !area.locked) {
            edit(updateWhiteArea(doc, printCourse.id, printSettings, area.id, a => ({ ...a, nodes: removeNode(a.nodes, layoutNode) })))
            setLayoutNode(null)
          } else if (layoutNode === null) {
            edit(removeArea(doc, printCourse, printSettings, appliesTo, area.id))
            if (printSettings.ownLayout || appliesTo === 'all') setLayoutSelected([])
          }
          return
        }
        if (e.key === 'Escape') {
          if (layoutNode !== null) setLayoutNode(null)
          else setLayoutSelected([])
          return
        }
      }
      if (layoutMode && !mod && printCourse && printSettings && chosen.length > 0) {
        const specs = chosen.flatMap(id => shownElement(doc, printSettings, id) ?? [])
        const step = e.shiftKey ? 5 : 1
        const arrows: Record<string, [number, number]> = {
          ArrowLeft: [-step, 0],
          ArrowRight: [step, 0],
          ArrowUp: [0, step],
          ArrowDown: [0, -step],
        }
        const delta = arrows[e.key]
        const movable = specs.filter(spec => !spec.locked)
        if (delta && movable.length > 0) {
          e.preventDefault()
          edit(
            placeMany(
              doc,
              printCourse,
              printSettings,
              appliesTo,
              movable.map(spec => nudged(spec, delta)),
            ),
          )
          return
        }
        if (specs.length > 0 && (e.key === 'Delete' || e.key === 'Backspace')) {
          e.preventDefault()
          edit(
            removeMany(
              doc,
              printCourse,
              printSettings,
              appliesTo,
              specs.map(spec => spec.id),
            ),
          )
          if (printSettings.ownLayout || appliesTo === 'all') setLayoutSelected([])
          return
        }
        if (e.key === 'Escape') {
          setLayoutSelected([])
          return
        }
      }
      // The print view has nothing else to delete or draw: only undo and redo.
      if (printing && !mod) return
      // Drawing a line or area: Enter finishes it, Backspace takes back the last point, Escape drops it.
      if (state.draft.length > 0) {
        if (e.key === 'Enter') {
          e.preventDefault()
          dispatch({ type: 'finishDraft', id: crypto.randomUUID() })
          return
        }
        if (e.key === 'Backspace') {
          e.preventDefault()
          dispatch({ type: 'draft', points: state.draft.slice(0, -1) })
          return
        }
        if (e.key === 'Escape') {
          dispatch({ type: 'draft', points: [] })
          return
        }
      }
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        dispatch({ type: e.shiftKey ? 'redo' : 'undo' })
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        dispatch({ type: 'redo' })
      } else if (e.key === 'Escape') {
        dispatch({ type: 'tool', tool: 'select' })
        dispatch({ type: 'select', controlId: null })
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        // A special symbol or bend point is deleted; a control leaves the course (with all controls shown,
        // it is deleted once the setter agrees).
        const result = deleteSelection(state)
        if (!result) return
        e.preventDefault()
        if (result.kind === 'edit') edit(result.doc, result.select)
        else {
          const control = doc.controls.find(c => c.id === result.controlId)
          if (control && window.confirm(t('editor.deleteControlConfirm', { name: stopName(control, t) })))
            edit(deleteControl(doc, control.id), null)
        }
      } else if (e.key in ARROWS && !mod) {
        // Arrow keys move the selection one screen pixel (Shift: ten), whatever the zoom.
        const [dx, dy] = ARROWS[e.key] as [number, number]
        const step = (mapView.current?.resolution ?? 1) * (e.shiftKey ? 10 : 1)
        const next = nudgeSelection(state, [dx * step, dy * step])
        if (!next) return
        e.preventDefault()
        edit(next)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [
    state,
    doc,
    edit,
    t,
    printing,
    layoutMode,
    shownMode,
    printCourse,
    printSettings,
    layoutSelected,
    appliesTo,
    pen,
    finishPen,
    layoutNode,
    level,
  ])

  const takeTheirs = async () => {
    setResolving(true)
    try {
      await saveAsCopy(event, t('editor.conflict.copyName', { name: event.name }), doc)
      const theirs = await fetchEvent(event.id)
      if (!theirs) return navigate(`/clubs/${event.clubId}/events`)
      if (theirs.mapVersionId !== event.mapVersionId) {
        // They moved the event to another map version: reopen the editor there.
        queryClient.setQueryData(eventKeys.detail(event.id), theirs)
        return
      }
      const theirDoc = parseDoc(theirs.doc, mapScale)
      dispatch({ type: 'load', doc: theirDoc })
      autosave.reset(theirDoc, theirs.revision)
    } finally {
      setResolving(false)
    }
  }

  const inCourse = course ? t('editor.hint.inCourse', { course: course.name }) : ''
  const snapped = hover?.snapTo ? doc.controls.find(c => c.id === hover.snapTo) : undefined
  // A selected special symbol or marked route: moved and reshaped by its points.
  const selectedShape = shapeOf(doc, state.selected)
  const toolHint = (tool: Tool): string => {
    if (tool === 'select') {
      if (state.bend) return t('editor.hint.selectBend')
      if (selectedShape && selectedShape.geometry !== 'point') return t('editor.hint.selectSpecial')
      // Simple: symbols and bends are not moved there.
      if (simple) return course ? t('level.hint.select', { course: course.name }) : t('level.hint.selectAll')
      return course ? t('editor.hint.select', { course: course.name }) : t('editor.hint.selectAll')
    }
    if (tool === 'optionalCrossing') return t('editor.hint.optionalCrossing')
    if (isSpecialTool(tool)) {
      const name = t(`editor.tools.${tool}`).toLowerCase()
      return isDrawingTool(tool) ? t('editor.hint.drawSpecial', { name }) : t('editor.hint.placeSpecial', { name })
    }
    return t(`editor.hint.${tool}`, { inCourse })
  }
  const hint =
    notice ?? (snapped && course ? t('editor.hint.reuse', { name: stopName(snapped, t), course: course.name }) : toolHint(state.tool))

  const undo = (
    <UndoRedo
      canUndo={state.history.past.length > 0}
      canRedo={state.history.future.length > 0}
      onUndo={() => dispatch({ type: 'undo' })}
      onRedo={() => dispatch({ type: 'redo' })}
    />
  )
  // The course picker, the same in every mode; Print and Layout offer all controls only when there are some.
  const picker = (
    <CoursePicker
      doc={doc}
      value={printing ? printCourse.id : state.courseId}
      allControls={!printing || hasControls}
      onCourse={courseId => dispatch({ type: 'course', courseId })}
      onNewCourse={name => {
        const id = crypto.randomUUID()
        edit(addCourse(doc, { id, name, printScale: mapScale }))
        dispatch({ type: 'course', courseId: id })
      }}
    />
  )
  const own = printCourse ? { page: !followsPage(doc, printCourse), size: !followsSize(doc, printCourse) } : { page: false, size: false }
  /**
   * The description sheet on or off: on the shown page, or (Simple, where every change goes to all
   * courses) on every page; a sheet that is already as asked stays where it is.
   */
  // Simple applies a template to every course, but leaves a course's own layout (made in Advanced) alone.
  const keepsOwn = simple && printCourse && printSettings?.ownLayout ? printCourse.name : null
  const printDescriptions = (show: boolean) => {
    if (!printCourse || !printSettings) return
    if (!simple) return setPrint(printCourse, showDescriptions(doc, printCourse, event.name, printSettings, show))
    let next = doc
    for (const id of printPages.map(c => c.id)) {
      const c = courseById(next, id)
      const settings = settingsOf(c, next)
      if (settings.layout.some(e => e.kind === 'descriptions') === show) continue
      next = setPrintSettings(next, id, showDescriptions(next, c, event.name, settings, show))
    }
    edit(next)
  }

  return (
    // The whole window below the top bar (AppShell: 54 px and its border), so the map ends at the bottom of the screen.
    <div className={`flex flex-col ${fullScreen ? 'fixed inset-0 z-40 bg-surface' : 'h-[calc(100dvh-55px)]'}`}>
      <header className="flex flex-col bg-surface">
        <div hidden={fullScreen} className="flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 border-b border-line-soft px-4 py-1.5">
          <Link to={`/clubs/${event.clubId}/events`} className="text-[13px]">
            {t('events.heading')}
          </Link>
          <h1 className="m-0 text-base font-semibold">{event.name}</h1>
          <span className="text-[13px] text-muted">
            {mapName} · {t('maps.version', { number: version.version })} · {formatScale(mapScale)}
          </span>
          {newer &&
            (toNewer ? (
              <span className="flex items-center gap-2 rounded bg-brand-50 px-2 py-1 text-[13px]">
                {t('editor.newVersion.available', { number: newer.version })}
                <Button size="sm" variant="primary" onClick={() => setMoveOpen(true)}>
                  {t('editor.newVersion.move', { number: newer.version })}
                </Button>
              </span>
            ) : (
              <span className="text-[13px] text-muted">{t('editor.newVersion.notLinedUp', { number: newer.version })}</span>
            ))}
          <span className="grow" />
          <SaveState status={autosave.status} savedAt={autosave.savedAt} />
          <LevelSwitch level={level} onLevel={onLevel} failed={levelFailed} />
          <Button
            aria-label={t('editor.fullScreen.enter')}
            title={withKeys(t('editor.fullScreen.enter'), 'fullScreen')}
            aria-keyshortcuts={ariaKeysOf('fullScreen')}
            onClick={toggleFullScreen}
          >
            <FullScreenIcon exit={false} />
          </Button>
          <Button
            aria-label={t('shortcuts.open')}
            title={withKeys(t('shortcuts.open'), 'help')}
            aria-keyshortcuts="?"
            onClick={() => setShortcutsOpen(true)}
          >
            ?
          </Button>
          <Button onClick={() => setAccessOpen(true)}>{t('editor.invite')}</Button>
        </div>
        <div className="flex">
          <div className="min-w-0 grow">
            {layoutMode && simple ? (
              <SimpleLayoutBar undo={undo} />
            ) : layoutMode ? (
              <LayoutBar
                doc={doc}
                course={printCourse}
                settings={printSettings}
                clubId={event.clubId}
                eventId={event.id}
                onEdit={next => edit(next)}
                onAdded={id => {
                  selectLayout(id)
                  setLayoutTab('properties')
                }}
                penActive={pen !== null}
                onStartPen={() => {
                  setPen({ on: 'map', nodes: [] })
                  setLayoutSelected([])
                  setLayoutTab('properties')
                }}
                undo={undo}
              />
            ) : printing ? (
              <PrintBar
                onFit={() => edit(fitCourse(doc, printCourse.id, event.name, appliesTo, mapCentre))}
                onReset={() => changeCoursePrint(defaultPage(doc, mapCentre))}
                canReset={doc.print !== undefined}
                appliesTo={appliesTo}
                own={own}
                onUseShared={() => {
                  const { paper, orientation, center, margin, printScale, descriptionCellSize } = sharedPrintOf(doc, mapCentre)
                  const cells = { descriptionCellSize: descriptionCellSize ?? DEFAULT_CELL_SIZE }
                  edit(
                    changePrint(
                      doc,
                      printCourse.id,
                      event.name,
                      { paper, orientation, center, margin, printScale, ...cells },
                      'course',
                      mapCentre,
                    ),
                  )
                }}
                onWholePage={() => requestView('fit')}
                undo={undo}
              />
            ) : (
              <Toolbar
                standard={doc.standard}
                simple={simple}
                tool={state.tool}
                onTool={tool => dispatch({ type: 'tool', tool })}
                canUndo={state.history.past.length > 0}
                canRedo={state.history.future.length > 0}
                onUndo={() => dispatch({ type: 'undo' })}
                onRedo={() => dispatch({ type: 'redo' })}
                hint={hint}
              />
            )}
          </div>
          {fullScreen && (
            <div className="flex items-center border-t border-line-soft bg-surface pr-3">
              <Button size="sm" title={withKeys(t('editor.fullScreen.exit'), 'fullScreen')} onClick={toggleFullScreen}>
                <FullScreenIcon exit />
                {t('editor.fullScreen.exit')}
              </Button>
            </div>
          )}
        </div>
      </header>
      {/* One row from tablet width up: wrapping would let a long panel make the row, and the map, taller than the
          window; this way the panel scrolls inside. Narrower, the panel goes below the map. */}
      <div className="flex min-h-0 grow flex-wrap border-t border-line md:flex-nowrap">
        <main className="relative min-h-[360px] min-w-0 flex-[999_1_560px]">
          {printing ? (
            <PrintMap
              versionId={version.id}
              grid={grid}
              tilesUrl={tilesUrl}
              doc={doc}
              course={printCourse}
              title={event.name}
              context={pageContext}
              settings={printSettings}
              onChange={settings =>
                // Moving the description sheet is the course's own; moving the page goes where "Applies to" says.
                samePage(settings, printSettings) ? setPrint(printCourse, settings) : changeCoursePrint(pageOf(settings))
              }
              layout={layoutEditing}
              view={mapView}
              viewRequest={viewRequest}
            />
          ) : (
            <EditorMap
              versionId={version.id}
              grid={version.tiles as NonNullable<typeof version.tiles>}
              tilesUrl={tilesUrl}
              mapScale={mapScale}
              doc={doc}
              course={course}
              selected={state.selected}
              bend={state.bend}
              tool={state.tool}
              draft={state.draft}
              onClick={onClick}
              onMoveShape={(id, points) =>
                edit(doc.specials.some(s => s.id === id) ? setSpecialPoints(doc, id, points) : setRoute(doc, id, points))
              }
              onMoveControl={(id, point) => edit(moveControl(doc, id, point))}
              onMoveBend={(key, index, point) => course && edit(moveBend(doc, course, key, index, point))}
              onRemoveBend={(key, index) => course && edit(removeBend(doc, course, key, index))}
              onMoveNumber={(id, offset) => course && edit(setNumberPosition(doc, course.id, id, offset))}
              onHover={setHover}
              onSelect={controlId => dispatch({ type: 'select', controlId })}
              onSelectBend={bend => dispatch({ type: 'selectBend', bend })}
              view={mapView}
              viewRequest={viewRequest}
              onRemoveFromCourse={removeFromCourse}
              isLocked={lockedId}
              bendsLocked={bendsLocked(level)}
            />
          )}
        </main>
        <EditorPanel mode={shownMode} onMode={setMode} canPrint={printCourse !== null} hidden={fullScreen}>
          {layoutMode && shownPage && simple ? (
            <SimpleLayoutPanel
              picker={picker}
              note={note}
              keepsOwn={keepsOwn}
              texts={<PageTexts doc={doc} event={event} onEdit={next => edit(next)} />}
              onOpenTemplates={() => setTemplatesOpen(true)}
            />
          ) : layoutMode && shownPage ? (
            <LayoutPanel
              doc={doc}
              course={printCourse}
              settings={printSettings}
              appliesTo={appliesTo}
              onAppliesTo={setAppliesTo}
              selected={layoutSelected}
              onSelect={selectLayout}
              onEdit={next => edit(next)}
              descriptionsShown={printSettings.layout.some(e => e.kind === 'descriptions')}
              values={fieldValues(doc, printCourse, event.name, pageContext)}
              onDescriptions={show => setPrint(printCourse, showDescriptions(doc, printCourse, event.name, printSettings, show))}
              picker={picker}
              tab={layoutTab}
              onTab={setLayoutTab}
              onOpenTemplates={() => setTemplatesOpen(true)}
              texts={<PageTexts doc={doc} event={event} onEdit={next => edit(next)} />}
              properties={
                <LayoutProperties
                  doc={doc}
                  course={printCourse}
                  settings={printSettings}
                  size={shownPage.size}
                  mapArea={shownPage.mapArea}
                  placed={shownPage.elements}
                  appliesTo={appliesTo}
                  pen={pen}
                  onPen={setPen}
                  onPenDone={finishPen}
                  selected={layoutSelected}
                  onSelect={selectLayout}
                  clubId={event.clubId}
                  eventId={event.id}
                  onEdit={next => edit(next)}
                />
              }
            />
          ) : printing ? (
            <PrintPanel
              eventId={event.id}
              doc={doc}
              pages={printPages}
              shown={printCourse}
              settings={printSettings}
              picker={picker}
              appliesTo={appliesTo}
              onAppliesTo={setAppliesTo}
              own={own}
              saveStatus={autosave.status}
              settingsOf={settingsOf}
              courseData={courseData}
              onShow={courseId => dispatch({ type: 'course', courseId })}
              onPaper={(paper, orientation) => changeCoursePrint({ paper, orientation })}
              onScale={printScale => changeCoursePrint({ printScale })}
              onCellSize={descriptionCellSize => changeCoursePrint({ descriptionCellSize })}
              onDescriptions={printDescriptions}
              numberOutline={doc.numberOutline === true}
              onNumberOutline={on => edit(setNumberOutline(doc, on))}
              simple={simple}
              note={note}
              library={{
                clubId: event.clubId,
                clubName: club.data?.name ?? '',
                members,
                userId,
                // Sprint maps are drawn at 1:4000 or 1:5000.
                area: mapScale <= 5000 ? 'sprint' : 'forest',
                snapshotOf: courseId => librarySnapshot(doc, courseId, event.name, mapCentre),
              }}
            />
          ) : (
            <CoursePanel
              state={state}
              eventName={event.name}
              picker={picker}
              onCourse={courseId => dispatch({ type: 'course', courseId })}
              onSelect={controlId => (controlId === null || !lockedId(controlId)) && dispatch({ type: 'select', controlId })}
              onEdit={edit}
              isLocked={lockedId}
              note={note}
              printName={printCourse ? (printCourse.id === ALL_CONTROLS ? t('editor.allControlsPage') : printCourse.name) : null}
              onPrint={() => setMode('print')}
            />
          )}
        </EditorPanel>
      </div>
      {autosave.conflict && (
        <ConflictDialog
          conflict={autosave.conflict}
          canKeepMine={!autosave.conflict.mapVersionId || autosave.conflict.mapVersionId === event.mapVersionId}
          eventName={event.name}
          busy={resolving}
          onKeepMine={autosave.keepMine}
          onUseTheirs={() => void takeTheirs()}
        />
      )}
      {moveOpen && newer && moved && (
        <MoveDialog
          number={newer.version}
          outside={moved.outside.map(id => {
            const control = doc.controls.find(c => c.id === id)
            return control ? stopName(control, t) : id
          })}
          waitingForSave={autosave.status !== 'saved'}
          busy={moving}
          error={moveError}
          onMove={() => void moveToNewer()}
          onCancel={() => setMoveOpen(false)}
        />
      )}
      {templatesOpen && layoutMode && printCourse && (
        <TemplateGallery
          branding={branding}
          courseName={printCourse.name}
          clubName={club.data?.name ?? ''}
          saved={templates.data ?? []}
          isAdmin={isAdmin}
          pageWith={pageWith}
          onApply={(layout, to, keep) => void applyTemplate(layout, to, keep)}
          onSave={(name, scope) =>
            saveTemplate.mutateAsync({
              name,
              scope,
              layout: tokenizeLayout(layoutFor(doc, printSettings ?? undefined), branding),
              existing: templates.data ?? [],
            })
          }
          saving={saveTemplate.isPending}
          saveFailed={saveTemplate.isError}
          onDelete={tpl => deleteTemplate.mutate(tpl.id)}
          onClose={() => setTemplatesOpen(false)}
          simple={simple}
          keepsOwn={keepsOwn}
        />
      )}
      {shortcutsOpen && <ShortcutsDialog level={level} onClose={() => setShortcutsOpen(false)} />}
      {accessOpen && <AccessDialog event={event} clubMembers={members} onClose={() => setAccessOpen(false)} />}
    </div>
  )
}

/** Arrow keys as a direction on the map (north up). */
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }

const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })

function SaveState({ status, savedAt }: { status: SaveStatus; savedAt: Date | null }) {
  const { t } = useTranslation()
  const text =
    status === 'saved' && savedAt ? t('editor.status.savedAt', { time: timeFormat.format(savedAt) }) : t(`editor.status.${status}`)
  return (
    <span
      role="status"
      data-testid="save-status"
      className={`text-[13px] ${status === 'failed' || status === 'conflict' ? 'text-danger' : 'text-muted'}`}
    >
      {text}
    </span>
  )
}

/** Corners pointing out (full screen) or in (back). */
function FullScreenIcon({ exit }: { exit: boolean }) {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      {exit ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
    </svg>
  )
}
