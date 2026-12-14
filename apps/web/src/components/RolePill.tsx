import { useTranslation } from 'react-i18next'
import type { ClubRole } from '../lib/api.ts'

/** The role as a pill: admins in purple. */
export function RolePill({ role }: { role: ClubRole }) {
  const { t } = useTranslation()
  return (
    <span
      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${role === 'admin' ? 'bg-brand-50 text-brand-700' : 'bg-subtle text-body'}`}
    >
      {t(`roles.${role}`)}
    </span>
  )
}
