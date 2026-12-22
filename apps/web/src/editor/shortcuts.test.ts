import { describe, expect, it } from 'vitest'
import { MODES } from './EditorPanel.tsx'
import { ariaKeysOf, commandFor, SHORTCUTS, withKeys } from './shortcuts.ts'

const press = (key: string, extra: Partial<KeyboardEvent> = {}) => ({ key, ctrlKey: false, metaKey: false, altKey: false, ...extra })

describe('shortcuts', () => {
  it('use no key twice in a mode', () => {
    for (const mode of MODES) {
      const keys = SHORTCUTS.filter(s => s.command && s.modes.includes(mode)).flatMap(s => s.match ?? [])
      expect(
        keys.filter((k, i) => keys.indexOf(k) !== i),
        mode,
      ).toEqual([])
    }
  })

  it('have unique ids, and a key for every tool in the bar', () => {
    const ids = SHORTCUTS.map(s => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const tool of ['select', 'start', 'control', 'finish', 'bend']) expect(ids).toContain(tool)
  })

  it('run commands only in their modes, in either case, never with Ctrl, Alt or Cmd', () => {
    expect(commandFor(press('s'), 'courses')).toEqual({ kind: 'tool', tool: 'start' })
    expect(commandFor(press('S'), 'courses')).toEqual({ kind: 'tool', tool: 'start' })
    expect(commandFor(press('a'), 'courses')).toEqual({ kind: 'tool', tool: 'bend' })
    expect(commandFor(press('s'), 'print')).toBeNull()
    expect(commandFor(press('s', { ctrlKey: true }), 'courses')).toBeNull()
    expect(commandFor(press('c', { metaKey: true }), 'courses')).toBeNull()
    expect(commandFor(press('2', { altKey: true }), 'courses')).toBeNull()
    expect(commandFor(press('2'), 'layout')).toEqual({ kind: 'mode', mode: 'print' })
    expect(commandFor(press('='), 'print')).toEqual({ kind: 'view', view: 'in' })
    expect(commandFor(press('+'), 'print')).toEqual({ kind: 'view', view: 'in' })
    expect(commandFor(press('Home'), 'courses')).toEqual({ kind: 'view', view: 'fit' })
    expect(commandFor(press('?'), 'layout')).toEqual({ kind: 'help' })
    expect(commandFor(press('\\'), 'print')).toEqual({ kind: 'fullScreen' })
    // Keys handled where they act are not commands.
    expect(commandFor(press('Delete'), 'courses')).toBeNull()
    expect(commandFor(press('Escape'), 'courses')).toBeNull()
  })

  it('show their keys in tooltips and to screen readers', () => {
    expect(withKeys('Start', 'start')).toBe('Start (S)')
    expect(withKeys('Undo', 'undo')).toBe('Undo (Ctrl+Z)')
    expect(withKeys('Nothing', 'none')).toBe('Nothing')
    expect(ariaKeysOf('start')).toBe('S')
    expect(ariaKeysOf('redo')).toBe('Control+Y Control+Shift+Z')
    expect(ariaKeysOf('zoomIn')).toBe('Plus')
    expect(ariaKeysOf('pan')).toBeUndefined()
  })
})
