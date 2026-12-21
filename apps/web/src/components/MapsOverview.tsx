// The club's maps on a background map: every placed map as an outline with its name, a card for the one
// picked (click an outline or a name), and the maps not placed yet, which admins can place. Only the
// club's own maps are here: the database never gives other clubs' maps.
import type { LonLat } from '@course-setter/core'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { type BasemapId, basemapFor } from '../lib/basemaps.ts'
import { formatScale } from '../lib/format.ts'
import { type ClubMap, latestReady, type MapPlace } from '../lib/maps.ts'
import { gridName } from '../lib/places.ts'
import { BaseMap, type BaseView, mercatorExtent, type Outline } from './BaseMap.tsx'
import { versionLabel } from './MapCard.tsx'

type Props = {
  maps: ClubMap[]
  places: Map<string, MapPlace>
  isAdmin: boolean
  /** The map picked, and how to pick another (kept in the address). */
  selected: string | null
  onSelect: (mapId: string | null) => void
}

const centreOf = (points: LonLat[]): LonLat | null =>
  points.length ? [points.reduce((s, p) => s + p[0], 0) / points.length, points.reduce((s, p) => s + p[1], 0) / points.length] : null

export function MapsOverview({ maps, places, isAdmin, selected, onSelect }: Props) {
  const { t } = useTranslation()
  const ready = maps.filter(m => latestReady(m))
  const placed = ready.filter(m => places.has(m.id))
  const unplaced = ready.filter(m => !places.has(m.id))
  const everything = useMemo(() => [...places.values()].flatMap(p => p.outline), [places])
  const [basemap, setBasemap] = useState<BasemapId>(() => basemapFor(centreOf(everything)))
  const picked = selected ? maps.find(m => m.id === selected && places.has(m.id)) : undefined
  const place = picked ? places.get(picked.id) : undefined
  const pickedVersion = picked ? latestReady(picked) : undefined

  const view = useMemo<BaseView>(() => ({ key: `all-${places.size}`, points: everything }), [places.size, everything])
  const goTo = useMemo(() => (place ? { key: place.mapId, extent: mercatorExtent(place.outline) } : null), [place])
  const outlines = useMemo<Outline[]>(
    () => placed.map(m => ({ id: m.id, name: m.name, ring: places.get(m.id)?.outline ?? [], selected: m.id === selected })),
    [placed, places, selected],
  )

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="relative h-[min(640px,calc(100vh-16rem))] min-h-[380px]">
        <BaseMap
          label={t('maps.overview.mapLabel', { count: placed.length })}
          testId="maps-overview"
          basemap={basemap}
          onBasemapChange={setBasemap}
          view={view}
          goTo={goTo}
          outlines={outlines}
          onOutlineClick={onSelect}
          onPick={() => onSelect(null)}
        />
        {picked && place && (
          <section
            aria-labelledby="picked-map"
            className="absolute bottom-7 left-3 flex w-[min(280px,calc(100%-24px))] flex-col gap-1.5 rounded-lg border border-line bg-surface p-3.5 shadow-lg"
          >
            <h3 id="picked-map" className="m-0 text-base font-extrabold text-ink">
              {picked.name}
            </h3>
            {pickedVersion && <span className="text-[13px] font-medium text-muted">{versionLabel(pickedVersion, t)}</span>}
            <span className="text-[12px] text-muted">
              {place.placement.method === 'georef'
                ? t('maps.overview.fromFile', { grid: gridName(place.placement.epsg) })
                : t('maps.overview.byHand')}
            </span>
            <span className="flex gap-2">
              <Link
                to={picked.id}
                className="rounded-md bg-brand-600 px-3 py-1.5 text-[13px] font-bold text-on-brand no-underline hover:text-on-brand"
              >
                {t('maps.overview.open', { name: picked.name })}
              </Link>
              <button
                type="button"
                onClick={() => onSelect(null)}
                className="rounded-md px-2 text-[13px] font-semibold text-body hover:bg-subtle"
              >
                {t('maps.overview.close')}
              </button>
            </span>
          </section>
        )}
      </div>

      <div className="flex flex-col gap-4">
        <section aria-labelledby="on-the-map" className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-3.5">
          <h3 id="on-the-map" className="m-0 text-[15px] font-extrabold text-ink">
            {t('maps.overview.placed')}
          </h3>
          {placed.length === 0 ? (
            <p className="m-0 text-[13px] text-muted">{t('maps.overview.nonePlaced')}</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
              {placed.map(m => (
                <li key={m.id}>
                  <button
                    type="button"
                    aria-pressed={m.id === selected}
                    onClick={() => onSelect(m.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left font-bold text-ink ${m.id === selected ? 'bg-subtle' : 'hover:bg-subtle'}`}
                  >
                    {m.name}
                    <span className="text-[13px] font-medium text-muted">
                      {latestReady(m)?.scale ? formatScale(latestReady(m)?.scale ?? 0) : ''}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {placed.length > 0 && <p className="m-0 text-[12px] text-muted">{t('maps.overview.placedHelp')}</p>}
        </section>

        {unplaced.length > 0 && (
          <section aria-labelledby="not-placed" className="flex flex-col gap-2.5 rounded-xl border border-line bg-surface p-3.5">
            <h3 id="not-placed" className="m-0 text-[15px] font-extrabold text-ink">
              {t('maps.overview.unplaced')}
            </h3>
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {unplaced.map(m => {
                const v = latestReady(m)
                return (
                  <li key={m.id} className="flex items-center gap-2.5">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <Link to={m.id} className="font-bold text-ink no-underline hover:text-ink">
                        {m.name}
                      </Link>
                      <span className="text-[12px] text-muted">{v ? versionLabel(v, t) : ''}</span>
                    </span>
                    {isAdmin && v && (
                      <Link
                        to={`${m.id}/place/${v.id}`}
                        aria-label={`${t('maps.location.place')}: ${m.name}`}
                        className="rounded-md border border-line px-2.5 py-1.5 text-[13px] font-bold text-ink no-underline hover:text-ink"
                      >
                        {t('maps.location.place')}
                      </Link>
                    )}
                  </li>
                )
              })}
            </ul>
            <p className="m-0 text-[12px] text-muted">{isAdmin ? t('maps.overview.unplacedHelpAdmin') : t('maps.overview.unplacedHelp')}</p>
          </section>
        )}
      </div>
    </div>
  )
}
