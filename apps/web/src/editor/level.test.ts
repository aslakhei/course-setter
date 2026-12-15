import {
  addControl,
  addCourse,
  addSpecial,
  changePrint,
  type EventDoc,
  emptyDoc,
  insertCourseControl,
  setLegBends,
} from '@course-setter/core'
import { describe, expect, it } from 'vitest'
import { advancedContent, allowedSelection, bendsLocked, isLocked, toolAllowed } from './level.ts'
import { commandFor, SHORTCUTS, shortcutsFor } from './shortcuts.ts'

const press = (key: string) => ({ key, ctrlKey: false, metaKey: false, altKey: false })

/** A course A: start, control 31, finish. */
function basic(): EventDoc {
  let doc = addCourse(emptyDoc(10000), { id: 'A', name: 'A', printScale: 10000 })
  doc = addControl(doc, { id: 's', kind: 'start', position: [0, 0] })
  doc = addControl(doc, { id: 'c', kind: 'control', position: [100, 0], code: 31 })
  doc = addControl(doc, { id: 'f', kind: 'finish', position: [200, 0] })
  for (const id of ['s', 'c', 'f']) doc = insertCourseControl(doc, 'A', id)
  return doc
}

/** The basic course with everything only the Advanced editor makes. */
function withAdvanced(): EventDoc {
  let doc = basic()
  doc = addCourse(doc, { id: 'B', name: 'B', printScale: 10000 })
  doc = addControl(doc, { id: 'x', kind: 'crossingPoint', position: [150, 0] })
  doc = addControl(doc, { id: 'm', kind: 'mapIssue', position: [-20, 0] })
  doc = addControl(doc, {
    id: 'r',
    kind: 'markedRoute',
    position: [200, 0],
    route: [
      [200, 0],
      [220, 0],
    ],
  })
  doc = addSpecial(doc, { id: 'aid', kind: 'firstAid', points: [[50, 50]] })
  doc = setLegBends(doc, 'A', 'c', 'f', [[150, 20]])
  // Course B prints at another scale than the others.
  doc = changePrint(doc, 'B', 'Event', { printScale: 7500 }, 'course', [0, 0])
  return { ...doc, numberOutline: true }
}

describe('editor level', () => {
  it('offers start, control and finish in Simple, every tool in Advanced', () => {
    for (const tool of ['select', 'start', 'control', 'finish'] as const) expect(toolAllowed('simple', tool)).toBe(true)
    for (const tool of ['bend', 'crossingPoint', 'markedRoute', 'mapIssue', 'oobArea', 'firstAid'] as const) {
      expect(toolAllowed('simple', tool)).toBe(false)
      expect(toolAllowed('advanced', tool)).toBe(true)
    }
  })

  it('locks special symbols, other stops and bends in Simple only', () => {
    const doc = withAdvanced()
    for (const id of ['s', 'c', 'f']) expect(isLocked('simple', doc, id)).toBe(false)
    for (const id of ['x', 'm', 'r', 'aid']) {
      expect(isLocked('simple', doc, id)).toBe(true)
      expect(isLocked('advanced', doc, id)).toBe(false)
    }
    expect(isLocked('simple', doc, null)).toBe(false)
    expect(bendsLocked('simple')).toBe(true)
    expect(bendsLocked('advanced')).toBe(false)
  })

  it('lets go of a locked selection when switching to Simple', () => {
    const doc = withAdvanced()
    expect(allowedSelection('simple', doc, { selected: 'aid', bend: null })).toEqual({ selected: null, bend: null })
    expect(allowedSelection('simple', doc, { selected: null, bend: { key: 'c-f', index: 0 } })).toEqual({ selected: null, bend: null })
    expect(allowedSelection('simple', doc, { selected: 'c', bend: null })).toEqual({ selected: 'c', bend: null })
    expect(allowedSelection('advanced', doc, { selected: 'aid', bend: null })).toEqual({ selected: 'aid', bend: null })
  })

  it('lists nothing for an event made in Simple', () => {
    expect(advancedContent(basic())).toEqual([])
    // A shared scale change (for every course) is Simple too.
    expect(advancedContent(changePrint(basic(), 'A', 'Event', { printScale: 7500 }, 'all', [0, 0]))).toEqual([])
  })

  it('counts only the bends of legs the course has', () => {
    // The leg c>f is bent; then a control goes between c and f, so the bend is no longer drawn.
    let doc = setLegBends(basic(), 'A', 'c', 'f', [[150, 20]])
    expect(advancedContent(doc)).toEqual([{ kind: 'bends', count: 1 }])
    doc = addControl(doc, { id: 'd', kind: 'control', position: [150, 0], code: 32 })
    doc = insertCourseControl(doc, 'A', 'd', 2)
    expect(advancedContent(doc)).toEqual([])
  })

  it('lists what was made in Advanced', () => {
    expect(advancedContent(withAdvanced())).toEqual([
      { kind: 'specials', count: 1 },
      { kind: 'crossingPoints', count: 1 },
      { kind: 'markedRoutes', count: 1 },
      { kind: 'mapIssues', count: 1 },
      { kind: 'bends', count: 1 },
      { kind: 'ownPrint', courses: ['B'] },
      { kind: 'numberOutline' },
    ])
  })
})

describe('shortcuts in Simple', () => {
  it('leave out the Advanced tools and drawing keys', () => {
    const ids = shortcutsFor('simple').map(s => s.id)
    for (const id of ['select', 'start', 'control', 'finish', 'lastTool', 'undo', 'delete', 'help']) expect(ids).toContain(id)
    for (const id of ['bend', 'crossingPoint', 'mapIssue', 'markedRoute', 'oobArea', 'finishLine', 'removePoint', 'nudge', 'nudgeFar'])
      expect(ids).not.toContain(id)
    // In Simple's Layout mode only undo, redo and dragging the description sheet edit anything.
    expect(
      shortcutsFor('simple')
        .filter(s => s.group === 'edit' && s.modes.includes('layout'))
        .map(s => s.id),
    ).toEqual(['undo', 'redo', 'drag'])
    expect(shortcutsFor('advanced')).toEqual([...SHORTCUTS])
  })

  it('do nothing for the keys of tools Simple does not have', () => {
    expect(commandFor(press('a'), 'courses', 'simple')).toBeNull()
    expect(commandFor(press('x'), 'courses', 'simple')).toBeNull()
    expect(commandFor(press('s'), 'courses', 'simple')).toEqual({ kind: 'tool', tool: 'start' })
    expect(commandFor(press('3'), 'courses', 'simple')).toEqual({ kind: 'mode', mode: 'layout' })
    expect(commandFor(press('a'), 'courses')).toEqual({ kind: 'tool', tool: 'bend' })
  })
})
