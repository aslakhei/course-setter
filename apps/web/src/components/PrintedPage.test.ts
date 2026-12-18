import { tileGrid } from '@course-setter/core'
import { describe, expect, it, vi } from 'vitest'
import { tilesFor } from './PrintedPage.tsx'

vi.mock('pmtiles', () => ({ PMTiles: vi.fn() }))

// A 420 × 297 mm map at 1:10 000 (4200 × 2970 m), its top-left corner at (0, 2970): finest level
// 0.05 mm (0.5 m) per pixel, each coarser level twice that.
const grid = tileGrid({ widthMm: 420, heightMm: 297, scale: 10000, origin: [0, 2970] })

describe('the tiles under a printed page', () => {
  it('takes the coarsest level that is sharp enough, and the tiles covering the area', () => {
    // 2 m per pixel wanted: the level at 2 m per pixel (two levels above the finest).
    const tiles = tilesFor(grid, { minX: 100, minY: 2000, maxX: 700, maxY: 2900 }, 2)
    const z = grid.levels.findIndex(l => l.resolution === 2)
    expect(z).toBeGreaterThan(0)
    expect(new Set(tiles.map(t => t.z))).toEqual(new Set([z]))
    // 256 px tiles at 2 m: 512 m each. x 100–700 m: columns 0 and 1; y from the top, 70–970 m: rows 0 and 1.
    expect(tiles.map(t => [t.x, t.y])).toEqual([
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ])
  })

  it('takes the finest level when none is sharp enough, and a coarser one when it would take too many tiles', () => {
    const finest = grid.levels.length - 1
    expect(tilesFor(grid, { minX: 0, minY: 2900, maxX: 50, maxY: 2970 }, 0.1).every(t => t.z === finest)).toBe(true)
    // The whole map at the finest level would be hundreds of tiles.
    const whole = tilesFor(grid, grid.extent, 0.1)
    expect(whole.length).toBeLessThanOrEqual(120)
    expect(whole[0]?.z).toBeLessThan(finest)
  })

  it('takes none for an area off the map', () => {
    expect(tilesFor(grid, { minX: 5000, minY: 5000, maxX: 6000, maxY: 6000 }, 2)).toEqual([])
  })
})
