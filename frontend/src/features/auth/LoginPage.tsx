import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { LoginView } from '../preview/PreviewPage'
import './review.css'
import { AccountError, authenticate, currentAccount, signOut, type Account } from './authApi'

function explain(err: unknown) {
  return err instanceof AccountError
    ? err.message
    : 'Could not reach the account service. Check your connection and try again.'
}

export default function LoginPage() {
  const [user, setUser] = useState<Account | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')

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

  return (
    <div className="wpw-review">
      <nav aria-label="Account" className="wpw-tools">
        <strong>Live account</strong>
        <Link to="/preview/social">Sample screens</Link>
      </nav>
      {user ? (
        <main className="wpw-account">
          <h1>Signed in as {user.name}</h1>
          <p>Group previews use sample data.</p>
          <Link to="/preview/social?screen=groups">Explore sample groups</Link>
          <button
            disabled={busy}
            onClick={() =>
              changeSession(async () => {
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
