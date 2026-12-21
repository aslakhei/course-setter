// A background map (Kartverket topo or OpenStreetMap, in Web Mercator) with the club's maps on it:
// outlines, numbered markers, and one map version's own tiles laid over it through its placement.
// The credit line the tile service asks for is always shown.
import 'ol/ol.css'
import {
  type TileGrid as CoreTileGrid,
  type Point as FramePoint,
  frameToLonLat,
  type LonLat,
  lonLatToFrame,
  type Placement,
} from '@course-setter/core'
import { defaults as defaultControls } from 'ol/control.js'
import { boundingExtent } from 'ol/extent.js'
import Feature from 'ol/Feature.js'
import { Point, Polygon } from 'ol/geom.js'
import TileLayer from 'ol/layer/Tile.js'
import VectorLayer from 'ol/layer/Vector.js'
import OlMap from 'ol/Map.js'
import { addCoordinateTransforms, fromLonLat, get as getProjection, toLonLat } from 'ol/proj.js'
import VectorSource from 'ol/source/Vector.js'
import XYZ from 'ol/source/XYZ.js'
import { Circle, Fill, Stroke, Style, Text } from 'ol/style.js'
import View from 'ol/View.js'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { BASEMAP_IDS, BASEMAPS, type BasemapId, START_VIEW } from '../lib/basemaps.ts'
import { MAP_BLUE, MAP_LABEL_GROUND, MAP_OUTLINE, MAP_OUTLINE_FILL, MAP_OUTLINE_FILL_SELECTED, WHITE } from '../lib/printColours.ts'
import { projectionFor, tileSource } from './MapViewer.tsx'

export type LonLatMarker = { id: string; lonLat: LonLat; label: string; active?: boolean }
export type Outline = { id: string; name: string; ring: LonLat[]; selected?: boolean }
/** A map version's own tiles over the background, where `placement` puts them. */
export type PlacedOverlay = { versionId: string; grid: CoreTileGrid; tilesUrl: string; placement: Placement; opacity: number }
/** What to show when the map opens or `key` changes: these points, or the start view. */
export type BaseView = { key: string; points: LonLat[]; maxZoom?: number }

const markerStyle = (label: string, active: boolean) =>
  new Style({
    image: new Circle({
      radius: 9,
      fill: new Fill({ color: active ? MAP_BLUE : MAP_LABEL_GROUND }),
      stroke: new Stroke({ color: MAP_BLUE, width: 2 }),
    }),
    text: new Text({ text: label, font: '600 11px sans-serif', fill: new Fill({ color: active ? WHITE : MAP_BLUE }) }),
  })

const outlineStyle = (name: string, selected: boolean, labels: boolean) =>
  new Style({
    stroke: new Stroke({ color: MAP_OUTLINE, width: selected ? 4 : 2.5 }),
    fill: new Fill({ color: selected ? MAP_OUTLINE_FILL_SELECTED : MAP_OUTLINE_FILL }),
    text: labels
      ? new Text({
          text: name,
          font: '700 13px "Manrope Variable", ui-sans-serif, system-ui, sans-serif',
          fill: new Fill({ color: MAP_OUTLINE }),
          backgroundFill: new Fill({ color: WHITE }),
          backgroundStroke: new Stroke({ color: MAP_OUTLINE, width: selected ? 2 : 1 }),
          padding: [3, 7, 3, 7],
          overflow: true,
        })
      : undefined,
  })

type Props = {
  /** For tests and screen readers: what the map shows. */
  label: string
  testId?: string
  basemap: BasemapId
  /** Shows the switch between backgrounds when given. */
  onBasemapChange?: (id: BasemapId) => void
  view: BaseView
  markers?: LonLatMarker[]
  outlines?: Outline[]
  /** Names on the outlines (off in small maps). */
  outlineLabels?: boolean
  onPick?: (lonLat: LonLat) => void
  onOutlineClick?: (id: string) => void
  overlay?: PlacedOverlay | null
  /** No zoom buttons, no panning: a small map that only shows where something is. */
  still?: boolean
  /** Set by the parent to move the view, e.g. to a found place. */
  goTo?: { key: string; extent: [number, number, number, number] } | null
}

export function BaseMap({
  label,
  testId,
  basemap,
  onBasemapChange,
  view,
  markers,
  outlines,
  outlineLabels = true,
  onPick,
  onOutlineClick,
  overlay,
  still = false,
  goTo,
}: Props) {
  const { t } = useTranslation()
  const target = useRef<HTMLDivElement>(null)
  const mapRef = useRef<OlMap | null>(null)
  const background = useRef(new TileLayer())
  const overlayLayer = useRef(new TileLayer({ zIndex: 1 }))
  const outlineSource = useRef(new VectorSource())
  const markerSource = useRef(new VectorSource())
  const pickRef = useRef(onPick)
  pickRef.current = onPick
  const outlineClickRef = useRef(onOutlineClick)
  outlineClickRef.current = onOutlineClick
  const viewRef = useRef(view)
  viewRef.current = view

  useEffect(() => {
    if (!target.current) return
    const map = new OlMap({
      target: target.current,
      layers: [
        background.current,
        overlayLayer.current,
        new VectorLayer({ source: outlineSource.current, zIndex: 2 }),
        new VectorLayer({ source: markerSource.current, zIndex: 3 }),
      ],
      view: new View({ center: fromLonLat(START_VIEW.centre), zoom: START_VIEW.zoom, maxZoom: 19 }),
      controls: still ? [] : defaultControls({ rotate: false, attribution: false }),
      interactions: still ? [] : undefined,
    })
    map.on('singleclick', e => {
      const hit = map.forEachFeatureAtPixel(e.pixel, f => (outlineSource.current.hasFeature(f as Feature) ? f : undefined))
      if (hit && outlineClickRef.current) return outlineClickRef.current(String(hit.getId()))
      pickRef.current?.(toLonLat(e.coordinate) as LonLat)
    })
    map.on('pointermove', e => {
      if (!outlineClickRef.current) return
      const over = map.hasFeatureAtPixel(e.pixel, { layerFilter: l => l.getSource() === outlineSource.current })
      const element = map.getTargetElement()
      if (element) element.style.cursor = over ? 'pointer' : ''
    })
    mapRef.current = map
    return () => {
      map.setTarget(undefined)
      mapRef.current = null
    }
  }, [still])

  // The background.
  useEffect(() => {
    const b = BASEMAPS[basemap]
    background.current.setSource(new XYZ({ url: b.url, maxZoom: b.maxZoom, crossOrigin: 'anonymous' }))
  }, [basemap])

  // Where to look: fitted to the points when the key changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new key moves the view.
  useEffect(() => {
    const map = mapRef.current
    const { points, maxZoom = 16 } = viewRef.current
    if (!map) return
    if (points.length === 0) {
      map.getView().setCenter(fromLonLat(START_VIEW.centre))
      map.getView().setZoom(START_VIEW.zoom)
      return
    }
    const pad = still ? 22 : 32
    map.getView().fit(boundingExtent(points.map(p => fromLonLat(p))), { padding: [pad, pad, pad, pad], maxZoom })
  }, [view.key, still])

  useEffect(() => {
    if (goTo && mapRef.current) mapRef.current.getView().fit(goTo.extent, { padding: [24, 24, 24, 24], maxZoom: 16, duration: 250 })
  }, [goTo])

  useEffect(() => {
    outlineSource.current.clear()
    for (const o of outlines ?? []) {
      const feature = new Feature(new Polygon([o.ring.map(p => fromLonLat(p))]))
      feature.setId(o.id)
      feature.setStyle(outlineStyle(o.name, o.selected ?? false, outlineLabels))
      outlineSource.current.addFeature(feature)
    }
  }, [outlines, outlineLabels])

  useEffect(() => {
    markerSource.current.clear()
    for (const m of markers ?? []) {
      const feature = new Feature(new Point(fromLonLat(m.lonLat)))
      feature.setId(m.id)
      feature.setStyle(markerStyle(m.label, m.active ?? false))
      markerSource.current.addFeature(feature)
    }
  }, [markers])

  // The map version's tiles, reprojected from its frame through the placement.
  useEffect(() => {
    if (!overlay) {
      overlayLayer.current.setSource(null)
      return
    }
    const frame = projectionFor(overlay.versionId, overlay.grid)
    const mercator = getProjection('EPSG:3857')
    if (!mercator) return
    const toEarth = frameToLonLat(overlay.placement)
    const fromEarth = lonLatToFrame(overlay.placement)
    addCoordinateTransforms(
      frame,
      mercator,
      c => fromLonLat(toEarth(c as FramePoint)),
      c => fromEarth(toLonLat(c) as LonLat),
    )
    overlayLayer.current.setSource(tileSource(overlay.grid, overlay.tilesUrl, frame))
  }, [overlay?.versionId, overlay?.grid, overlay?.tilesUrl, overlay?.placement, overlay])

  useEffect(() => {
    overlayLayer.current.setOpacity(overlay?.opacity ?? 0.6)
  }, [overlay?.opacity])

  const credit = BASEMAPS[basemap].credit
  return (
    <div className="relative h-full overflow-hidden rounded-md border border-line bg-canvas">
      {/* A map that only shows is a picture; one to click on is a region (OpenLayers puts focusable parts in it). */}
      {still ? (
        <div ref={target} role="img" aria-label={label} data-testid={testId} className="absolute inset-0" />
      ) : (
        <section ref={target} aria-label={label} data-testid={testId} className="absolute inset-0" />
      )}
      {onBasemapChange && !still && (
        <fieldset className="absolute top-2 right-2 m-0 flex gap-0.5 rounded-md border-0 bg-surface p-0.5 shadow-sm">
          <legend className="sr-only">{t('basemap.legend')}</legend>
          {BASEMAP_IDS.map(id => (
            <button
              key={id}
              type="button"
              aria-pressed={id === basemap}
              onClick={() => onBasemapChange(id)}
              className={`h-8 rounded px-2.5 text-[13px] font-semibold ${id === basemap ? 'bg-brand-600 text-on-brand' : 'text-body hover:bg-subtle'}`}
            >
              {t(`basemap.${id}`)}
            </button>
          ))}
        </fieldset>
      )}
      <span className="absolute right-0 bottom-0 rounded-tl bg-surface/90 px-1.5 py-0.5 text-[11px] text-body">
        ©{' '}
        <a href={credit.href} target="_blank" rel="noreferrer" className="text-body">
          {credit.name}
        </a>
        {credit.contributors ? ` ${t('basemap.contributors')}` : ''}
      </span>
    </div>
  )
}

/** The extent of a version's map frame on the earth, as Web Mercator coordinates: for `goTo`. */
export function mercatorExtent(points: LonLat[]): [number, number, number, number] {
  return boundingExtent(points.map(p => fromLonLat(p))) as [number, number, number, number]
}
