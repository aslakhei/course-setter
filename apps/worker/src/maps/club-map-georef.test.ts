// The club's own map, tested only where it exists (spikes/maps/ is never committed: club property).
// OCAD wrote a geospatial PDF of an A3 page of the map, with the longitude and latitude of the page's
// corners (/GPTS). Turned back into the map frame by the app's placement of the OCAD file, those corners
// must make an upright A3 rectangle at the map's scale, inside the map: a wrong sign of the grivation
// (1.76°) would tilt it by about 190 m, a wrong grid would move it by kilometres.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { type LonLat, lonLatToFrame, placementFromGeoref } from '@course-setter/core'
import { describe, expect, it } from 'vitest'
import { loadOcad } from './ocad.ts'

const dir = fileURLToPath(new URL('../../../../spikes/maps/', import.meta.url))
const files = existsSync(dir) ? readdirSync(dir) : []
const ocd = files.find(f => f.startsWith('Skarp') && f.endsWith('.ocd'))
const pdf = files.find(f => f.startsWith('Skarp') && f.endsWith('.pdf'))

const numbers = (text: string | undefined) => (text ?? '').trim().split(/\s+/).map(Number)

describe.skipIf(!ocd || !pdf)('the club map on the earth', () => {
  it('puts the corners of OCAD’s own geospatial PDF within 5 m of an upright A3 page', { timeout: 120_000 }, async () => {
    const map = await loadOcad(readFileSync(`${dir}${ocd}`))
    const placement = placementFromGeoref(map.georef)
    expect(placement?.epsg).toBe(32632)
    if (!placement) return

    const raw = readFileSync(`${dir}${pdf}`, 'latin1')
    const viewport = raw.slice(raw.indexOf('/VP'))
    const [, , widthPt = 0, heightPt = 0] = numbers(viewport.match(/\/BBox \[([^\]]+)\]/)?.[1])
    const gpts = numbers(viewport.match(/\/GPTS \[([^\]]+)\]/)?.[1])
    const lpts = numbers(viewport.match(/\/LPTS \[([^\]]+)\]/)?.[1])
    expect(gpts).toHaveLength(8)
    // GPTS are latitude, longitude pairs; LPTS where each lies on the viewport (0..1, y up).
    const toFrame = lonLatToFrame(placement)
    const corners = [0, 1, 2, 3].map(i => ({
      at: [lpts[2 * i], lpts[2 * i + 1]] as [number, number],
      frame: toFrame([gpts[2 * i + 1], gpts[2 * i]] as LonLat),
    }))
    const corner = (u: number, v: number) => {
      const found = corners.find(c => c.at[0] === u && c.at[1] === v)
      if (!found) throw new Error(`no corner at ${u}, ${v}`)
      return found.frame
    }
    const [bl, br, tr, tl] = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)]
    const metres = (pt: number) => (((pt / 72) * 25.4) / 1000) * map.scale
    const width = metres(widthPt)
    const height = metres(heightPt)

    const off = [bl[0] - tl[0], br[0] - tr[0], bl[1] - br[1], tl[1] - tr[1], br[0] - bl[0] - width, tl[1] - bl[1] - height]
    console.log(`${ocd}: PDF corners at most ${Math.max(...off.map(Math.abs)).toFixed(2)} m off an upright A3 page`)
    // Upright: left and right edges share x, top and bottom share y.
    expect(Math.abs(bl[0] - tl[0])).toBeLessThan(5)
    expect(Math.abs(br[0] - tr[0])).toBeLessThan(5)
    expect(Math.abs(bl[1] - br[1])).toBeLessThan(5)
    expect(Math.abs(tl[1] - tr[1])).toBeLessThan(5)
    // A3 at 1:15 000.
    expect(Math.abs(br[0] - bl[0] - width)).toBeLessThan(5)
    expect(Math.abs(tl[1] - bl[1] - height)).toBeLessThan(5)
    // On the map: the page's centre lies inside the map's extent.
    const cx = (bl[0] + tr[0]) / 2
    const cy = (bl[1] + tr[1]) / 2
    // The origin is the map's top-left corner, in ground metres.
    const ground = (mm: number) => (mm / 1000) * map.scale
    const [left, top] = map.origin
    expect(cx).toBeGreaterThan(left)
    expect(cx).toBeLessThan(left + ground(map.widthMm))
    expect(cy).toBeLessThan(top)
    expect(cy).toBeGreaterThan(top - ground(map.heightMm))
  })
})
