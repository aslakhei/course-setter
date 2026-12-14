import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { signInWithGoogle } from '../auth/useSession.ts'
import { Button } from '../components/ui.tsx'
import { WelcomeCard } from '../components/WelcomeCard.tsx'

/** Shown instead of any signed-in page; signing in returns to the same URL. */
export function SignedOutPage({ message }: { message?: string }) {
  const { t } = useTranslation()
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <WelcomeCard heading={<h1 className="m-0 text-[22px] leading-snug font-extrabold tracking-[-0.01em]">{t('app.tagline')}</h1>}>
        {!message && <p className="m-0 text-body">{t('auth.about')}</p>}
        <p className="m-0 font-medium text-ink">{message ?? t('auth.signInPrompt')}</p>
        <Button variant="primary" size="lg" onClick={() => void signInWithGoogle()}>
          {t('auth.signInWithGoogle')}
        </Button>
        {!message && (
          <Link to="/help" className="font-semibold">
            {t('auth.howItWorks')}
          </Link>
        )}
      </WelcomeCard>
    </main>
  )
}
