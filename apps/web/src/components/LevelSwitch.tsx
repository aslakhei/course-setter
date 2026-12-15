// Simple or Advanced: the editor header's switch and the account page's. Both store the choice on the
// profile, so it follows the user to every browser.
import { useTranslation } from 'react-i18next'
import { EDITOR_LEVELS, type EditorLevel } from '../lib/profile.ts'

export function LevelSwitch({ level, onLevel }: { level: EditorLevel; onLevel: (level: EditorLevel) => void }) {
  const { t } = useTranslation()
  return (
    <fieldset className="m-0 flex min-w-0 items-center gap-2 border-0 p-0" title={t('level.switchHelp')}>
      <legend className="sr-only">{t('level.label')}</legend>
      <span aria-hidden="true" className="text-[13px] text-muted">
        {t('level.label')}
      </span>
      <span className="flex rounded-lg border border-field p-0.5">
        {EDITOR_LEVELS.map(choice => (
          <button
            key={choice}
            type="button"
            aria-pressed={level === choice}
            onClick={() => level !== choice && onLevel(choice)}
            className={`h-7 rounded-md px-2.5 text-[13px] ${level === choice ? 'bg-brand-600 font-semibold text-on-brand' : 'text-body hover:bg-subtle'}`}
          >
            {t(`level.${choice}`)}
          </button>
        ))}
      </span>
    </fieldset>
  )
}
