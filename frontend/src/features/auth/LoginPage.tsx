import { EmailFields, PasswordHelp, verification } from './EmailFields'
import { useEffect, useRef, useState } from 'react'
import { returnPath } from '@/shared/returnPath'
import { Link, useSearchParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, ShieldCheck } from 'lucide-react'
import LanguageSwitcher from '@/shared/LanguageSwitcher'
import { NetworkError } from '@/shared/api'
import { useServerActionsAllowed } from '@/shared/connection'
import { startUpdateBlocker, useUpdateBlocker } from '@/app/pwa/updateBlockers'
import { InstallationHelp } from '@/app/pwa/PwaControls'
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
  const { t: tPwa } = useTranslation('pwa')
  const [busy, setBusy] = useState(false)
  const allowed = useServerActionsAllowed()
  const disabled = busy || !allowed
  const currentOperation = useRef(false)
  const googleRedirect = useRef<(() => void) | null>(null)
  const container = useRef<HTMLDivElement>(null)
  const [dirty, setDirty] = useState(false)
  useUpdateBlocker(dirty)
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
    if (!allowed) return
    googleStatus(controller.signal)
      .then((status) => {
        if (!controller.signal.aborted) setGoogle(status.enabled)
      })
      .catch(() => {
        if (!controller.signal.aborted) setGoogle(false)
      })
    return () => controller.abort()
  }, [allowed])

  useEffect(() => {
    function restore(event: PageTransitionEvent) {
      if (!event.persisted || !googleRedirect.current) return
      googleRedirect.current()
      googleRedirect.current = null
      currentOperation.current = false
      setBusy(false)
    }
    window.addEventListener('pageshow', restore)
    return () => {
      window.removeEventListener('pageshow', restore)
      googleRedirect.current?.()
    }
  }, [])

  async function changeSession(operation: () => Promise<Account | null | void>, redirect = false) {
    if (disabled || currentOperation.current || !navigator.onLine) return
    const release = startUpdateBlocker()
    currentOperation.current = true
    let redirectStarted = false
    setBusy(true)
    setError('')
    try {
      const account = await operation()
      redirectStarted = redirect
      if (redirectStarted) googleRedirect.current = release
      if (account !== undefined) {
        setDirty(false)
        onSessionChange(account)
      }
    } catch (err) {
      setError(
        err instanceof AccountError
          ? err.message
          : err instanceof NetworkError && err.uncertain
            ? 'uncertain'
            : 'failure',
      )
    } finally {
      if (!redirectStarted) {
        release()
        currentOperation.current = false
        setBusy(false)
      }
    }
  }

  const returnTo = params.get('returnTo') ?? '/'
  const safeReturn = returnPath(returnTo)
  const isGuest = user?.kind === 'Guest'
  const googleButton = google && (
    <button
      type="button"
      disabled={disabled}
      onClick={() =>
        void changeSession(() => beginGoogle(isGuest, isGuest ? '/account' : safeReturn), true)
      }
    >
      {t(isGuest ? 'googleConnect' : 'googleContinue')}
    </button>
  )
  const discard = dirty && (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        container.current?.querySelectorAll('form').forEach((form) => form.reset())
        setDirty(false)
      }}
    >
      {tPwa('discard')}
    </button>
  )

  return (
    <div
      className="wpw-review wpw-live"
      ref={container}
      onChangeCapture={(event) => {
        if (event.target instanceof HTMLInputElement) setDirty(true)
      }}
    >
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
                          ...verification(fields),
                          username: String(fields.get('username')),
                          password: String(fields.get('password')),
                        }),
                      )
                    }}
                  >
                    <EmailFields />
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
                    <button disabled={disabled}>{t('saveLogin')}</button>
                  </form>
                </details>
              </section>
            )}
            <button
              disabled={disabled}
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
            {user.needsEmail && <PasswordHelp attach />}
            <InstallationHelp account />
            {discard}
            {error && <p role="alert">{t(error)}</p>}
          </article>
        </main>
      ) : (
        <LoginView
          alternatives={
            <div className="wpw-options">
              {googleButton}
              <PasswordHelp />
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
                  <button disabled={disabled}>{t('startGuest')}</button>
                </form>
              ) : (
                <button disabled={disabled} onClick={() => setGuest(true)}>
                  {t('guest')}
                </button>
              )}
              <InstallationHelp />
              {discard}
            </div>
          }
          busy={busy}
          submitDisabled={!allowed}
          error={error ? t(error) : ''}
          onSubmit={(name, password, register, fields) =>
            changeSession(() =>
              authenticate(
                name,
                password,
                register,
                register && fields ? verification(fields) : undefined,
              ),
            )
          }
        />
      )}
    </div>
  )
}
