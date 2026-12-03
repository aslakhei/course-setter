// @vitest-environment node
// The theme tokens in index.css: readable in both themes, and the only colours in the app's code.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contrast } from './lib/contrast.ts'

const src = import.meta.dirname
const css = readFileSync(join(src, 'index.css'), 'utf8')

/** Colour value name (as in `--ink`) to its light and dark hex values. */
function tokens(): Map<string, { light: string; dark: string }> {
  const found = new Map<string, { light: string; dark: string }>()
  for (const m of css.matchAll(/--([a-z0-9-]+):\s*light-dark\((#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\)/gi)) {
    found.set(m[1] as string, { light: m[2] as string, dark: m[3] as string })
  }
  // The same in both themes.
  for (const m of css.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6});/gi))
    found.set(m[1] as string, { light: m[2] as string, dark: m[2] as string })
  return found
}

describe('theme tokens', () => {
  const all = tokens()
  const value = (name: string, theme: 'light' | 'dark') => {
    const t = all.get(name)
    if (!t) throw new Error(`No colour value --${name}`)
    return t[theme]
  }

  // [text, grounds it is used on, least ratio]: 4.5:1 for text, 3:1 for icons and graphics.
  const pairs: [string, string[], number][] = [
    ['ink', ['canvas', 'surface', 'subtle', 'select', 'brand-50'], 4.5],
    ['body', ['canvas', 'surface', 'subtle'], 4.5],
    ['muted', ['canvas', 'surface', 'subtle', 'select'], 4.5],
    ['brand-600', ['canvas', 'surface', 'subtle'], 4.5],
    ['brand-700', ['surface', 'brand-50'], 4.5],
    ['on-brand', ['brand-600', 'brand-700'], 4.5],
    ['danger', ['surface', 'danger-soft'], 4.5],
    ['info', ['surface', 'select'], 4.5],
    ['success', ['surface'], 4.5],
    ['course', ['surface', 'subtle', 'brand-50'], 3],
    ['on-hero', ['hero-from', 'hero-to'], 4.5],
    ['avatar-1-ink', ['avatar-1'], 4.5],
    ['avatar-2-ink', ['avatar-2'], 4.5],
    ['avatar-3-ink', ['avatar-3'], 4.5],
    ['avatar-4-ink', ['avatar-4'], 4.5],
  ]

  for (const theme of ['light', 'dark'] as const) {
    it(`are readable in the ${theme} theme`, () => {
      const failing: string[] = []
      for (const [text, grounds, least] of pairs) {
        for (const ground of grounds) {
          const ratio = contrast(value(text, theme), value(ground, theme))
          if (ratio < least) failing.push(`${text} on ${ground}: ${ratio.toFixed(2)}`)
        }
      }
      expect(failing).toEqual([])
    })
  }

  it('keep the paper white in both themes', () => {
    expect(css).toMatch(/--color-paper:\s*#ffffff;/)
  })
})

// Files that may hold colour literals: the tokens, colours that stand for print or map ink, and the
// contrast maths (black and white text on colours the app does not choose).
const ALLOWED = new Set(['index.css', 'lib/printColours.ts', 'lib/contrast.ts', 'lib/database.types.ts'])

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === 'test' ? [] : sourceFiles(path)
    return /\.(ts|tsx|css)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : []
  })
}

const LITERALS = [
  /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b/gi,
  /\b(?:rgba?|hsla?|oklch|oklab)\(/gi,
  // Tailwind's own palette instead of the tokens.
  /\b(?:bg|text|border|fill|stroke|ring|outline|divide|from|via|to|accent|caret|decoration|placeholder|shadow)-(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})\b/g,
]

describe('colour literals', () => {
  it('appear only in the tokens and the print colours', () => {
    const found: string[] = []
    for (const file of sourceFiles(src)) {
      const name = relative(src, file).replaceAll('\\', '/')
      if (ALLOWED.has(name)) continue
      readFileSync(file, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          for (const pattern of LITERALS) {
            for (const m of line.matchAll(pattern)) found.push(`${name}:${i + 1} ${m[0]}`)
          }
        })
    }
    expect(found).toEqual([])
  })
})
