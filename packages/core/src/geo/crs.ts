// Projected coordinate systems the app can turn into longitude and latitude (WGS84), by EPSG code.
// OCAD stores a map's grid as an EPSG code; these are the grids orienteering maps are drawn in across
// Europe and beyond. A map in a grid not listed here is placed by hand (matching points on a background
// map), which needs none of this: hand placements are fitted in the WGS84 UTM zone of the map.
import proj4 from 'proj4'

/** Longitude and latitude in degrees, in that order (as proj4 and GeoJSON). */
export type LonLat = [number, number]

const GRS80 = '+ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs'
const utm = (zone: number, south: boolean, datum: string) => `+proj=utm +zone=${zone}${south ? ' +south' : ''} ${datum}`
const tmerc = (lon0: number, x0: number, y0: number, lat0 = 0) =>
  `+proj=tmerc +lat_0=${lat0} +lon_0=${lon0} +k=1 +x_0=${x0} +y_0=${y0} ${GRS80}`

/** SWEREF99 local zones (EPSG:3007–3018) by their central meridian. */
const SWEREF_LOCAL: Record<number, number> = {
  3007: 12,
  3008: 13.5,
  3009: 15,
  3010: 16.5,
  3011: 18,
  3012: 14.25,
  3013: 15.75,
  3014: 17.25,
  3015: 18.75,
  3016: 20.25,
  3017: 21.75,
  3018: 23.25,
}

const FIXED: Record<number, string> = {
  // SWEREF99 TM (Sweden) and ETRS-TM35FIN (Finland).
  3006: utm(33, false, GRS80),
  3067: utm(35, false, GRS80),
  // CH1903+ / LV95 (Switzerland).
  2056: '+proj=somerc +lat_0=46.9524055555556 +lon_0=7.43958333333333 +k_0=1 +x_0=2600000 +y_0=1200000 +ellps=bessel +towgs84=674.374,15.056,405.346,0,0,0,0 +units=m +no_defs',
  // OSGB 1936 / British National Grid.
  27700:
    '+proj=tmerc +lat_0=49 +lon_0=-2 +k=0.9996012717 +x_0=400000 +y_0=-100000 +ellps=airy +towgs84=446.448,-125.157,542.06,0.15,0.247,0.842,-20.489 +units=m +no_defs',
}

/** The proj4 definition of a projected grid, or null when the app does not know it. */
export function crsDefinition(epsg: number): string | null {
  if (!Number.isInteger(epsg)) return null
  // WGS 84 / UTM, north (326zz) and south (327zz).
  if (epsg >= 32601 && epsg <= 32660) return utm(epsg - 32600, false, '+datum=WGS84 +units=m +no_defs')
  if (epsg >= 32701 && epsg <= 32760) return utm(epsg - 32700, true, '+datum=WGS84 +units=m +no_defs')
  // ETRS89 / UTM zones 28–38 (most of Europe).
  if (epsg >= 25828 && epsg <= 25838) return utm(epsg - 25800, false, GRS80)
  // ETRS89 / NTM zones 5–30 (Norway).
  if (epsg >= 5105 && epsg <= 5130) return tmerc(epsg - 5100 + 0.5, 100000, 1000000, 58)
  if (epsg in SWEREF_LOCAL) return tmerc(SWEREF_LOCAL[epsg] ?? 0, 150000, 0)
  return FIXED[epsg] ?? null
}

export const isKnownCrs = (epsg: number | null | undefined): epsg is number => epsg != null && crsDefinition(epsg) !== null

/** The WGS84 UTM zone a point lies in, as an EPSG code (Norway's and Svalbard's exceptions left out). */
export function utmEpsgFor([lon, lat]: LonLat): number {
  const zone = Math.min(60, Math.max(1, Math.floor((lon + 180) / 6) + 1))
  return (lat < 0 ? 32700 : 32600) + zone
}

type Converter = { toLonLat: (p: [number, number]) => LonLat; fromLonLat: (p: LonLat) => [number, number] }
const converters = new Map<number, Converter>()

/** Converts between a known grid and longitude/latitude. Throws for a grid the app does not know. */
export function crsConverter(epsg: number): Converter {
  const cached = converters.get(epsg)
  if (cached) return cached
  const definition = crsDefinition(epsg)
  if (!definition) throw new RangeError(`Unknown coordinate system EPSG:${epsg}`)
  const c = proj4(definition, 'WGS84')
  const converter: Converter = {
    toLonLat: p => c.forward(p) as LonLat,
    fromLonLat: p => c.inverse(p) as [number, number],
  }
  converters.set(epsg, converter)
  return converter
}
