import { TILE_SIZE } from '@course-setter/core'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { type ClubMap, latestReady, useMapThumbnail } from '../lib/maps.ts'
import { VersionStatus, versionLabel } from '../pages/ClubMapsPage.tsx'

/**
 * A map as a card: a round picture of it, its name and its newest ready version. The name is the link
 * and covers the card; a version that is not ready yet (admins see it) may have links of its own above it.
 */
export function MapCard({ map, to }: { map: ClubMap; to: string }) {
  const { t } = useTranslation()
  const ready = latestReady(map)
  const newest = map.versions[0]
  const pending = newest && newest.status !== 'ready' ? newest : undefined
  return (
    <div className="relative flex items-center gap-3.5 rounded-xl border border-line bg-surface p-2.5 has-[a:hover]:border-brand-200">
      <MapThumb versionId={ready?.id} />
      <span className="flex min-w-0 flex-col gap-0.5">
        {ready ? (
          <Link to={to} className="font-bold text-ink no-underline after:absolute after:inset-0 after:content-[''] hover:text-ink">
            {map.name}
          </Link>
        ) : (
          <span className="font-bold text-ink">{map.name}</span>
        )}
        {ready && <span className="text-[13px] font-medium text-muted">{versionLabel(ready, t)}</span>}
        {pending && (
          <span className="relative">
            <VersionStatus version={pending} mapId={map.id} linkPrefix={to.slice(0, to.lastIndexOf('/') + 1)} />
          </span>
        )}
      </span>
    </div>
  )
}

const SIZE = 64

/** The middle of the map in a circle, from its coarsest tile; plain paper until it has loaded. */
export function MapThumb({ versionId }: { versionId: string | undefined }) {
  const thumb = useMapThumbnail(versionId)
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    if (!thumb.data) return setSrc(null)
    const url = URL.createObjectURL(thumb.data.image)
    setSrc(url)
    return () => URL.revokeObjectURL(url)
  }, [thumb.data])

  // Scale the map so its shorter side fills the circle, and centre it.
  const d = thumb.data
  const k = d ? SIZE / Math.min(d.widthPx, d.heightPx) : 1
  return (
    <span
      data-testid="map-thumb"
      className="paper relative block shrink-0 overflow-hidden rounded-full border border-line"
      style={{ width: SIZE, height: SIZE }}
    >
      {src && d && (
        <img
          src={src}
          alt=""
          className="absolute max-w-none"
          style={{
            width: TILE_SIZE * k,
            height: TILE_SIZE * k,
            left: -(d.widthPx * k - SIZE) / 2,
            top: -(d.heightPx * k - SIZE) / 2,
          }}
        />
      )}
    </span>
  )
}
