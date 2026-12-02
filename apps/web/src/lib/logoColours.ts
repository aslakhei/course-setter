// The colours of a club's logo, offered as club colours when the club is made: the logo is drawn small
// in the browser, its pixels grouped into colours, and the ones covering the most of it come first.

/** How many colours are offered at most. */
export const MAX_LOGO_COLOURS = 6
/** How far apart (RGB distance) two colours must be to be offered both. */
const MERGE_DISTANCE = 48
/** A colour must cover this share of the logo's coloured pixels to be offered. */
const MIN_SHARE = 0.01
/** The logo is drawn at most this many pixels wide or high before its colours are counted. */
const SAMPLE_SIZE = 120

type Cluster = { r: number; g: number; b: number; count: number; chromatic: boolean }

const hex = (v: number) => Math.round(v).toString(16).padStart(2, '0')
const toHex = (c: Pick<Cluster, 'r' | 'g' | 'b'>) => `#${hex(c.r)}${hex(c.g)}${hex(c.b)}`
const distance = (a: Pick<Cluster, 'r' | 'g' | 'b'>, b: Pick<Cluster, 'r' | 'g' | 'b'>) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b)

/**
 * The main colours of an image's RGBA pixels as #rrggbb, most area first: transparent and white
 * pixels are left out, colours close to each other are merged. Greys and black come only when the
 * image has no other colours (a black logo still gets its black).
 */
export function paletteOf(pixels: Uint8ClampedArray, max = MAX_LOGO_COLOURS): string[] {
  // Count pixels in buckets of 8 levels per channel, keeping each bucket's sums for its mean.
  const buckets = new Map<number, { r: number; g: number; b: number; count: number }>()
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const [r, g, b, a] = [pixels[i] ?? 0, pixels[i + 1] ?? 0, pixels[i + 2] ?? 0, pixels[i + 3] ?? 0]
    if (a < 128 || Math.min(r, g, b) > 235) continue
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
    const bucket = buckets.get(key)
    if (bucket) {
      bucket.r += r
      bucket.g += g
      bucket.b += b
      bucket.count++
    } else buckets.set(key, { r, g, b, count: 1 })
  }
  // Biggest buckets first; each joins the first colour it is close to, or starts its own.
  const clusters: Cluster[] = []
  for (const bucket of [...buckets.values()].sort((x, y) => y.count - x.count)) {
    const mean = { r: bucket.r / bucket.count, g: bucket.g / bucket.count, b: bucket.b / bucket.count }
    const near = clusters.find(c => distance(c, mean) < MERGE_DISTANCE)
    if (near) {
      const total = near.count + bucket.count
      near.r = (near.r * near.count + bucket.r) / total
      near.g = (near.g * near.count + bucket.g) / total
      near.b = (near.b * near.count + bucket.b) / total
      near.count = total
    } else {
      const chromatic = Math.max(mean.r, mean.g, mean.b) - Math.min(mean.r, mean.g, mean.b) >= 32
      clusters.push({ ...mean, count: bucket.count, chromatic })
    }
  }
  const total = clusters.reduce((sum, c) => sum + c.count, 0)
  // Smoothed edges blend a colour into white or into the colour next to it: a colour that is such a
  // blend of bigger ones is left out.
  const kept: Cluster[] = []
  for (const c of clusters.filter(c => c.count >= total * MIN_SHARE).sort((x, y) => y.count - x.count)) {
    const ends = [WHITE, ...kept]
    const blend = kept.some(a => ends.some(b => b !== a && distanceToSegment(c, a, b) < BLEND_DISTANCE))
    if (!blend) kept.push(c)
  }
  const coloured = kept.filter(c => c.chromatic)
  return (coloured.length ? coloured : kept).slice(0, max).map(toHex)
}

const WHITE: Cluster = { r: 255, g: 255, b: 255, count: 0, chromatic: false }
/** How close (RGB distance) a colour must be to a blend of two others to count as one. */
const BLEND_DISTANCE = 20

/** How far a colour is from the blends of two others (the segment between them). */
function distanceToSegment(p: Cluster, a: Cluster, b: Cluster): number {
  const ab = [b.r - a.r, b.g - a.g, b.b - a.b] as const
  const ap = [p.r - a.r, p.g - a.g, p.b - a.b] as const
  const length2 = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2
  const t = length2 === 0 ? 0 : Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / length2))
  return Math.hypot(ap[0] - t * ab[0], ap[1] - t * ab[1], ap[2] - t * ab[2])
}

/**
 * The main colours of a logo file (PNG, JPG or SVG), drawn small on a canvas. A PDF logo has none
 * here (the browser cannot draw one), nor has a file that does not load.
 */
export async function logoColours(file: File): Promise<string[]> {
  if (!/\.(png|jpe?g|svg)$/i.test(file.name)) return []
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const width = image.naturalWidth || SAMPLE_SIZE
    const height = image.naturalHeight || SAMPLE_SIZE
    const scale = Math.min(1, SAMPLE_SIZE / Math.max(width, height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) return []
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return paletteOf(context.getImageData(0, 0, canvas.width, canvas.height).data)
  } catch {
    return []
  } finally {
    URL.revokeObjectURL(url)
  }
}
