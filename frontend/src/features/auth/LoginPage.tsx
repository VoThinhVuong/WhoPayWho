import { useEffect, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'
import { LoginView } from '../preview/PreviewPage'
import './review.css'
import {
  AccountError,
  post,
  beginGoogle,
  googleStatus,
  authenticate,
  currentAccount,
  signOut,
  type Account,
} from './authApi'

function explain(err: unknown) {
  return err instanceof AccountError
    ? err.message
    : 'Could not reach the account service. Check your connection and try again.'
}

export default function LoginPage() {
  const [user, setUser] = useState<Account | null>(null)
  const [busy, setBusy] = useState(true)
  const [params] = useSearchParams()
  const claiming = params.get('returnTo') === '/claim'
  const [google, setGoogle] = useState(false)
  const [guest, setGuest] = useState(false)
  const [error, setError] = useState(() => {
    switch (params.get('googleError')) {
      case null:
        return ''
      case 'cancelled':
        return 'Google sign-in cancelled.'
      case 'conflict':
        return 'This account is already linked. Your current session is unchanged.'
      default:
        return 'Google sign-in could not finish. Please try again.'
    }
  })

  useEffect(() => {
    const controller = new AbortController()
    currentAccount(controller.signal)
      .then((account) => {
        if (!controller.signal.aborted) setUser(account)
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(explain(err))
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false)
      })
    googleStatus(controller.signal)
      .then((status) => {
        if (!controller.signal.aborted) setGoogle(status.enabled)
      })
      .catch(() => {
        if (!controller.signal.aborted) setGoogle(false)
      })
    return () => controller.abort()
  }, [])

  async function changeSession(operation: () => Promise<Account | null>) {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      setUser(await operation())
    } catch (err) {
      setError(explain(err))
    } finally {
      setBusy(false)
    }
  }

  if (user && claiming) return <Navigate replace to="/claim" />
  const isGuest = user?.kind === 'Guest'
  const googleButton = google && (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true)
        try {
          await beginGoogle(isGuest, claiming ? '/claim' : '/')
        } catch (err) {
          setError(explain(err))
        } finally {
          setBusy(false)
        }
      }}
    >
      {isGuest ? 'Connect Google' : 'Continue with Google'}
    </button>
  )

  return (
    <div className="wpw-review">
      <nav aria-label="Account" className="wpw-tools">
        <strong>Live account</strong>
        <Link to="/preview/social">Sample screens</Link>
      </nav>
      {user ? (
        <main className="wpw-account">
          <h1>Signed in as {user.name}</h1>
          {isGuest && (
            <section className="wpw-options">
              <strong>Guest account on this browser</strong>
              <p>
                Signing out, clearing cookies or reaching the 90-day limit can permanently lock you
                out. Only you can issue invites for groups you create.
              </p>
              {googleButton}
              <details>
                <summary>Secure my account with a password</summary>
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
                    Username
                    <input
                      name="username"
                      required
                      autoComplete="username"
                      pattern="[A-Za-z0-9_]{3,32}"
                      placeholder="3 to 32 letters, digits or underscores"
                    />
                  </label>
                  <label>
                    New password
                    <input
                      type="password"
                      autoComplete="new-password"
                      name="password"
                      required
                      minLength={15}
                      maxLength={128}
                      placeholder="At least 15 characters"
                    />
                  </label>
                  <button disabled={busy}>Save login</button>
                </form>
              </details>
            </section>
          )}
          <Link to="/my-groups">My groups and invitations</Link>
          <Link to="/preview/social?screen=groups">Explore sample groups</Link>
          <button
            disabled={busy}
            onClick={() =>
              changeSession(async () => {
                if (
                  isGuest &&
                  !window.confirm(
                    'You will lose access to this guest account and its groups. Sign out anyway?',
                  )
                )
                  return user
                await signOut()
                return null
              })
            }
          >
            Sign out
          </button>
          {error && <p role="alert">{error}</p>}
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
                    const name = String(new FormData(event.currentTarget).get('name'))
                    void changeSession(() => post('guest', { name }))
                  }}
                >
                  <label>
                    Display name
                    <input autoComplete="nickname" name="name" required maxLength={64} />
                  </label>
                  <small>
                    Guest access lasts up to 90 days on this browser. You can add a login later.
                  </small>
                  <button disabled={busy}>Start guest session</button>
                </form>
              ) : (
                <button disabled={busy} onClick={() => setGuest(true)}>
                  Continue as guest
                </button>
              )}
            </div>
          }
          busy={busy}
          error={error}
          onSubmit={(name, password, register) =>
            changeSession(() => authenticate(name, password, register))
          }
        />
      )}
    </div>
  )
}
