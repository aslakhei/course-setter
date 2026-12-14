import {
  addCourse,
  allControlsDrawing,
  courseById,
  courseDrawing,
  courseLength,
  type EventDoc,
  emptyDoc,
  moveControl,
} from '@course-setter/core'
import { describe, expect, it } from 'vitest'
import {
  type Action,
  ALL_CONTROLS,
  addBend,
  clickAction,
  deleteSelection,
  type EditorState,
  editPoints,
  initialState,
  legAt,
  movedPoints,
  nudgeSelection,
  numberAt,
  reducer,
  routeAt,
  type Shape,
  shapeOf,
  specialAt,
  type Tool,
  vertexAt,
} from './state.ts'

let counter = 0
const newId = () => `n${++counter}`

/** Click with `tool` at `point` (on control `hit`, if given) and apply the result. */
function click(state: EditorState, tool: Tool, point: [number, number], hit: string | null = null): EditorState {
  const withTool = reducer(state, { type: 'tool', tool })
  const action = clickAction(withTool, point, hit, newId)
  return action ? reducer(withTool, action) : withTool
}

const present = (s: EditorState) => s.history.present
const stops = (s: EditorState, courseId = s.courseId) =>
  courseById(present(s), courseId).controls.map(id => present(s).controls.find(c => c.id === id)?.kind)

function withCourse(): EditorState {
  counter = 0
  const doc = addCourse(emptyDoc(15000), { id: 'A', name: 'A', printScale: 15000 })
  return initialState(doc)
}

describe('setting a course by clicking on the map', () => {
  it('builds start, controls and finish in running order, a control placed before the finish', () => {
    let s = withCourse()
    s = click(s, 'start', [0, 0])
    s = click(s, 'control', [100, 0])
    s = click(s, 'finish', [300, 0])
    s = click(s, 'control', [200, 0]) // after the selected (the finish just placed?) -> before the finish
    expect(stops(s)).toEqual(['start', 'control', 'control', 'finish'])
    expect(
      present(s)
        .controls.filter(c => c.kind === 'control')
        .map(c => c.code),
    ).toEqual([31, 32])
    expect(courseLength(present(s), courseById(present(s), 'A'))).toBe(300)
  })

  it('puts a new control after the selected one', () => {
    let s = withCourse()
    s = click(s, 'start', [0, 0])
    s = click(s, 'control', [100, 0]) // n2
    s = click(s, 'control', [300, 0]) // n3
    s = reducer(s, { type: 'select', controlId: 'n2' })
    s = click(s, 'control', [200, 0]) // n4 between n2 and n3
    expect(courseById(present(s), 'A').controls).toEqual(['n1', 'n2', 'n4', 'n3'])
    expect(s.selected).toBe('n4')
  })

  it('has one start and one finish per course: a new one replaces the old', () => {
    let s = withCourse()
    s = click(s, 'start', [0, 0])
    s = click(s, 'finish', [500, 0])
    s = click(s, 'start', [10, 10])
    s = click(s, 'finish', [510, 10])
    expect(courseById(present(s), 'A').controls).toEqual(['n3', 'n4'])
    // The old start and finish stay in the pool for other courses.
    expect(present(s).controls).toHaveLength(4)
  })

  it('reuses an existing control when it is clicked, so courses can share it', () => {
    let s = withCourse()
    s = click(s, 'start', [0, 0])
    s = click(s, 'control', [100, 0]) // n2
    s = click(s, 'finish', [300, 0])
    s = reducer(s, { type: 'edit', doc: addCourse(present(s), { id: 'B', name: 'B', printScale: 10000 }) })
    s = reducer(s, { type: 'course', courseId: 'B' })
    s = click(s, 'start', [0, 0], 'n1')
    s = click(s, 'control', [100, 0], 'n2')
    expect(courseById(present(s), 'B').controls).toEqual(['n1', 'n2'])
    expect(present(s).controls).toHaveLength(3)
    // Moving the shared control moves it in both courses.
    s = reducer(s, { type: 'edit', doc: moveControl(present(s), 'n2', [100, 100]) })
    expect(courseLength(present(s), courseById(present(s), 'A'))).toBeCloseTo(Math.hypot(100, 100) + Math.hypot(200, 100), 9)
    expect(courseLength(present(s), courseById(present(s), 'B'))).toBeCloseTo(Math.hypot(100, 100), 9)
  })

  it('only selects when the clicked control is of another kind than the tool', () => {
    let s = withCourse()
    s = click(s, 'start', [0, 0])
    s = click(s, 'control', [0, 0], 'n1')
    expect(courseById(present(s), 'A').controls).toEqual(['n1'])
    expect(s.selected).toBe('n1')
  })

  it('adds controls to the pool only, in the all-controls view', () => {
    let s = reducer(withCourse(), { type: 'course', courseId: ALL_CONTROLS })
    s = click(s, 'control', [50, 50])
    expect(present(s).controls).toHaveLength(1)
    expect(courseById(present(s), 'A').controls).toEqual([])
  })

  it('selects with the select tool and deselects on empty map', () => {
    let s = withCourse()
    s = click(s, 'control', [50, 50])
    s = click(s, 'select', [0, 0], 'n1')
    expect(s.selected).toBe('n1')
    s = click(s, 'select', [900, 900])
    expect(s.selected).toBeNull()
  })
})

describe('undo and redo', () => {
  it('walk back and forth through edits and keep the selection valid', () => {
    let s = withCourse()
    s = click(s, 'control', [10, 10])
    s = click(s, 'control', [20, 20])
    expect(s.selected).toBe('n2')
    s = reducer(s, { type: 'undo' })
    expect(present(s).controls).toHaveLength(1)
    expect(s.selected).toBeNull()
    s = reducer(s, { type: 'redo' })
    expect(present(s).controls).toHaveLength(2)
  })

  it('falls back to another course when the edited one is undone away', () => {
    let s = initialState(emptyDoc(15000))
    expect(s.courseId).toBe(ALL_CONTROLS)
    s = reducer(s, { type: 'edit', doc: addCourse(present(s), { id: 'X', name: 'X', printScale: 15000 }) })
    s = reducer(s, { type: 'course', courseId: 'X' })
    s = reducer(s, { type: 'undo' })
    expect(s.courseId).toBe(ALL_CONTROLS)
  })

  it('starts a fresh history when a document is loaded', () => {
    let s = withCourse()
    s = click(s, 'control', [10, 10])
    const loaded: EventDoc = emptyDoc(15000)
    s = reducer(s, { type: 'load', doc: loaded } satisfies Action)
    expect(s.history.past).toEqual([])
    expect(present(s)).toBe(loaded)
  })
})

describe('bends', () => {
  it('finds the leg under the pointer and bends it there', () => {
    let s = withCourse()
    s = click(s, 'start', [0, 0])
    s = click(s, 'finish', [1000, 0])
    const course = courseById(present(s), 'A')
    expect(legAt(present(s), course, [500, 30], 50)).toEqual({ leg: 0, segment: 0 })
    expect(legAt(present(s), course, [500, 300], 50)).toBeNull()
    const bent = addBend(present(s), course, 0, 0, [500, 300])
    expect(courseLength(bent, courseById(bent, 'A'))).toBeCloseTo(2 * Math.hypot(500, 300), 9)
  })
})

describe('special symbols', () => {
  /** Several clicks with one tool (choosing the tool again would drop an unfinished drawing). */
  function clicks(state: EditorState, tool: Tool, points: [number, number][]): EditorState {
    let s = reducer(state, { type: 'tool', tool })
    for (const p of points) {
      const action = clickAction(s, p, null, newId)
      if (action) s = reducer(s, action)
    }
    return s
  }

  it('places a point symbol with one click and selects it', () => {
    const s = clicks(withCourse(), 'firstAid', [[50, 50]])
    expect(present(s).specials).toEqual([{ id: 'n1', kind: 'firstAid', points: [[50, 50]] }])
    expect(s.selected).toBe('n1')
  })

  it('draws a line point by point; clicking the last point again (a double-click) finishes it', () => {
    const s = clicks(withCourse(), 'oobBoundary', [
      [0, 0],
      [100, 0],
      [100, 50],
    ])
    expect(present(s).specials).toEqual([])
    expect(s.draft).toEqual([
      [0, 0],
      [100, 0],
      [100, 50],
    ])
  })

  it('finishes a line on the repeated point or with Enter, and adds it selected', () => {
    let s = reducer(withCourse(), { type: 'tool', tool: 'oobBoundary' })
    for (const point of [
      [0, 0],
      [100, 0],
      [100, 50],
      [100, 52], // within the 5 m tolerance of the last point
    ] as [number, number][]) {
      s = reducer(s, clickAction(s, point, null, newId, 5) as Action)
    }
    expect(s.draft).toEqual([])
    expect(present(s).specials[0]).toMatchObject({
      kind: 'oobBoundary',
      points: [
        [0, 0],
        [100, 0],
        [100, 50],
      ],
    })
    expect(s.selected).toBe(present(s).specials[0]?.id)
    // Two quick clicks at different places do not finish it; Enter does.
    s = reducer(s, { type: 'tool', tool: 'oobRoute' })
    s = reducer(s, clickAction(s, [0, 0], null, newId, 5) as Action)
    s = reducer(s, clickAction(s, [50, 0], null, newId, 5) as Action)
    expect(s.draft).toHaveLength(2)
    s = reducer(s, { type: 'finishDraft', id: newId() })
    expect(present(s).specials.map(x => x.kind)).toEqual(['oobBoundary', 'oobRoute'])
  })

  it('drops an area with too few points, and a drawing when the tool changes', () => {
    let s = clicks(withCourse(), 'oobArea', [
      [0, 0],
      [100, 0],
    ])
    s = reducer(s, { type: 'finishDraft', id: newId() })
    expect(present(s).specials).toEqual([])
    expect(s.draft).toEqual([])
    s = clicks(s, 'oobArea', [[0, 0]])
    s = reducer(s, { type: 'tool', tool: 'select' })
    expect(s.draft).toEqual([])
  })

  it('finds a special under the pointer: a point near it, a line near it, an area inside or near its edge', () => {
    let s = clicks(withCourse(), 'refreshment', [[0, 0]])
    s = clicks(s, 'oobBoundary', [
      [100, 0],
      [200, 0],
    ])
    s = reducer(s, { type: 'finishDraft', id: newId() })
    s = clicks(s, 'oobArea', [
      [300, 0],
      [400, 0],
      [400, 100],
      [300, 100],
    ])
    s = reducer(s, { type: 'finishDraft', id: newId() })
    const [cup, line, area] = present(s).specials.map(x => x.id)
    const at = (p: [number, number]) => specialAt(present(s).specials, p, 5, 20)
    expect(at([10, 10])).toBe(cup)
    expect(at([150, 4])).toBe(line)
    expect(at([150, 10])).toBeNull()
    expect(at([350, 50])).toBe(area)
    expect(at([403, 50])).toBe(area)
    expect(at([450, 50])).toBeNull()
    const area0 = shapeOf(present(s), area ?? null) as Shape
    expect(vertexAt(area0, [401, 99], 5)).toBe(2)
    expect(movedPoints(area0, [10, 0], 2)[2]).toEqual([410, 100])
    expect(movedPoints(area0, [10, 0], null)[0]).toEqual([310, 0])
  })

  it('keeps a selected special across edits, and drops the selection when it is deleted by undo', () => {
    let s = clicks(withCourse(), 'firstAid', [[0, 0]])
    s = reducer(s, { type: 'edit', doc: addCourse(present(s), { id: 'B', name: 'B', printScale: 15000 }) })
    expect(s.selected).toBe('n1')
    s = reducer(s, { type: 'undo' })
    s = reducer(s, { type: 'undo' })
    expect(present(s).specials).toEqual([])
    expect(s.selected).toBeNull()
  })
})

describe('editing the points of a line or area (Shift+click)', () => {
  const area = {
    id: 'a',
    geometry: 'area' as const,
    points: [
      [0, 0],
      [100, 0],
      [100, 100],
      [0, 100],
    ] as [number, number][],
  }
  const line = {
    id: 'l',
    geometry: 'line' as const,
    points: [
      [0, 0],
      [100, 0],
    ] as [number, number][],
  }

  it('adds a point on the nearest edge, also on the edge closing an area', () => {
    expect(editPoints(area, [50, 2], 5)).toEqual([
      [0, 0],
      [50, 2],
      [100, 0],
      [100, 100],
      [0, 100],
    ])
    expect(editPoints(area, [1, 50], 5)).toEqual([
      [0, 0],
      [100, 0],
      [100, 100],
      [0, 100],
      [1, 50],
    ])
    expect(editPoints(line, [50, -3], 5)).toEqual([
      [0, 0],
      [50, -3],
      [100, 0],
    ])
    expect(editPoints(area, [50, 50], 5)).toBeNull() // inside, on no edge
  })

  it('removes the point clicked, keeping at least what the shape needs', () => {
    expect(editPoints(area, [99, 99], 5)).toEqual([
      [0, 0],
      [100, 0],
      [0, 100],
    ])
    const triangle = { ...area, points: area.points.slice(0, 3) }
    expect(editPoints(triangle, [100, 100], 5)).toBeNull()
    expect(editPoints(line, [0, 1], 5)).toBeNull()
    expect(editPoints({ id: 'p', geometry: 'point', points: [[0, 0]] }, [0, 0], 5)).toBeNull()
  })
})

describe('clicking a control number', () => {
  it('finds the control whose number is under the pointer, in a course and in the all-controls view', () => {
    let s = withCourse()
    s = click(s, 'start', [0, 0])
    s = click(s, 'control', [300, 0])
    const doc = present(s)
    const drawing = courseDrawing(doc, courseById(doc, 'A'))
    const number = drawing.find(p => p.type === 'text')
    if (number?.type !== 'text') throw new Error('no number')
    const control = doc.controls.find(c => c.kind === 'control')?.id
    expect(numberAt(drawing, number.at, 0)?.id).toBe(control)
    expect(numberAt(drawing, [number.at[0], number.at[1] + 3], 0)).toBeNull() // above the digits
    expect(numberAt(drawing, [number.at[0], number.at[1] + 3], 1.5)?.id).toBe(control) // with leeway
    const codes = allControlsDrawing(doc, 15000)
    const code = codes.find(p => p.type === 'text')
    if (code?.type !== 'text') throw new Error('no code')
    expect(numberAt(codes, code.at, 0)?.id).toBe(control)
  })
})

describe('course objects: map issue point, marked route, voluntary crossing point', () => {
  const draw = (state: EditorState, tool: Tool, points: [number, number][]): EditorState => {
    let s = reducer(state, { type: 'tool', tool })
    for (const p of points) s = reducer(s, clickAction(s, p, null, newId, 1) as Action)
    return s
  }

  it('puts the map issue point first and the start right after it, whichever comes first', () => {
    let s = click(withCourse(), 'start', [0, 0])
    s = click(s, 'finish', [500, 0])
    s = click(s, 'mapIssue', [-200, 0])
    expect(stops(s)).toEqual(['mapIssue', 'start', 'finish'])
    s = click(s, 'start', [10, 0]) // a new start replaces the old one, still after the map issue point
    expect(stops(s)).toEqual(['mapIssue', 'start', 'finish'])
    s = click(s, 'mapIssue', [-300, 0])
    expect(stops(s)).toEqual(['mapIssue', 'start', 'finish'])
    expect(present(s).controls.filter(c => c.kind === 'mapIssue')).toHaveLength(2) // the old one stays in the pool
  })

  it('draws a marked route into the course after the selected stop; clicking it with the tool reuses it', () => {
    let s = click(withCourse(), 'start', [0, 0])
    s = click(s, 'control', [300, 0])
    s = click(s, 'finish', [600, 0])
    s = reducer(s, { type: 'select', controlId: present(s).controls.find(c => c.kind === 'control')?.id ?? null })
    s = draw(s, 'markedRoute', [
      [350, 0],
      [450, 50],
      [550, 0],
    ])
    s = reducer(s, { type: 'finishDraft', id: newId() })
    expect(stops(s)).toEqual(['start', 'control', 'markedRoute', 'finish'])
    const route = present(s).controls.find(c => c.kind === 'markedRoute')
    expect(route?.route).toHaveLength(3)
    expect(s.selected).toBe(route?.id)

    // A second course follows the same route by clicking it before drawing.
    s = reducer(s, { type: 'edit', doc: addCourse(present(s), { id: 'B', name: 'B', printScale: 15000 }) })
    s = reducer(s, { type: 'course', courseId: 'B' })
    s = reducer(s, { type: 'tool', tool: 'markedRoute' })
    s = reducer(s, clickAction(s, [450, 50], route?.id ?? null, newId, 1) as Action)
    expect(courseById(present(s), 'B').controls).toEqual([route?.id])
    expect(s.draft).toEqual([])
  })

  it('places a voluntary crossing point with two clicks: where, then the way through', () => {
    const s = draw(withCourse(), 'optionalCrossing', [
      [100, 100],
      [100, 200],
    ])
    expect(present(s).specials).toEqual([
      {
        id: expect.any(String),
        kind: 'optionalCrossing',
        points: [
          [100, 100],
          [100, 200],
        ],
      },
    ])
    expect(s.draft).toEqual([])
    expect(courseById(present(s), 'A').controls).toEqual([]) // not part of the course
  })

  it('edits a marked route like a line: drag its points, Shift+click to add or remove one', () => {
    let s = draw(withCourse(), 'markedRoute', [
      [0, 0],
      [100, 0],
    ])
    s = reducer(s, { type: 'finishDraft', id: newId() })
    const shape = shapeOf(present(s), s.selected) as Shape
    expect(shape.geometry).toBe('line')
    expect(editPoints(shape, [50, 1], 5)).toHaveLength(3)
    expect(routeAt(present(s), null, [50, 3], 5)).toBe(shape.id)
    expect(routeAt(present(s), null, [50, 30], 5)).toBeNull()
  })
})

describe('the same editing for every object: select, nudge, delete, undo', () => {
  /** A course start, control, finish with a bend on the first leg, and a first-aid point. */
  function setUp() {
    let s = click(withCourse(), 'start', [0, 0])
    s = click(s, 'control', [300, 0])
    s = click(s, 'finish', [600, 0])
    const [start, control] = courseById(present(s), 'A').controls as [string, string]
    s = reducer(s, { type: 'edit', doc: addBend(present(s), courseById(present(s), 'A'), 0, 0, [150, 100]) })
    s = click(s, 'firstAid', [50, 50])
    s = reducer(s, { type: 'tool', tool: 'select' })
    return { s, start, control, key: `${start}>${control}`, aid: s.selected as string }
  }

  it('selects a bend point alone: selecting anything else, or another course, lets go of it', () => {
    const { s, key, control } = setUp()
    const bent = reducer(s, { type: 'selectBend', bend: { key, index: 0 } })
    expect(bent.selected).toBeNull()
    expect(bent.bend).toEqual({ key, index: 0 })
    expect(reducer(bent, { type: 'select', controlId: control }).bend).toBeNull()
    expect(reducer(bent, { type: 'course', courseId: ALL_CONTROLS }).bend).toBeNull()
  })

  it('nudges a control, a special symbol and a bend point', () => {
    const { s, control, aid, key } = setUp()
    const moved = nudgeSelection(reducer(s, { type: 'select', controlId: control }), [2, -1])
    expect(moved?.controls.find(c => c.id === control)?.position).toEqual([302, -1])
    expect(nudgeSelection(s, [0, 5])?.specials.find(x => x.id === aid)?.points).toEqual([[50, 55]])
    const bent = nudgeSelection(reducer(s, { type: 'selectBend', bend: { key, index: 0 } }), [1, 1])
    expect(bent && courseById(bent, 'A').bends[key]).toEqual([[151, 101]])
    expect(nudgeSelection(reducer(s, { type: 'select', controlId: null }), [1, 1])).toBeNull()
  })

  it('nudges a marked route with all its points', () => {
    let s = withCourse()
    s = reducer(s, { type: 'tool', tool: 'markedRoute' })
    for (const p of [
      [0, 0],
      [100, 0],
    ] as [number, number][])
      s = reducer(s, clickAction(s, p, null, newId, 1) as Action)
    s = reducer(s, { type: 'finishDraft', id: 'r' })
    const moved = nudgeSelection(s, [0, 10])
    expect(moved?.controls.find(c => c.id === 'r')?.route).toEqual([
      [0, 10],
      [100, 10],
    ])
  })

  it('deletes a bend point and a special symbol; a control leaves the course; undo and redo walk it back and forth', () => {
    const { s, control, aid, key } = setUp()
    const bent = reducer(s, { type: 'selectBend', bend: { key, index: 0 } })
    const noBend = deleteSelection(bent)
    if (noBend?.kind !== 'edit') throw new Error('expected an edit')
    let after = reducer(bent, { type: 'edit', doc: noBend.doc, select: noBend.select })
    expect(courseById(present(after), 'A').bends[key]).toBeUndefined()
    expect(after.bend).toBeNull()
    after = reducer(after, { type: 'undo' })
    expect(courseById(present(after), 'A').bends[key]).toEqual([[150, 100]])
    after = reducer(after, { type: 'redo' })
    expect(courseById(present(after), 'A').bends[key]).toBeUndefined()

    const noAid = deleteSelection(s)
    expect(noAid?.kind === 'edit' && noAid.doc.specials.some(x => x.id === aid)).toBe(false)

    const out = deleteSelection(reducer(s, { type: 'select', controlId: control }))
    expect(out?.kind === 'edit' && courseById(out.doc, 'A').controls).toHaveLength(2)
    expect(out?.kind === 'edit' && out.doc.controls.some(c => c.id === control)).toBe(true)

    // With all controls shown, a control is deleted only once the setter agrees.
    const pool = reducer(reducer(s, { type: 'course', courseId: ALL_CONTROLS }), { type: 'select', controlId: control })
    expect(deleteSelection(pool)).toEqual({ kind: 'confirm', controlId: control })
    expect(deleteSelection(reducer(s, { type: 'select', controlId: null }))).toBeNull()
  })

  it('keeps a selected bend point across undo only while it exists', () => {
    const { s, key } = setUp()
    // Undo the first-aid point: the bend is still there and stays selected.
    let b = reducer(s, { type: 'selectBend', bend: { key, index: 0 } })
    b = reducer(b, { type: 'undo' })
    expect(b.bend).toEqual({ key, index: 0 })
    // Undo the bend itself: nothing is selected.
    b = reducer(b, { type: 'undo' })
    expect(b.bend).toBeNull()
  })
})
