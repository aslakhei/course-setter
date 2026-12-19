import {
  fitPlacement,
  type LonLat,
  MIN_PLACEMENT_POINTS,
  type Placement,
  type Point,
  placedOutline,
  placementScale,
  versionPlacement,
} from '@course-setter/core'
import { type FormEvent, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import { BaseMap, type BaseView, type LonLatMarker, mercatorExtent, type PlacedOverlay } from '../components/BaseMap.tsx'
import { MapViewer, type Marker } from '../components/MapViewer.tsx'
import { Button, ErrorMessage, fieldClass, Loading } from '../components/ui.tsx'
import { type BasemapId, basemapFor } from '../lib/basemaps.ts'
import { formatScale } from '../lib/format.ts'
import {
  type MapVersionDetail,
  useClubPlacements,
  useMaps,
  useMapVersion,
  usePlaceVersion,
  useTilesUrl,
  useVersionLinks,
} from '../lib/maps.ts'
import { type FoundPlace, fitQuality, fittedScale, goodFitMetres, searchPlaces } from '../lib/places.ts'
import { addPoint } from './AlignPage.tsx'
import { useClubContext } from './ClubLayout.tsx'

/** A matched point: `from` on the map (frame metres), `to` on the background (longitude, latitude). */
type Pair = { id: number; from?: Point; to?: Point }
const complete = (p: Pair): p is Pair & { from: Point; to: Point } => Boolean(p.from && p.to)

/** The fit of the complete pairs, from two on; null before. */
export function fitOf(pairs: Pair[]) {
  const done = pairs.filter(complete)
  if (done.length < 2) return null
  try {
    return fitPlacement(done.map(p => ({ frame: p.from, lonLat: p.to as LonLat })))
  } catch {
    return null
  }
}

const centreOf = (points: LonLat[]): LonLat | null =>
  points.length ? [points.reduce((s, p) => s + p[0], 0) / points.length, points.reduce((s, p) => s + p[1], 0) / points.length] : null

/** /clubs/:clubId/maps/:mapId/place/:versionId: place a map version by matching points on a background map. */
export function PlacePage() {
  const { t } = useTranslation()
  const { mapId = '', versionId = '' } = useParams()
  const { club, isAdmin } = useClubContext()
  const maps = useMaps(club.id)
  const version = useMapVersion(versionId)
  const tilesUrl = useTilesUrl(version.data?.tilesPath)
  const links = useVersionLinks(mapId)
  const places = useClubPlacements(club.id)

  if (!isAdmin) return <PageMessage>{t('settings.adminsOnly')}</PageMessage>
  if (maps.isError || version.isError || tilesUrl.isError || links.isError || places.isError) {
    return <PageMessage>{t('common.error')}</PageMessage>
  }
  if (version.data === null || version.data?.status === 'uploading') {
    return (
      <PageMessage>
        {t('maps.notFound')} <Link to={`/clubs/${club.id}/maps`}>{t('maps.backToMaps')}</Link>
      </PageMessage>
    )
  }
  const v = version.data
  if (!v?.tiles || !tilesUrl.data || !links.data || !places.data || !maps.data) return <Loading label={t('common.loading')} />
  const mapName = maps.data.find(m => m.id === mapId)?.name ?? ''
  const current = versionPlacement(links.data, v.id)
  // Where to start: where the version is now, else the club's other maps, else the start view.
  const others = [...places.data.values()].filter(p => p.mapId !== mapId).flatMap(p => p.outline)
  const start = current && v.tiles ? placedOutline(current, v.tiles.extent) : others
  return (
    <Placing
      key={v.id}
      clubId={club.id}
      mapId={mapId}
      mapName={mapName}
      version={v}
      tilesUrl={tilesUrl.data}
      start={start}
      existing={v.placement}
    />
  )
}

function Placing({
  clubId,
  mapId,
  mapName,
  version,
  tilesUrl,
  start,
  existing,
}: {
  clubId: string
  mapId: string
  mapName: string
  version: MapVersionDetail
  tilesUrl: string
  start: LonLat[]
  existing: Placement | null
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const save = usePlaceVersion(clubId)
  const grid = version.tiles
  const scale = version.scale ?? 15000
  // Placing again starts from the points of the last time.
  const [pairs, setPairs] = useState<Pair[]>(() => (existing?.points ?? []).map((p, i) => ({ id: i + 1, from: p.frame, to: p.lonLat })))
  const [basemap, setBasemap] = useState<BasemapId>(() => basemapFor(centreOf(start)))
  const [overlay, setOverlay] = useState(false)
  const [goTo, setGoTo] = useState<{ key: string; extent: [number, number, number, number] } | null>(null)

  const fit = useMemo(() => fitOf(pairs), [pairs])
  const done = pairs.filter(complete).length
  const view = useMemo<BaseView>(() => ({ key: version.id, points: start }), [version.id, start])

  const mapMarkers = useMemo<Marker[]>(
    () => pairs.flatMap((p, i) => (p.from ? [{ id: `f${p.id}`, point: p.from, label: String(i + 1), active: !p.to }] : [])),
    [pairs],
  )
  const groundMarkers = useMemo<LonLatMarker[]>(
    () => pairs.flatMap((p, i) => (p.to ? [{ id: `t${p.id}`, lonLat: p.to as LonLat, label: String(i + 1), active: !p.from }] : [])),
    [pairs],
  )
  const overlayProps = useMemo<PlacedOverlay | null>(
    () => (overlay && fit && grid ? { versionId: version.id, grid, tilesUrl, placement: fit, opacity: 0.6 } : null),
    [overlay, fit, grid, version.id, tilesUrl],
  )
  if (!grid) return null

  const back = `/clubs/${clubId}/maps/${mapId}?version=${version.id}`
  const waiting = pairs.find(p => !complete(p))
  const quality = fit && done >= MIN_PLACEMENT_POINTS ? fitQuality(fit.rms, scale) : null
  const otherScale = fit && done >= MIN_PLACEMENT_POINTS ? fittedScale(placementScale(fit), scale) : null
  const residual = (i: number) => fit?.residuals[pairs.slice(0, i).filter(complete).length] ?? 0

  const onSave = () => {
    if (!fit || done < MIN_PLACEMENT_POINTS) return
    save.mutate({ versionId: version.id, placement: fit }, { onSuccess: () => navigate(back) })
  }
  const onRemove = () => {
    if (!window.confirm(t('place.removeConfirm'))) return
    save.mutate({ versionId: version.id, placement: null }, { onSuccess: () => navigate(back) })
  }

  return (
    <main className="mx-auto flex max-w-[1600px] flex-col gap-3 px-5 pt-3 pb-5">
      <nav aria-label={t('place.breadcrumb')} className="flex gap-2 text-[13px] font-semibold text-muted">
        <Link to={`/clubs/${clubId}/maps`} className="no-underline">
          {t('club.tabs.maps')}
        </Link>
        <span aria-hidden="true">/</span>
        <Link to={back} className="no-underline">
          {mapName}
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{t('place.crumb')}</span>
      </nav>
      <div className="flex flex-col gap-1">
        <h2 className="m-0 text-xl font-extrabold text-ink">{t('place.heading', { name: mapName })}</h2>
        <p className="m-0 max-w-3xl text-body">{t('place.help')}</p>
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_300px]">
        <section aria-labelledby="place-own" className="flex flex-col gap-1.5">
          <h3 id="place-own" className="m-0 text-[14px] font-bold text-ink">
            {t('place.yourMap')}
          </h3>
          <div className="h-[calc(100vh-20rem)] min-h-[360px]">
            <MapViewer
              versionId={version.id}
              grid={grid}
              tilesUrl={tilesUrl}
              scale={scale}
              tools="none"
              markers={mapMarkers}
              onPick={point => setPairs(ps => addPoint(ps, 'from', point))}
            />
          </div>
        </section>
        <section aria-labelledby="place-ground" className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="place-ground" className="m-0 text-[14px] font-bold text-ink">
              {t('place.background')}
            </h3>
            <PlaceSearch
              onFound={place =>
                setGoTo({ key: place.name, extent: mercatorExtent([place.bbox.slice(0, 2), place.bbox.slice(2)] as LonLat[]) })
              }
            />
          </div>
          <div className="h-[calc(100vh-20rem)] min-h-[360px]">
            <BaseMap
              label={t('place.backgroundLabel')}
              testId="base-map"
              basemap={basemap}
              onBasemapChange={setBasemap}
              view={view}
              goTo={goTo}
              markers={groundMarkers}
              overlay={overlayProps}
              onPick={lonLat => setPairs(ps => addPoint(ps, 'to', lonLat))}
            />
          </div>
        </section>

        <aside aria-labelledby="place-points" className="flex flex-col gap-3 rounded-lg border border-line bg-surface p-3.5">
          <h3 id="place-points" className="m-0 text-[15px] font-extrabold text-ink">
            {t('place.points')}
          </h3>
          <p role="status" className="m-0 rounded-md bg-subtle px-3 py-2 text-[13px] font-semibold text-ink">
            {waiting
              ? waiting.from
                ? t('place.clickGround', { number: pairs.indexOf(waiting) + 1 })
                : t('place.clickMap', { number: pairs.indexOf(waiting) + 1 })
              : done < MIN_PLACEMENT_POINTS
                ? t('place.more', { count: MIN_PLACEMENT_POINTS - done })
                : t('place.enough')}
          </p>
          {pairs.length > 0 && (
            <ol className="m-0 flex list-none flex-col p-0">
              {pairs.map((pair, i) => (
                <li key={pair.id} className="flex items-center gap-2 border-b border-line-soft py-1.5 text-[13px]">
                  <span className="font-semibold text-ink">{t('place.point', { number: i + 1 })}</span>
                  <span className="grow text-muted">
                    {!complete(pair)
                      ? pair.from
                        ? t('place.waitingGround')
                        : t('place.waitingMap')
                      : done >= MIN_PLACEMENT_POINTS
                        ? t('place.off', { distance: residual(i).toFixed(1) })
                        : ''}
                  </span>
                  <Button
                    size="sm"
                    variant="danger"
                    aria-label={t('place.remove', { number: i + 1 })}
                    onClick={() => setPairs(ps => ps.filter((_, j) => j !== i))}
                  >
                    {t('place.removeShort')}
                  </Button>
                </li>
              ))}
            </ol>
          )}
          {fit && quality && (
            <div className="flex flex-col gap-1" data-testid="place-fit">
              <span className="flex items-center gap-2">
                <strong className="text-lg text-ink">{t('place.rms', { distance: fit.rms.toFixed(1) })}</strong>
                <span
                  className={`rounded-full px-2 py-0.5 text-[12px] font-bold ${quality === 'good' ? 'border border-success bg-surface text-success' : quality === 'rough' ? 'bg-subtle text-ink' : 'bg-danger-soft text-danger'}`}
                >
                  {t(`place.quality.${quality}`)}
                </span>
              </span>
              <span className="text-[12px] text-muted">
                {t('place.rmsHelp', { limit: goodFitMetres(scale).toFixed(0), scale: formatScale(scale) })}
              </span>
            </div>
          )}
          {otherScale !== null && (
            <p role="alert" className="m-0 rounded-md bg-danger-soft px-3 py-2 text-[13px] text-danger">
              {t('place.scaleOff', { fitted: formatScale(otherScale), given: formatScale(scale) })}
            </p>
          )}
          <label className="flex items-center gap-2 text-[13px] font-semibold text-ink">
            <input type="checkbox" checked={overlay} disabled={!fit} onChange={e => setOverlay(e.target.checked)} />
            {t('place.overlay')}
          </label>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={onSave} disabled={!fit || done < MIN_PLACEMENT_POINTS || save.isPending}>
              {t('place.save')}
            </Button>
            <Button onClick={() => setPairs([])} disabled={pairs.length === 0}>
              {t('place.clear')}
            </Button>
            <Link to={back} className="self-center text-[13px]">
              {t('place.cancel')}
            </Link>
          </div>
          {existing && (
            <Button variant="danger" size="sm" className="self-start" onClick={onRemove} disabled={save.isPending}>
              {t('place.removePlacement')}
            </Button>
          )}
          {save.isError && <ErrorMessage>{t('common.error')}</ErrorMessage>}
        </aside>
      </div>
    </main>
  )
}

/** Find a place by name (OpenStreetMap's Nominatim), one search at a time. */
function PlaceSearch({ onFound }: { onFound: (place: FoundPlace) => void }) {
  const { t, i18n } = useTranslation()
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<FoundPlace[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!query.trim() || busy) return
    setBusy(true)
    setFailed(false)
    try {
      const found = await searchPlaces(query.trim(), i18n.language)
      setResults(found)
      if (found.length === 1 && found[0]) {
        onFound(found[0])
        setResults(null)
      }
    } catch {
      setFailed(true)
    } finally {
      // At most one search a second, as Nominatim's terms ask.
      setTimeout(() => setBusy(false), 1000)
    }
  }

  return (
    <search className="relative">
      <form onSubmit={submit} className="flex items-center gap-1.5">
        <label htmlFor="place-search" className="sr-only">
          {t('place.search')}
        </label>
        <input
          id="place-search"
          type="search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder={t('place.searchPlaceholder')}
          className={`${fieldClass} h-8 w-52`}
        />
        <Button size="sm" type="submit" disabled={busy || !query.trim()}>
          {t('place.find')}
        </Button>
      </form>
      {(results !== null || failed) && (
        <div className="absolute top-full right-0 z-10 mt-1 w-80 rounded-md border border-line bg-surface p-1.5 shadow-lg">
          {failed ? (
            <p className="m-1.5 text-[13px] text-danger">{t('place.searchFailed')}</p>
          ) : results?.length === 0 ? (
            <p className="m-1.5 text-[13px] text-muted">{t('place.noPlaces')}</p>
          ) : (
            <ul aria-label={t('place.results')} className="m-0 flex list-none flex-col p-0">
              {results?.map(r => (
                <li key={`${r.lonLat[0]},${r.lonLat[1]}`}>
                  <button
                    type="button"
                    className="w-full rounded px-2 py-1.5 text-left text-[13px] text-ink hover:bg-subtle"
                    onClick={() => {
                      onFound(r)
                      setResults(null)
                    }}
                  >
                    {r.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="m-1.5 text-[11px] text-muted">{t('place.searchCredit')}</p>
        </div>
      )}
    </search>
  )
}

function PageMessage({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto max-w-[1200px] px-5 py-6">{children}</main>
}
