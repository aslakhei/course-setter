// Layout mode: the bar above the map (elements to add) and the panel (which layout the shown course uses,
// and the tabs Layers, the layout's elements from top to bottom, then the description sheet and the map,
// each to select, hide, lock and move up or down, and Properties of the selection).
import {
  addLayoutElement,
  type Course,
  detachLayout,
  type EventDoc,
  type Field,
  type NewElementKind,
  type PrintSettings,
  reattachLayout,
  reorderLayoutElement,
  updateLayoutElement,
  updateWhiteArea,
} from '@course-setter/core'
import { type FormEvent, type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Menu } from '../components/Menu.tsx'
import { Button, ErrorMessage, fieldClass } from '../components/ui.tsx'
import { useAssetRows } from '../lib/assets.ts'
import { PanelBody, PanelFooter, PanelHead, PanelTabs } from './EditorPanel.tsx'
import { type ChosenImage, ImagePicker } from './ImagePicker.tsx'
import { type AppliesTo, hiddenState, layerName, paletteElement, setHidden, whiteAreasOf } from './layout.ts'
import { AppliesToSwitch } from './PrintView.tsx'
import { barButtonClass, Divider, MapBar } from './Toolbar.tsx'

/** The Layers entry for the map area (element ids are uuids, so this never clashes). */
export const MAP_LAYER = '#map'

const PALETTE: NewElementKind[] = ['text', 'shape', 'northArrow', 'scaleBar']

/** Layout mode's bar above the map: the elements to add to the page. */
export function LayoutBar({
  doc,
  course,
  settings,
  clubId,
  eventId,
  onEdit,
  onAdded,
  penActive,
  onStartPen,
  undo,
}: {
  doc: EventDoc
  course: Course
  settings: PrintSettings
  clubId: string
  eventId: string
  onEdit: (doc: EventDoc) => void
  /** An element was added: select it. */
  onAdded: (id: string) => void
  /** Whether a white area is being drawn. */
  penActive: boolean
  onStartPen: () => void
  undo: ReactNode
}) {
  const { t } = useTranslation()
  const [picking, setPicking] = useState(false)
  const [qrUrl, setQrUrl] = useState('https://')
  const qrOk = /^https?:\/\/[^\s/]+\.[^\s]+$/.test(qrUrl.trim())

  const add = (kind: NewElementKind, extra: { url?: string; asset?: string; aspect?: number } = {}) => {
    const id = crypto.randomUUID()
    onEdit(addLayoutElement(doc, course.id, settings, paletteElement(kind, id, settings.margin, extra)))
    onAdded(id)
  }
  const addImage = (image: ChosenImage) => {
    setPicking(false)
    add('image', { asset: image.id, ...(image.aspect ? { aspect: image.aspect } : {}) })
  }

  return (
    <MapBar label={t('layout.add')} hint={penActive ? t('layout.pen.help') : t('layout.hint')}>
      {PALETTE.map(kind => (
        <button key={kind} type="button" className={barButtonClass()} onClick={() => add(kind)}>
          {t(`layout.kinds.${kind}`)}
        </button>
      ))}
      <button type="button" className={barButtonClass()} onClick={() => setPicking(true)}>
        {t('layout.kinds.image')}
      </button>
      <Menu label={t('layout.kinds.qr')} buttonClassName={barButtonClass()} button={t('layout.kinds.qr')}>
        {close => (
          <form
            className="flex flex-col gap-1.5 px-3 py-2"
            onSubmit={(e: FormEvent) => {
              e.preventDefault()
              if (!qrOk) return
              add('qr', { url: qrUrl.trim() })
              setQrUrl('https://')
              close()
            }}
          >
            <label htmlFor="layout-qr-url" className="text-xs text-muted">
              {t('layout.qrAddress')}
            </label>
            <input
              id="layout-qr-url"
              className={`${fieldClass} w-72`}
              value={qrUrl}
              maxLength={500}
              onChange={e => setQrUrl(e.target.value)}
            />
            {!qrOk && qrUrl !== 'https://' && <ErrorMessage>{t('layout.qrBad')}</ErrorMessage>}
            <Button type="submit" size="sm" variant="primary" className="self-start" disabled={!qrOk}>
              {t('layout.qrAdd')}
            </Button>
          </form>
        )}
      </Menu>
      <Divider />
      <button type="button" className={barButtonClass(penActive)} onClick={onStartPen} aria-pressed={penActive}>
        {t('layout.whiteArea')}
      </button>
      <Divider />
      {undo}
      {picking && <ImagePicker clubId={clubId} eventId={eventId} onChoose={addImage} onClose={() => setPicking(false)} />}
    </MapBar>
  )
}

/**
 * Which layout the shown course uses, and where changes go: the shared layout (for every course, or
 * position, size and visibility for this course only), or the course's own.
 */
export function LayoutScope({
  doc,
  course,
  settings,
  appliesTo,
  onAppliesTo,
  onEdit,
}: {
  doc: EventDoc
  course: Course
  settings: PrintSettings
  appliesTo: AppliesTo
  onAppliesTo: (to: AppliesTo) => void
  onEdit: (doc: EventDoc) => void
}) {
  const { t } = useTranslation()
  if (settings.ownLayout) {
    return (
      <div className="flex flex-col items-start gap-1.5 rounded-lg bg-subtle px-2.5 py-2 text-xs">
        <span data-testid="layout-scope">{t('layout.own', { course: course.name })}</span>
        <Button
          size="sm"
          onClick={() =>
            window.confirm(t('layout.useSharedConfirm', { course: course.name })) && onEdit(reattachLayout(doc, course.id, settings))
          }
        >
          {t('layout.useShared')}
        </Button>
      </div>
    )
  }
  const courseOnly = appliesTo === 'course'
  return (
    <div className="flex flex-col gap-1.5">
      <AppliesToSwitch course={course} appliesTo={appliesTo} onAppliesTo={onAppliesTo} />
      <span className="text-xs text-muted">
        <span data-testid="layout-scope">{t('layout.shared')}</span>{' '}
        {courseOnly ? t('layout.appliesHelpCourse') : t('layout.appliesHelpAll')}
      </span>
      {courseOnly && (
        <Button size="sm" className="self-start" onClick={() => onEdit(detachLayout(doc, course.id, settings))}>
          {t('layout.detach', { course: course.name })}
        </Button>
      )}
    </div>
  )
}

export type LayoutTab = 'layers' | 'properties'

export type LayoutPanelProps = {
  doc: EventDoc
  course: Course
  settings: PrintSettings
  appliesTo: AppliesTo
  onAppliesTo: (to: AppliesTo) => void
  /** The selected elements' ids (or the map). */
  selected: string[]
  /** A click on a layer; `additive` (Shift) adds it to the selection or takes it away. */
  onSelect: (id: string | null, additive?: boolean) => void
  onEdit: (doc: EventDoc) => void
  descriptionsShown: boolean
  onDescriptions: (show: boolean) => void
  /** The shown course's field values, to name text elements as they print. */
  values: Record<Field, string>
  /** The course picker, as in every mode. */
  picker: ReactNode
  /** The Properties tab's content. */
  properties: ReactNode
  tab: LayoutTab
  onTab: (tab: LayoutTab) => void
  onOpenTemplates: () => void
  /** The texts on the page (title, date, note), under the layers. */
  texts: ReactNode
}

function IconButton({ label, pressed, onClick, children }: { label: string; pressed?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...(pressed !== undefined ? { 'aria-pressed': pressed } : {})}
      onClick={onClick}
      className="flex size-7 shrink-0 items-center justify-center rounded text-muted hover:bg-subtle hover:text-ink"
    >
      <svg
        width="15"
        height="15"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        {children}
      </svg>
    </button>
  )
}

export function LayoutPanel(props: LayoutPanelProps) {
  const { doc, course, settings, appliesTo, selected, onSelect, onEdit } = props
  const { t } = useTranslation()
  const elements = (settings.ownLayout ?? doc.printLayout ?? { elements: [] }).elements
  // Image layers are named after their image.
  const imageIds = [...new Set(elements.flatMap(e => (e.kind === 'image' ? [e.asset] : [])))].sort()
  const imageRows = useAssetRows(imageIds)
  const imageNames = new Map((imageRows.data ?? []).map(a => [a.id, a.name]))

  const rowClass = (on: boolean) =>
    `flex items-center gap-1 rounded px-1.5 ${on ? 'bg-brand-50 outline-1 -outline-offset-1 outline-brand-600' : 'hover:bg-subtle'}`

  const layers = (
    <div className="flex flex-col gap-0.5 px-2 py-2.5">
      {elements.length === 0 && whiteAreasOf(doc, settings).length === 0 && (
        <span className="px-1 text-xs text-muted">{t('layout.layersEmpty')}</span>
      )}
      <ul aria-label={t('layout.layers')} className="m-0 flex list-none flex-col gap-0.5 p-0">
        {[...elements].reverse().map((e, i) => {
          const name = layerName(e, t, props.values, imageNames)
          const hidden = hiddenState(doc, settings, e.id)
          const index = elements.length - 1 - i
          return (
            <li key={e.id} className={rowClass(selected.includes(e.id))}>
              <button
                type="button"
                className={`flex min-w-0 grow flex-col py-1 text-left text-[13px] ${hidden !== 'no' ? 'text-muted' : ''}`}
                aria-current={selected.includes(e.id) ? 'true' : undefined}
                onClick={click => onSelect(e.id, click.shiftKey)}
              >
                <span className="truncate">{name}</span>
                {hidden !== 'no' && <span className="text-[11px]">{t(hidden === 'all' ? 'layout.hiddenAll' : 'layout.hiddenCourse')}</span>}
              </button>
              <IconButton
                label={t(hidden === 'no' ? 'layout.hide' : 'layout.show', { name })}
                pressed={hidden !== 'no'}
                onClick={() => onEdit(setHidden(doc, course, settings, hidden === 'all' ? 'all' : appliesTo, e.id, hidden === 'no'))}
              >
                {hidden === 'no' ? (
                  <>
                    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
                    <circle cx="12" cy="12" r="3" />
                  </>
                ) : (
                  <path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 5.4-1.6" />
                )}
              </IconButton>
              <IconButton
                label={t(e.locked ? 'layout.unlock' : 'layout.lock', { name })}
                pressed={e.locked === true}
                onClick={() =>
                  onEdit(
                    updateLayoutElement(doc, course.id, settings, e.id, x => {
                      const { locked: _old, ...rest } = x
                      return e.locked ? rest : { ...rest, locked: true }
                    }),
                  )
                }
              >
                <rect x="5" y="11" width="14" height="10" rx="2" />
                <path d={e.locked ? 'M8 11V7a4 4 0 0 1 8 0v4' : 'M8 11V7a4 4 0 0 1 7.5-2'} />
              </IconButton>
              <IconButton
                label={t('layout.up', { name })}
                onClick={() => onEdit(reorderLayoutElement(doc, course.id, settings, e.id, index + 1))}
              >
                <path d="M6 15l6-6 6 6" />
              </IconButton>
              <IconButton
                label={t('layout.down', { name })}
                onClick={() => onEdit(reorderLayoutElement(doc, course.id, settings, e.id, index - 1))}
              >
                <path d="M6 9l6 6 6-6" />
              </IconButton>
            </li>
          )
        })}
        <li className={rowClass(false)}>
          <label className="flex grow items-center gap-2 py-1 text-[13px]">
            <input
              type="checkbox"
              className="size-4 accent-brand-600"
              checked={props.descriptionsShown}
              onChange={e => props.onDescriptions(e.target.checked)}
            />
            {t('layout.descriptions')}
          </label>
        </li>
        {whiteAreasOf(doc, settings)
          .map((a, i) => ({ a, name: t('layout.whiteAreaN', { n: i + 1 }) }))
          .reverse()
          .map(({ a, name }) => {
            const hidden = hiddenState(doc, settings, a.id)
            return (
              <li key={a.id} className={rowClass(selected.includes(a.id))}>
                <button
                  type="button"
                  className={`flex min-w-0 grow flex-col py-1 text-left text-[13px] ${hidden !== 'no' ? 'text-muted' : ''}`}
                  aria-current={selected.includes(a.id) ? 'true' : undefined}
                  onClick={click => onSelect(a.id, click.shiftKey)}
                >
                  <span className="truncate">{name}</span>
                  {hidden !== 'no' && (
                    <span className="text-[11px]">{t(hidden === 'all' ? 'layout.hiddenAll' : 'layout.hiddenCourse')}</span>
                  )}
                </button>
                <IconButton
                  label={t(hidden === 'no' ? 'layout.hide' : 'layout.show', { name })}
                  pressed={hidden !== 'no'}
                  onClick={() => onEdit(setHidden(doc, course, settings, hidden === 'all' ? 'all' : appliesTo, a.id, hidden === 'no'))}
                >
                  {hidden === 'no' ? (
                    <>
                      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
                      <circle cx="12" cy="12" r="3" />
                    </>
                  ) : (
                    <path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 5.4-1.6" />
                  )}
                </IconButton>
                <IconButton
                  label={t(a.locked ? 'layout.unlock' : 'layout.lock', { name })}
                  pressed={a.locked === true}
                  onClick={() =>
                    onEdit(
                      updateWhiteArea(doc, course.id, settings, a.id, x => {
                        const { locked: _old, ...rest } = x
                        return a.locked ? rest : { ...rest, locked: true }
                      }),
                    )
                  }
                >
                  <rect x="5" y="11" width="14" height="10" rx="2" />
                  <path d={a.locked ? 'M8 11V7a4 4 0 0 1 8 0v4' : 'M8 11V7a4 4 0 0 1 7.5-2'} />
                </IconButton>
              </li>
            )
          })}
        <li className={rowClass(selected.includes(MAP_LAYER))}>
          <button type="button" className="grow py-1 text-left text-[13px]" onClick={() => onSelect(MAP_LAYER)}>
            {t('layout.map')}
          </button>
        </li>
      </ul>
    </div>
  )

  return (
    <>
      <PanelHead>
        {props.picker}
        <LayoutScope doc={doc} course={course} settings={settings} appliesTo={appliesTo} onAppliesTo={props.onAppliesTo} onEdit={onEdit} />
      </PanelHead>
      <PanelTabs
        label={t('layout.tabs')}
        tabs={[
          { id: 'layers', label: t('layout.layers') },
          { id: 'properties', label: t('layout.properties') },
        ]}
        value={props.tab}
        onChange={props.onTab}
      >
        {props.tab === 'layers' ? (
          <>
            {layers}
            <div className="border-t border-line-soft">{props.texts}</div>
          </>
        ) : (
          props.properties
        )}
      </PanelTabs>
      <PanelFooter>
        <Button onClick={props.onOpenTemplates}>{t('templates.button')}</Button>
      </PanelFooter>
    </>
  )
}

/** Layout mode's bar in the Simple editor: nothing to add to the page, only undo and redo. */
export function SimpleLayoutBar({ undo }: { undo: ReactNode }) {
  const { t } = useTranslation()
  return (
    <MapBar label={t('print.toolbar')} hint={t('level.layout.hint')}>
      {undo}
    </MapBar>
  )
}

/** Layout mode's panel in the Simple editor: the page gets a ready-made layout (a template) for every course. */
export function SimpleLayoutPanel({
  picker,
  note,
  keepsOwn,
  texts,
  onOpenTemplates,
}: {
  picker: ReactNode
  note: ReactNode
  /** The texts on the page (title, date, note). */
  texts: ReactNode
  /** The shown course's name when it has a layout of its own (made in Advanced), which a template leaves alone. */
  keepsOwn: string | null
  onOpenTemplates: () => void
}) {
  const { t } = useTranslation()
  return (
    <>
      <PanelHead>
        {picker}
        {note}
      </PanelHead>
      <PanelBody>
        <section aria-labelledby="simple-layout-heading" className="flex flex-col items-start gap-2 px-3 py-3">
          <h3 id="simple-layout-heading" className="m-0 text-xs font-bold tracking-wide text-muted uppercase">
            {t('level.layout.heading')}
          </h3>
          <p className="m-0 text-[13px]">{t('level.layout.help')}</p>
          {keepsOwn && (
            <p data-testid="keeps-own-layout" className="m-0 text-[13px] text-muted">
              {t('level.layout.ownKept', { course: keepsOwn })}
            </p>
          )}
          <Button variant="primary" onClick={onOpenTemplates}>
            {t('level.layout.choose')}
          </Button>
        </section>
        <div className="border-t border-line-soft">{texts}</div>
      </PanelBody>
    </>
  )
}
