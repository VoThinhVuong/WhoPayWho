import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, ShieldCheck } from 'lucide-react'
import LanguageSwitcher from '@/shared/LanguageSwitcher'
import { LoginView } from '../preview/PreviewPage'
import './review.css'
import {
  AccountError,
  post,
  beginGoogle,
  googleStatus,
  authenticate,
  signOut,
  type Account,
} from './authApi'

interface Props {
  user: Account | null
  onSessionChange: (account: Account | null) => void
}

export default function LoginPage({ user, onSessionChange }: Props) {
  const { t } = useTranslation('auth')
  const [busy, setBusy] = useState(false)
  const [params] = useSearchParams()
  const [google, setGoogle] = useState(false)
  const [guest, setGuest] = useState(false)
  const [error, setError] = useState(() => {
    switch (params.get('googleError')) {
      case null:
        return ''
      case 'cancelled':
        return 'googleCancelled'
      case 'conflict':
        return 'googleConflict'
      default:
        return 'googleFailure'
    }
  })

  useEffect(() => {
    const controller = new AbortController()
    googleStatus(controller.signal)
      .then((status) => {
        if (!controller.signal.aborted) setGoogle(status.enabled)
      })
      .catch(() => {
        if (!controller.signal.aborted) setGoogle(false)
      })
    return () => controller.abort()
  }, [])

  async function changeSession(operation: () => Promise<Account | null | void>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const account = await operation()
      if (account !== undefined) onSessionChange(account)
    } catch (err) {
      setError(err instanceof AccountError ? err.message : 'failure')
    } finally {
      setBusy(false)
    }
  }

  const returnTo = params.get('returnTo') ?? '/'
  const safeReturn = /^\/(claim|account|g\/[1-9]\d*(\/(members|settings))?)$/.test(returnTo)
    ? returnTo
    : '/'
  const isGuest = user?.kind === 'Guest'
  const googleButton = google && (
    <button
      type="button"
      disabled={busy}
      onClick={() =>
        void changeSession(() => beginGoogle(isGuest, isGuest ? '/account' : safeReturn))
      }
    >
      {t(isGuest ? 'googleConnect' : 'googleContinue')}
    </button>
  )

  return (
    <div className="wpw-review wpw-live">
      <nav aria-label={t('account')} className="wpw-live-nav">
        {user && (
          <Link to="/">
            <ArrowLeft size={18} aria-hidden />
            {t('dashboard')}
          </Link>
        )}
        <LanguageSwitcher />
      </nav>
      {user ? (
        <main className="wp-screen wpw-account-shell">
          <article className="wpw-account">
            <h1>{t('signedIn', { name: user.name })}</h1>
            {isGuest && (
              <section className="wpw-options">
                <strong className="inline-flex items-center gap-2">
                  <ShieldCheck aria-hidden />
                  {t('guestTitle')}
                </strong>
                <p>{t('guestWarning')}</p>
                {googleButton}
                <details>
                  <summary>{t('upgrade')}</summary>
                  <form
                    className="wpw-options"
                    onSubmit={(event) => {
                      event.preventDefault()
                      const fields = new FormData(event.currentTarget)
                      void changeSession(() =>
                        post('upgrade', {
                          username: String(fields.get('username')),
                          password: String(fields.get('password')),
                        }),
                      )
                    }}
                  >
                    <label>
                      {t('username')}
                      <input
                        name="username"
                        required
                        autoComplete="username"
                        pattern="[A-Za-z0-9_]{3,32}"
                        placeholder={t('usernameHint')}
                      />
                    </label>
                    <label>
                      {t('newPassword')}
                      <input
                        type="password"
                        autoComplete="new-password"
                        name="password"
                        required
                        minLength={15}
                        maxLength={128}
                        placeholder={t('passwordHint')}
                      />
                    </label>
                    <button disabled={busy}>{t('saveLogin')}</button>
                  </form>
                </details>
              </section>
            )}
            <button
              disabled={busy}
              onClick={() => {
                if (isGuest && !window.confirm(t('confirmSignOut'))) return
                void changeSession(async () => {
                  await signOut()
                  return null
                })
              }}
            >
              {t('signOut')}
            </button>
            {error && <p role="alert">{t(error)}</p>}
          </article>
        </main>
      ) : (
        <LoginView
          alternatives={
            <div className="wpw-options">
              {googleButton}
              {guest ? (
                <form
                  onSubmit={(event) => {
                    event.preventDefault()
                    const name = String(new FormData(event.currentTarget).get('name')).trim()
                    void changeSession(() => post('guest', { name }))
                  }}
                >
                  <label>
                    {t('displayName')}
                    <input autoComplete="nickname" name="name" required maxLength={64} />
                  </label>
                  <small>{t('guestInfo')}</small>
                  <button disabled={busy}>{t('startGuest')}</button>
                </form>
              ) : (
                <button disabled={busy} onClick={() => setGuest(true)}>
                  {t('guest')}
                </button>
              )}
            </div>
          }
          busy={busy}
          error={error ? t(error) : ''}
          onSubmit={(name, password, register) =>
            changeSession(() => authenticate(name, password, register))
          }
        />
      )}
    </div>
  )
}
