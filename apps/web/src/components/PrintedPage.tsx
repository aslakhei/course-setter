// A printed page as the PDF shows it, drawn on a canvas: the map from the version's tiles in the map
// area, white areas and number outlines over it, the course multiplied onto it, then the layout and the
// description sheet. In the order addPrintPage() draws a PDF page, from the same printPage() layout. For
// library entries, which have no editor to show them in. As wide as its container.
import {
  type DeviceTransform,
  drawPrimitives,
  fontsOnPage,
  type PathCommand,
  type Primitive,
  type PrintPage,
  paperToDevice,
  type TileGrid,
  tilePixelAt,
} from '@course-setter/core'
import { PMTiles } from 'pmtiles'
import { useEffect, useRef, useState } from 'react'
import { loadFonts } from '../lib/fonts.ts'
import { BLACK, COURSE_PURPLE, MAP_BEIGE, WHITE } from '../lib/printColours.ts'

/** At most this many tiles are loaded for one page; a coarser level is used if it would take more. */
const MAX_TILES = 120

type Tile = { z: number; x: number; y: number }
type LoadedTile = Tile & { image: ImageBitmap }

/**
 * The tiles of the level that is as sharp as `metresPerPx` (or the finest), covering `area` (ground m).
 * Coarser levels are used when it would take more than MAX_TILES.
 */
export function tilesFor(grid: TileGrid, area: { minX: number; minY: number; maxX: number; maxY: number }, metresPerPx: number): Tile[] {
  const sharpEnough = grid.levels.findIndex(l => l.resolution <= metresPerPx)
  for (let z = sharpEnough < 0 ? grid.levels.length - 1 : sharpEnough; z >= 0; z--) {
    const level = grid.levels[z]
    if (!level) continue
    const columns = Math.ceil(level.widthPx / grid.tileSize)
    const rows = Math.ceil(level.heightPx / grid.tileSize)
    const topLeft = tilePixelAt(grid, z, area.minX, area.maxY)
    const bottomRight = tilePixelAt(grid, z, area.maxX, area.minY)
    const x0 = Math.max(0, topLeft.tileX)
    const y0 = Math.max(0, topLeft.tileY)
    const x1 = Math.min(columns - 1, bottomRight.tileX)
    const y1 = Math.min(rows - 1, bottomRight.tileY)
    if (x1 < x0 || y1 < y0) return []
    if ((x1 - x0 + 1) * (y1 - y0 + 1) > MAX_TILES && z > 0) continue
    const tiles: Tile[] = []
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) tiles.push({ z, x, y })
    return tiles
  }
  return []
}

function trace(ctx: CanvasRenderingContext2D, commands: PathCommand[], [a, b, c, d, e, f]: DeviceTransform) {
  const at = (x: number, y: number): [number, number] => [a * x + c * y + e, b * x + d * y + f]
  ctx.beginPath()
  for (const cmd of commands) {
    if (cmd[0] === 'M') ctx.moveTo(...at(cmd[1], cmd[2]))
    else if (cmd[0] === 'L') ctx.lineTo(...at(cmd[1], cmd[2]))
    else if (cmd[0] === 'C') ctx.bezierCurveTo(...at(cmd[1], cmd[2]), ...at(cmd[3], cmd[4]), ...at(cmd[5], cmd[6]))
    else ctx.closePath()
  }
}

export function PrintedPage({
  page,
  grid,
  tilesUrl,
  images,
  label,
}: {
  page: PrintPage
  /** The map version's tiles; without them the map area is drawn plain. */
  grid: TileGrid | null
  tilesUrl: string | null
  images?: (asset: string) => object | null
  label: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [width, setWidth] = useState(0)
  const [fontsReady, setFontsReady] = useState(0)
  const [tiles, setTiles] = useState<LoadedTile[]>([])
  const height = width ? Math.round((width * page.size[1]) / page.size[0]) : 0

  useEffect(() => {
    const el = box.current
    if (!el) return
    const observer = new ResizeObserver(() => setWidth(Math.round(el.clientWidth)))
    observer.observe(el)
    setWidth(Math.round(el.clientWidth))
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    let current = true
    loadFonts(fontsOnPage(page))
      .then(() => current && setFontsReady(n => n + 1))
      .catch(() => undefined)
    return () => {
      current = false
    }
  }, [page])

  // The tiles under the map area, at the sharpness the canvas needs.
  const ratio = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1
  const pxPerMm = width ? (width * ratio) / page.size[0] : 0
  const wanted = grid && pxPerMm ? tilesFor(grid, page.groundArea, page.printScale / 1000 / pxPerMm) : []
  const wantedKey = wanted.map(t => `${t.z}/${t.x}/${t.y}`).join(' ')
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed by the tiles wanted
  useEffect(() => {
    if (!tilesUrl || wanted.length === 0) return
    let current = true
    const archive = new PMTiles(tilesUrl)
    Promise.all(
      wanted.map(async (t): Promise<LoadedTile | null> => {
        const found = await archive.getZxy(t.z, t.x, t.y).catch(() => undefined)
        // Blank paper is not stored: the white page shows.
        if (!found) return null
        const image = await createImageBitmap(new Blob([found.data], { type: 'image/png' })).catch(() => null)
        return image ? { ...t, image } : null
      }),
    ).then(loaded => {
      if (current) setTiles(loaded.filter((t): t is LoadedTile => t !== null))
    })
    return () => {
      current = false
    }
  }, [tilesUrl, wantedKey])

  // biome-ignore lint/correctness/useExhaustiveDependencies: drawn again once the fonts have loaded
  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx || !width) return
    el.width = Math.round(width * ratio)
    el.height = Math.round(height * ratio)
    const transform = paperToDevice(pxPerMm, [0, 0], el.height)
    const options = { transform, ...(images ? { images } : {}) }
    ctx.fillStyle = WHITE
    ctx.fillRect(0, 0, el.width, el.height)

    const clipped = (draw: () => void) => {
      ctx.save()
      trace(ctx, page.mapClip, transform)
      ctx.clip()
      draw()
      ctx.restore()
    }
    clipped(() => {
      if (!grid || !tilesUrl) {
        ctx.fillStyle = MAP_BEIGE
        ctx.fillRect(0, 0, el.width, el.height)
        return
      }
      // Ground metres to device pixels: the map area shows groundArea at the print scale.
      const k = (1000 / page.printScale) * pxPerMm
      const g = page.groundArea
      const ma = page.mapArea
      for (const t of tiles) {
        const res = grid.levels[t.z]?.resolution ?? 0
        const left = grid.origin[0] + t.x * grid.tileSize * res
        const top = grid.origin[1] - t.y * grid.tileSize * res
        const dx = ma.minX * pxPerMm + (left - g.minX) * k
        const dy = el.height - (ma.minY * pxPerMm + (top - g.minY) * k)
        ctx.drawImage(t.image, dx, dy, t.image.width * res * k, t.image.height * res * k)
      }
    })
    if (page.whiteAreas.length)
      clipped(() =>
        drawPrimitives(
          ctx,
          page.whiteAreas.flatMap(w => w.primitives),
          { ...options, color: WHITE },
        ),
      )
    if (page.numberOutlines.length) clipped(() => drawPrimitives(ctx, page.numberOutlines, { ...options, color: WHITE }))
    clipped(() => {
      ctx.globalCompositeOperation = 'multiply'
      drawPrimitives(ctx, page.course, { ...options, color: COURSE_PURPLE })
    })
    drawPrimitives(ctx, [...page.mapOutline, ...page.elements.flatMap(e => e.primitives)], { ...options, color: BLACK })
    if (page.descriptions) {
      const b = page.descriptions.box
      const sheet: Primitive = {
        type: 'path',
        role: 'layout',
        commands: [['M', b.minX, b.minY], ['L', b.maxX, b.minY], ['L', b.maxX, b.maxY], ['L', b.minX, b.maxY], ['Z']],
        lineWidth: 0,
        filled: true,
        color: WHITE,
      }
      drawPrimitives(ctx, [sheet, ...page.descriptions.primitives], { ...options, color: BLACK })
    }
  }, [page, width, height, ratio, pxPerMm, grid, tilesUrl, tiles, images, fontsReady])

  return (
    <div ref={box} className="w-full">
      <canvas ref={canvas} role="img" aria-label={label} style={{ width: '100%', height }} className="block bg-paper shadow-page" />
    </div>
  )
}
