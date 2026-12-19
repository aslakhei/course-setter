// Background maps the club's maps are placed on and shown over. Each is a tile service in Web Mercator
// with the credit line its terms ask for. The app picks one by where the map is (Kartverket's topographic
// map in Norway, OpenStreetMap elsewhere) and people can switch by hand. Another country's map is one
// more entry here.
import type { LonLat } from '@course-setter/core'

export type BasemapId = 'topo' | 'osm'

export type Basemap = {
  id: BasemapId
  /** XYZ tile URL template. */
  url: string
  /** Who the credit line names, and where it links to. */
  credit: { name: string; href: string; contributors: boolean }
  maxZoom: number
  /** Where the service has a map; everywhere when left out. */
  covers?: (lonLat: LonLat) => boolean
}

// Mainland Norway, roughly (the service covers a margin beyond the border too).
const NORWAY: LonLat[] = [
  [4.4, 59.0],
  [5.6, 58.0],
  [7.0, 57.8],
  [8.6, 58.1],
  [10.6, 58.8],
  [11.8, 58.9],
  [11.6, 59.9],
  [12.6, 60.5],
  [12.2, 61.0],
  [12.9, 61.4],
  [12.1, 61.8],
  [12.3, 62.3],
  [11.9, 63.2],
  [12.2, 63.6],
  [14.0, 64.4],
  [13.6, 64.7],
  [14.5, 65.3],
  [14.6, 66.1],
  [15.5, 66.3],
  [16.4, 67.0],
  [16.1, 67.5],
  [17.3, 68.1],
  [18.1, 68.5],
  [19.9, 68.4],
  [20.3, 68.9],
  [21.0, 69.1],
  [22.4, 68.7],
  [23.7, 68.7],
  [25.0, 69.0],
  [26.0, 69.7],
  [27.9, 70.1],
  [28.8, 69.8],
  [29.2, 69.1],
  [30.9, 69.6],
  [31.6, 70.3],
  [28.5, 71.3],
  [24.0, 71.3],
  [19.0, 70.5],
  [15.0, 69.5],
  [12.0, 67.6],
  [10.0, 65.1],
  [7.0, 63.1],
  [4.4, 61.6],
]

/** Whether a point lies inside a ring (even-odd rule). */
export function inRing([x, y]: LonLat, ring: LonLat[]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i] as LonLat
    const [xj, yj] = ring[j] as LonLat
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

export const BASEMAPS: Record<BasemapId, Basemap> = {
  topo: {
    id: 'topo',
    url: 'https://cache.kartverket.no/v1/wmts/1.0.0/topo/default/webmercator/{z}/{y}/{x}.png',
    credit: { name: 'Kartverket', href: 'https://www.kartverket.no/', contributors: false },
    maxZoom: 18,
    covers: lonLat => inRing(lonLat, NORWAY),
  },
  osm: {
    id: 'osm',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    credit: { name: 'OpenStreetMap', href: 'https://www.openstreetmap.org/copyright', contributors: true },
    maxZoom: 19,
  },
}

export const BASEMAP_IDS = Object.keys(BASEMAPS) as BasemapId[]

/** The background for a place: the first service that covers it, else OpenStreetMap. */
export function basemapFor(lonLat: LonLat | null | undefined): BasemapId {
  if (!lonLat) return 'osm'
  return BASEMAP_IDS.find(id => BASEMAPS[id].covers?.(lonLat)) ?? 'osm'
}

/** Where the world is looked at before anything is placed: Scandinavia. */
export const START_VIEW = { centre: [12, 62] as LonLat, zoom: 4.5 }
