import { describe, expect, it } from 'vitest'
import { apply, type Georef, type Point } from '../similarity.ts'
import { crsConverter, crsDefinition, isKnownCrs, type LonLat, utmEpsgFor } from './crs.ts'
import {
  fitPlacement,
  frameToLonLat,
  lonLatToFrame,
  type PlacedVersion,
  type Placement,
  placedOutline,
  placementFromGeoref,
  placementScale,
  versionPlacement,
} from './placement.ts'

const near = (p: number[], q: number[], tolerance: number) =>
  expect(Math.hypot((p[0] ?? 0) - (q[0] ?? 0), (p[1] ?? 0) - (q[1] ?? 0))).toBeLessThan(tolerance)

describe('crs', () => {
  it('knows the grids orienteering maps are drawn in', () => {
    for (const epsg of [32632, 32733, 25832, 25833, 5110, 5122, 3006, 3011, 3067, 2056, 27700]) expect(isKnownCrs(epsg)).toBe(true)
    for (const epsg of [4326, 3857, 9999, 0, 31467]) expect(crsDefinition(epsg)).toBeNull()
    expect(isKnownCrs(null)).toBe(false)
  })

  it('goes from a grid to longitude and latitude and back', () => {
    for (const [epsg, lonLat] of [
      [32632, [10.4, 63.4]],
      [25833, [15.1, 59.3]],
      [5110, [10.7, 59.9]],
      [3006, [18.06, 59.33]],
      [3067, [24.94, 60.17]],
      [2056, [7.45, 46.95]],
      [27700, [-1.5, 53.8]],
    ] as [number, LonLat][]) {
      const c = crsConverter(epsg)
      const back = c.toLonLat(c.fromLonLat(lonLat))
      expect(back[0]).toBeCloseTo(lonLat[0], 7)
      expect(back[1]).toBeCloseTo(lonLat[1], 7)
    }
  })

  it('puts the origin of a Norwegian NTM zone where EPSG defines it', () => {
    // NTM zone 10: central meridian 10.5°, latitude of origin 58°, false easting 100 km, northing 1000 km.
    near(crsConverter(5110).fromLonLat([10.5, 58]), [100_000, 1_000_000], 0.01)
  })

  it('puts SWEREF99 TM and ETRS-TM35FIN on the UTM zones they use', () => {
    near(crsConverter(3006).fromLonLat([15, 60]), crsConverter(32633).fromLonLat([15, 60]), 0.01)
    near(crsConverter(3067).fromLonLat([25, 62]), crsConverter(32635).fromLonLat([25, 62]), 0.01)
  })

  it('picks the UTM zone of a point', () => {
    expect(utmEpsgFor([10.4, 63.4])).toBe(32632)
    expect(utmEpsgFor([18.06, 59.33])).toBe(32634)
    expect(utmEpsgFor([-58.4, -34.6])).toBe(32721)
    expect(utmEpsgFor([180, 0])).toBe(32660)
  })
})

const georef: Georef = { epsg: 32632, easting: 563_000, northing: 7_032_000, grivationDeg: 1.76, ocadGridId: 2032 }

describe('placementFromGeoref', () => {
  it('places an OCAD map by its own coordinates, turned by the grivation', () => {
    const p = placementFromGeoref(georef)
    expect(p).toMatchObject({ epsg: 32632, method: 'georef', rms: null })
    if (!p) return
    // The frame origin is the georeferenced origin; map north is turned 1.76° from grid north.
    near(apply(p.transform, [0, 0]), [563_000, 7_032_000], 1e-6)
    const [e, n] = apply(p.transform, [0, 1000])
    expect((Math.atan2(e - 563_000, n - 7_032_000) * 180) / Math.PI).toBeCloseTo(1.76, 6)
    expect(placementScale(p)).toBeCloseTo(1, 12)
  })

  it('leaves out files without coordinates or in a grid the app does not know', () => {
    expect(placementFromGeoref(null)).toBeNull()
    expect(placementFromGeoref({ ...georef, epsg: null })).toBeNull()
    expect(placementFromGeoref({ ...georef, epsg: 31467 })).toBeNull()
  })
})

// A map placed somewhere near Trondheim, turned and a bit off in scale, to fit by hand.
const truth: Placement = {
  epsg: 32632,
  transform: { a: Math.cos(0.05) * 1.02, b: Math.sin(0.05) * 1.02, tx: 570_000, ty: 7_030_000 },
  method: 'points',
  rms: 0,
}
const framePoints: Point[] = [
  [0, 0],
  [1200, 100],
  [900, 1500],
  [-300, 1100],
]

describe('fitPlacement', () => {
  it('finds the placement back from matched points, in the UTM zone of the points', () => {
    const toLonLat = frameToLonLat(truth)
    const fit = fitPlacement(framePoints.map(frame => ({ frame, lonLat: toLonLat(frame) })))
    expect(fit.epsg).toBe(32632)
    expect(fit.rms).toBeLessThan(0.001)
    expect(placementScale(fit)).toBeCloseTo(1.02, 6)
    near(
      frameToLonLat(fit)([600, 700]).map(d => d * 111_000),
      toLonLat([600, 700]).map(d => d * 111_000),
      0.01,
    )
  })

  it('tells how far off the points are', () => {
    const toLonLat = frameToLonLat(truth)
    const points = framePoints.map(frame => ({ frame, lonLat: toLonLat(frame) }))
    // Move one point 10 m east on the ground.
    const [e, n] = apply(truth.transform, framePoints[2] as Point)
    points[2] = { frame: framePoints[2] as Point, lonLat: crsConverter(32632).toLonLat([e + 10, n]) }
    const fit = fitPlacement(points)
    expect(fit.rms).toBeGreaterThan(3)
    expect(fit.rms).toBeLessThan(10)
    expect(fit.residuals.indexOf(Math.max(...fit.residuals))).toBe(2)
  })

  it('needs two points at least', () => {
    expect(() => fitPlacement([{ frame: [0, 0], lonLat: [10, 63] }])).toThrow()
  })
})

describe('frameToLonLat and lonLatToFrame', () => {
  it('are each other’s inverse', () => {
    const back = lonLatToFrame(truth)(frameToLonLat(truth)([432, -876]))
    near(back, [432, -876], 1e-6)
  })

  it('gives the corners of the map', () => {
    const outline = placedOutline(truth, { minX: 0, minY: 0, maxX: 1000, maxY: 1000 })
    expect(outline).toHaveLength(4)
    near(outline[0] ?? [], frameToLonLat(truth)([0, 0]), 1e-12)
    near(outline[2] ?? [], frameToLonLat(truth)([1000, 1000]), 1e-12)
  })
})

describe('versionPlacement', () => {
  // v2 is v1 shifted 100 m east and 50 m south; v3 is not lined up yet.
  const shift = { a: 1, b: 0, tx: 100, ty: -50 }
  const versions: PlacedVersion[] = [
    { id: 'v1', version: 1, previousVersionId: null, transform: null, placement: null, georef },
    { id: 'v2', version: 2, previousVersionId: 'v1', transform: shift, placement: null, georef: null },
    { id: 'v3', version: 3, previousVersionId: 'v2', transform: null, placement: null, georef: null },
  ]
  const same = (a: Placement | null, pa: Point, b: Placement | null, pb: Point) => {
    expect(a && b).toBeTruthy()
    if (!a || !b) return
    near(
      frameToLonLat(a)(pa).map(d => d * 111_000),
      frameToLonLat(b)(pb).map(d => d * 111_000),
      0.001,
    )
  }

  it('carries a placement forward to a version lined up with a placed one', () => {
    // A point at (0, 0) on v1 is at (100, -50) on v2.
    same(versionPlacement(versions, 'v2'), [100, -50], versionPlacement(versions, 'v1'), [0, 0])
  })

  it('carries a hand placement back to the versions before', () => {
    const byHand = versions.map(v => (v.id === 'v2' ? { ...v, placement: truth } : { ...v, georef: null }))
    same(versionPlacement(byHand, 'v1'), [0, 0], truth, [100, -50])
    expect(versionPlacement(byHand, 'v1')?.method).toBe('points')
  })

  it('lets a hand placement win over the file’s coordinates', () => {
    const corrected = versions.map(v => (v.id === 'v1' ? { ...v, placement: truth } : v))
    expect(versionPlacement(corrected, 'v1')).toBe(truth)
  })

  it('leaves a version that is not lined up unplaced', () => {
    expect(versionPlacement(versions, 'v3')).toBeNull()
    expect(versionPlacement(versions, 'nope')).toBeNull()
  })
})
