// Where a map version lies on the earth: a similarity from its map frame (ground metres) to a projected
// grid, which proj4 turns into longitude and latitude.
// - An OCAD file with georeferencing in a known grid is placed by its own coordinates.
// - Any other map is placed by an admin, who matches points on the map with points on a background map;
//   the fit is made in the WGS84 UTM zone of those points.
// A version with neither takes its place from a version it is lined up with (the links that carry events
// from one version to the next), so a new PDF version of a placed map is placed as soon as it is lined up.
import { transformBetween, type VersionLink } from '../course/move.ts'
import {
  apply,
  compose,
  fitSimilarity,
  frameToProjected,
  type Georef,
  inverse,
  type Point,
  type Similarity,
  scaleOf,
} from '../similarity.ts'
import type { Extent } from '../tiles.ts'
import { crsConverter, isKnownCrs, type LonLat, utmEpsgFor } from './crs.ts'

/** A point matched by hand: where it is on the map (frame metres) and on the background map. */
export type PlacementPoint = { frame: Point; lonLat: LonLat }

export type Placement = {
  /** The projected grid `transform` leads to. */
  epsg: number
  /** Map frame → projected coordinates. */
  transform: Similarity
  method: 'georef' | 'points'
  /** For a hand placement: root mean square distance of the matched points from the fit, in metres. */
  rms: number | null
  points?: PlacementPoint[]
}

/** The placement an OCAD file's own coordinates give, or null without them or in a grid the app does not know. */
export function placementFromGeoref(georef: Georef | null | undefined): Placement | null {
  if (!georef || !isKnownCrs(georef.epsg)) return null
  return {
    epsg: georef.epsg,
    transform: frameToProjected(georef),
    method: 'georef',
    rms: null,
  }
}

/** Fewest matched points a hand placement takes. */
export const MIN_PLACEMENT_POINTS = 3

/** Fits a hand placement to matched points (at least two; the app asks for three). */
export function fitPlacement(points: PlacementPoint[]): Placement & { rms: number; residuals: number[] } {
  if (points.length < 2) throw new RangeError('At least two points are needed')
  const n = points.length
  const centre: LonLat = [points.reduce((s, p) => s + p.lonLat[0], 0) / n, points.reduce((s, p) => s + p.lonLat[1], 0) / n]
  const epsg = utmEpsgFor(centre)
  const { fromLonLat } = crsConverter(epsg)
  const fit = fitSimilarity(points.map(p => ({ from: p.frame, to: fromLonLat(p.lonLat) })))
  return { epsg, transform: fit.transform, method: 'points', rms: fit.rms, points, residuals: fit.residuals }
}

/**
 * How much bigger the ground is than the map frame says (1 when the scale is right). A hand placement of
 * a PDF map given the wrong scale shows here: 2 means the map is really at twice the scale denominator.
 */
export const placementScale = (p: Placement) => scaleOf(p.transform)

export function frameToLonLat(p: Placement): (point: Point) => LonLat {
  const { toLonLat } = crsConverter(p.epsg)
  return point => toLonLat(apply(p.transform, point))
}

export function lonLatToFrame(p: Placement): (lonLat: LonLat) => Point {
  const { fromLonLat } = crsConverter(p.epsg)
  const back = inverse(p.transform)
  return lonLat => apply(back, fromLonLat(lonLat))
}

/** The corners of an extent on the earth, anticlockwise from the bottom left. */
export function placedOutline(p: Placement, extent: Extent): LonLat[] {
  const toLonLat = frameToLonLat(p)
  return (
    [
      [extent.minX, extent.minY],
      [extent.maxX, extent.minY],
      [extent.maxX, extent.maxY],
      [extent.minX, extent.maxY],
    ] as Point[]
  ).map(toLonLat)
}

/** What placing a version needs to know about it and the versions it is lined up with. */
export type PlacedVersion = VersionLink & {
  version: number
  /** Placed by hand (null: not). */
  placement: Placement | null
  georef: Georef | null
}

/** A version's own placement: by hand first (it corrects a file's coordinates), then from the file. */
export const ownPlacement = (v: Pick<PlacedVersion, 'placement' | 'georef'>): Placement | null =>
  v.placement ?? placementFromGeoref(v.georef)

/**
 * Where version `id` lies: its own placement, or that of the nearest version (by version number) it is
 * lined up with, carried over through the transforms between them. Null when none is placed.
 */
export function versionPlacement(versions: PlacedVersion[], id: string): Placement | null {
  const target = versions.find(v => v.id === id)
  if (!target) return null
  const own = ownPlacement(target)
  if (own) return own
  const placed = versions
    .filter(v => v.id !== id && ownPlacement(v))
    .sort((p, q) => Math.abs(p.version - target.version) - Math.abs(q.version - target.version))
  for (const v of placed) {
    const placement = ownPlacement(v) as Placement
    // v → target (v is older) or target → v (v is newer).
    const forward = transformBetween(versions, v.id, id)
    const backward = forward ? null : transformBetween(versions, id, v.id)
    const toV = forward ? inverse(forward) : backward
    if (!toV) continue
    return { epsg: placement.epsg, transform: compose(placement.transform, toV), method: placement.method, rms: placement.rms }
  }
  return null
}
