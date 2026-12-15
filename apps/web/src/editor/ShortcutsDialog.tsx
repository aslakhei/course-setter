// The keyboard shortcuts, as `?` and the header's ? button show them: by group, each with the modes it
// works in when not all.
import { useTranslation } from 'react-i18next'
import { Button } from '../components/ui.tsx'
import type { EditorLevel } from '../lib/profile.ts'
import { Modal } from './Dialogs.tsx'
import { MODES } from './EditorPanel.tsx'
import { SHORTCUT_GROUPS, shortcutsFor } from './shortcuts.ts'

export function ShortcutsDialog({ level, onClose }: { level: EditorLevel; onClose: () => void }) {
  const { t } = useTranslation()
  const shortcuts = shortcutsFor(level)
  return (
    <Modal titleId="shortcuts-title" onClose={onClose} wide>
      <span className="flex items-center gap-3">
        <h2 id="shortcuts-title" className="m-0 grow text-lg font-semibold">
          {t('shortcuts.title')}
        </h2>
        <Button onClick={onClose}>{t('common.close')}</Button>
      </span>
      <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
        {SHORTCUT_GROUPS.map(group => (
          <section key={group} aria-labelledby={`shortcuts-${group}`} className="flex flex-col gap-1.5">
            <h3 id={`shortcuts-${group}`} className="m-0 text-xs font-bold tracking-wide text-muted uppercase">
              {t(`shortcuts.groups.${group}`)}
            </h3>
            <dl className="m-0 grid grid-cols-[auto_1fr] items-baseline gap-x-3 gap-y-1.5">
              {shortcuts
                .filter(s => s.group === group)
                .map(s => (
                  <div key={s.id} className="contents">
                    <dt className="justify-self-end">
                      <kbd className="rounded border border-line bg-subtle px-1.5 py-0.5 font-sans text-xs font-semibold whitespace-nowrap text-ink">
                        {s.keys}
                      </kbd>
                    </dt>
                    <dd className="m-0 text-[13px]">
                      {t(s.label as 'shortcuts.help')}
                      {s.modes.length < MODES.length && (
                        <span className="text-xs text-muted"> ({s.modes.map(m => t(`editor.mode.${m}`)).join(', ')})</span>
                      )}
                    </dd>
                  </div>
                ))}
            </dl>
          </section>
        ))}
      </div>
      <p className="m-0 text-xs text-muted">{t('shortcuts.typing')}</p>
    </Modal>
  )
}
