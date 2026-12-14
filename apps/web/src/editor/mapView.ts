import type { Point } from '@course-setter/core'
import type OlMap from 'ol/Map.js'
import type { RefObject } from 'react'

/** Where the map is looked at. The editor keeps it, so every mode shows the same spot. */
export type MapView = { center: Point; resolution: number }

/**
 * Starts a new map at the kept view, if there is one, and keeps the view as the map moves. The view is
 * also written on the map's element (`data-view`), for tests. Returns whether a kept view was used.
 */
export function followView(map: OlMap, kept: RefObject<MapView | null>, element: HTMLElement): boolean {
  const view = map.getView()
  const start = kept.current
  if (start) {
    view.setCenter(start.center)
    view.setResolution(start.resolution)
  }
  map.on('moveend', () => {
    const center = view.getCenter()
    const resolution = view.getResolution()
    if (!center || resolution === undefined) return
    kept.current = { center: [center[0] ?? 0, center[1] ?? 0], resolution }
    element.dataset.view = `${Math.round(center[0] ?? 0)},${Math.round(center[1] ?? 0)},${resolution.toPrecision(6)}`
  })
  return start !== null
}

/** A view change asked for from outside the map (keys, buttons); `id` counts them, so each one acts once. */
export type ViewRequest = { id: number; view: 'in' | 'out' | 'fit' }

/** One step in or out, smoothly. */
export function zoomStep(map: OlMap, by: 1 | -1) {
  const view = map.getView()
  const zoom = view.getZoom()
  if (zoom !== undefined) view.animate({ zoom: zoom + by, duration: 150 })
}
