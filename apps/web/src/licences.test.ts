// @vitest-environment node
// Every image file in the web app has its source and licence listed in assets/LICENSES.md.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

const app = join(import.meta.dirname, '..')
const IMAGE = /\.(png|jpe?g|svg|webp|gif|ico|avif)$/i

function imagesIn(dir: string): string[] {
  if (!existsSync(dir)) return []
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return imagesIn(path)
    return IMAGE.test(name) ? [relative(app, path).split(sep).join('/')] : []
  })
}

describe('licences', () => {
  const listed = readFileSync(join(import.meta.dirname, 'assets', 'LICENSES.md'), 'utf8')

  it('lists every image file in src and public', () => {
    const missing = [...imagesIn(join(app, 'src')), ...imagesIn(join(app, 'public'))].filter(file => !listed.includes(file))
    expect(missing).toEqual([])
  })

  it('lists the bundled fonts', () => {
    const pkg = JSON.parse(readFileSync(join(app, 'package.json'), 'utf8')) as { dependencies: Record<string, string> }
    const fonts = Object.keys(pkg.dependencies).filter(name => name.startsWith('@fontsource'))
    expect(fonts.length).toBeGreaterThan(0)
    for (const font of fonts) expect(listed).toContain(font)
  })
})
