import { type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { MapIcon } from '../components/icons.tsx'
import { MapCard } from '../components/MapCard.tsx'
import { MapsOverview } from '../components/MapsOverview.tsx'
import { Button, EmptyState, ErrorMessage, fieldClass, fileInputClass, Loading, Panel, SectionHeading } from '../components/ui.tsx'
import { formatBytes } from '../lib/format.ts'
import { COMMON_SCALES, kindOf, MAX_UPLOAD_BYTES, nameFromFile, useClubPlacements, useMaps, useUploadMap } from '../lib/maps.ts'
import { useClubContext } from './ClubLayout.tsx'

export function ClubMapsPage() {
  const { isAdmin } = useClubContext()
  // List or map, and the map picked on the map: in the address, so a link can open the map view on a map.
  const [params, setParams] = useSearchParams()
  const onMap = params.get('view') === 'map'
  return (
    <main className="mx-auto flex max-w-[1200px] flex-wrap items-start gap-7 px-5 pt-7 pb-10">
      <MapsList
        onMap={onMap}
        selected={params.get('map')}
        show={(map, picked = null) => setParams(map ? { view: 'map', ...(picked ? { map: picked } : {}) } : {}, { replace: true })}
      />
      {isAdmin && <UploadPanel />}
    </main>
  )
}

function MapsList({
  onMap,
  selected,
  show,
}: {
  onMap: boolean
  selected: string | null
  show: (onMap: boolean, picked?: string | null) => void
}) {
  const { t } = useTranslation()
  const { club, isAdmin } = useClubContext()
  const maps = useMaps(club.id)
  const places = useClubPlacements(club.id)

  return (
    <section aria-labelledby="maps-heading" className={`flex min-w-0 flex-col gap-3.5 ${onMap ? 'flex-[1_1_100%]' : 'flex-[999_1_560px]'}`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <SectionHeading id="maps-heading" title={t('maps.heading')} {...(maps.data ? { count: maps.data.length } : {})} />
        {maps.data && maps.data.length > 0 && (
          <fieldset className="m-0 flex gap-0.5 rounded-lg border-0 bg-subtle p-0.5">
            <legend className="sr-only">{t('maps.overview.showAs')}</legend>
            {([false, true] as const).map(map => (
              <button
                key={String(map)}
                type="button"
                aria-pressed={onMap === map}
                onClick={() => show(map)}
                className={`h-8 rounded-md px-3 text-[13px] font-bold ${onMap === map ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'}`}
              >
                {map ? t('maps.overview.asMap') : t('maps.overview.asList')}
              </button>
            ))}
          </fieldset>
        )}
      </div>
      {maps.isError || (onMap && places.isError) ? (
        <ErrorMessage>{t('common.error')}</ErrorMessage>
      ) : maps.data === undefined ? (
        <Loading label={t('common.loading')} />
      ) : onMap && maps.data.length > 0 ? (
        places.data ? (
          <MapsOverview maps={maps.data} places={places.data} isAdmin={isAdmin} selected={selected} onSelect={id => show(true, id)} />
        ) : (
          <Loading label={t('common.loading')} />
        )
      ) : maps.data.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface">
          <EmptyState
            icon={
              <span className="text-faint">
                <MapIcon />
              </span>
            }
            title={t('maps.empty')}
          >
            {isAdmin ? t('maps.emptyAdmin') : t('maps.emptyMember')}
          </EmptyState>
        </div>
      ) : (
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-2.5 p-0">
          {maps.data.map(map => (
            <li key={map.id}>
              <MapCard map={map} to={map.id} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Upload a new map, or with `mapId` a new version of that map. */
export function UploadPanel({ mapId, onUploaded }: { mapId?: string; onUploaded?: () => void } = {}) {
  const { t } = useTranslation()
  const { club } = useClubContext()
  const upload = useUploadMap(club.id)
  const [file, setFile] = useState<File | null>(null)
  const [name, setName] = useState('')
  const [scale, setScale] = useState('15000')
  const [formKey, setFormKey] = useState(0)

  const kind = file ? kindOf(file.name) : null
  const problem = !file
    ? null
    : !kind
      ? t('maps.upload.wrongType')
      : file.size > MAX_UPLOAD_BYTES
        ? t('maps.upload.tooLarge', { size: formatBytes(file.size) })
        : null
  const scaleNumber = Number(scale)
  const scaleOk = kind !== 'pdf' || (Number.isInteger(scaleNumber) && scaleNumber >= 500 && scaleNumber <= 100000)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!file || problem || !scaleOk) return
    upload.mutate(
      { file, ...(mapId ? { mapId } : { name }), scale: kind === 'pdf' ? scaleNumber : undefined },
      {
        onSuccess: () => {
          setFile(null)
          setName('')
          setFormKey(k => k + 1)
          onUploaded?.()
        },
      },
    )
  }

  return (
    <Panel title={mapId ? t('maps.upload.versionHeading') : t('maps.upload.heading')} titleId="upload-heading" className="flex-[1_1_320px]">
      <form key={formKey} onSubmit={submit} className="flex flex-col gap-2.5 px-3.5 py-3">
        <span className="text-body">{mapId ? t('maps.upload.versionHelp') : t('maps.upload.help')}</span>
        <label htmlFor="map-file" className="text-[13px] font-semibold">
          {t('maps.upload.file')}
        </label>
        <input
          id="map-file"
          type="file"
          accept=".ocd,.pdf"
          className={fileInputClass}
          onChange={e => {
            const chosen = e.target.files?.[0] ?? null
            setFile(chosen)
            if (chosen && !name && !mapId) setName(nameFromFile(chosen.name))
          }}
        />
        {problem && <ErrorMessage>{problem}</ErrorMessage>}
        {!mapId && (
          <>
            <label htmlFor="map-name" className="text-[13px] font-semibold">
              {t('maps.upload.name')}
            </label>
            <input id="map-name" className={fieldClass} value={name} maxLength={100} required onChange={e => setName(e.target.value)} />
          </>
        )}
        {kind === 'pdf' && (
          <>
            <label htmlFor="map-scale" className="text-[13px] font-semibold">
              {t('maps.upload.scale')}
            </label>
            <span className="text-[13px] text-muted">{t('maps.upload.scaleHelp')}</span>
            <span className="flex items-center gap-1.5">
              <span>1:</span>
              <input
                id="map-scale"
                className={`${fieldClass} w-28`}
                inputMode="numeric"
                list="common-scales"
                value={scale}
                required
                onChange={e => setScale(e.target.value.replace(/\s/g, ''))}
              />
              <datalist id="common-scales">
                {COMMON_SCALES.map(s => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </span>
            {!scaleOk && <ErrorMessage>{t('maps.upload.badScale')}</ErrorMessage>}
          </>
        )}
        {kind === 'ocad' && <span className="text-[13px] text-muted">{t('maps.upload.ocadScale')}</span>}
        {upload.isError && <ErrorMessage>{t('maps.upload.failed')}</ErrorMessage>}
        {upload.isSuccess && <span className="text-[13px] text-muted">{t('maps.upload.done')}</span>}
        <Button
          type="submit"
          variant="primary"
          className="self-start"
          disabled={!file || Boolean(problem) || !scaleOk || (!mapId && name.trim() === '') || upload.isPending}
        >
          {upload.isPending ? t('maps.upload.uploading') : t('maps.upload.submit')}
        </Button>
      </form>
    </Panel>
  )
}
