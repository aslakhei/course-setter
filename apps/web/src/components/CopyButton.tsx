import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from './ui.tsx'

/** Copies `text`; `label` says what ("Invite link"), for screen readers after the visible "Copy". */
export function CopyButton({ text, label }: { text: string; label?: string }) {
  const { t } = useTranslation()
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  return (
    <Button
      size="sm"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => setCopied(true))
      }}
    >
      <span aria-live="polite">{copied ? t('common.copied') : t('common.copy')}</span>
      {label && (
        <>
          {' '}
          <span className="sr-only">{label}</span>
        </>
      )}
    </Button>
  )
}
