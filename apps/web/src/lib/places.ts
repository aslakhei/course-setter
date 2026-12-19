// Helpers for placing maps on the earth: names of grids, how good a fit is, and finding a place by name.
import type { LonLat } from '@course-setter/core'

/** A grid's everyday name: "UTM zone 32N", "NTM zone 10", else its EPSG code. */
export function gridName(epsg: number): string {
  if (epsg >= 32601 && epsg <= 32660) return `UTM zone ${epsg - 32600}N`
  if (epsg >= 32701 && epsg <= 32760) return `UTM zone ${epsg - 32700}S`
  if (epsg >= 25828 && epsg <= 25838) return `ETRS89 UTM zone ${epsg - 25800}N`
  if (epsg >= 5105 && epsg <= 5130) return `NTM zone ${epsg - 5100}`
  const named: Record<number, string> = { 3006: 'SWEREF99 TM', 3067: 'ETRS-TM35FIN', 2056: 'LV95', 27700: 'British National Grid' }
  return named[epsg] ?? `EPSG:${epsg}`
}

export type FitQuality = 'good' | 'rough' | 'poor'

/**
 * How good a hand placement is, from how far off the points are on the map itself: within a millimetre
 * is good (4 m at 1:4 000, 15 m at 1:15 000), within three is rough, more is usually a mis-click.
 */
export function fitQuality(rmsMetres: number, scale: number): FitQuality {
  const mm = (rmsMetres * 1000) / scale
  return mm <= 1 ? 'good' : mm <= 3 ? 'rough' : 'poor'
}

/** The good-fit limit in metres on the ground, for the help text. */
export const goodFitMetres = (scale: number) => scale / 1000

/** The scale the points say the map is at, when it is more than 3 % off the given one; else null. */
export function fittedScale(fitScale: number, givenScale: number): number | null {
  if (Math.abs(fitScale - 1) <= 0.03) return null
  const fitted = givenScale * fitScale
  // Round to two significant figures, as scales are written (7 500, 15 000).
  const step = 10 ** (Math.floor(Math.log10(fitted)) - 1)
  return Math.round(fitted / step) * step
}

export type FoundPlace = { name: string; lonLat: LonLat; bbox: [number, number, number, number] }

type NominatimResult = { display_name: string; lat: string; lon: string; boundingbox: [string, string, string, string] }

/**
 * Places matching a name, from OpenStreetMap's Nominatim. Its terms allow light use: one search at a
 * time when asked (no search as you type), with the credit shown.
 */
export async function searchPlaces(query: string, language: string, fetcher: typeof fetch = fetch): Promise<FoundPlace[]> {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&q=${encodeURIComponent(query)}`
  const response = await fetcher(url, { headers: { 'Accept-Language': language } })
  if (!response.ok) throw new Error(`Place search: HTTP ${response.status}`)
  const results = (await response.json()) as NominatimResult[]
  return results.map(r => {
    const [south, north, west, east] = r.boundingbox.map(Number) as [number, number, number, number]
    return { name: r.display_name, lonLat: [Number(r.lon), Number(r.lat)], bbox: [west, south, east, north] }
  })
}
