import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { currentAccount, type Account } from '../auth/authApi'
import { call, message } from './claimApi'
import './claims.css'

type Spot = { claimId: number; groupName: string; memberName: string }

async function preview() {
  const token = new URLSearchParams(location.hash.slice(1)).get('t')
  if (location.hash) {
    history.replaceState(history.state, '', location.pathname + location.search)
    if (!token) throw new Error('Please open the full invitation link.')
    await call('/api/claims/pending', 'POST', { token })
  }
  return call<Spot>('/api/claims/pending')
}

export default function ClaimPage() {
  const [spot, setSpot] = useState<Spot>()
  const [user, setUser] = useState<Account | null>()
  const [error, setError] = useState('')
  const [status, setStatus] = useState<'ready' | 'saving' | 'done'>('ready')
  const pending = useRef<Promise<Spot> | null>(null)

  useEffect(() => {
    // StrictMode can run this effect twice. Exchange the fragment only once.
    pending.current ??= preview()
    const controller = new AbortController()
    Promise.all([pending.current, currentAccount(controller.signal)])
      .then(([invite, account]) => {
        if (!controller.signal.aborted) {
          setSpot(invite)
          setUser(account)
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(message(err))
      })
    return () => controller.abort()
  }, [])

  async function confirm() {
    if (!user || !spot || status !== 'ready') return
    setStatus('saving')
    setError('')
    try {
      await call('/api/claims/confirm', 'POST', { claimId: spot.claimId, accountId: user.id })
      setStatus('done')
    } catch (err) {
      setError(message(err))
      setStatus('ready')
    }
  }

  return (
    <main className="wp-screen claim-page">
      <article>
        <span className="invite-label">Personal invitation</span>
        <h1>{spot?.groupName ?? 'Join a group'}</h1>
        {status === 'done' ? (
          <p role="status">
            You joined as {spot?.memberName}. Your existing expenses stay with this spot.
          </p>
        ) : spot ? (
          <>
            <p>
              This invitation is for <strong>{spot.memberName}</strong>. Only continue if that’s
              your spot.
            </p>
            {user ? (
              <>
                <p>
                  Signed in as <strong>{user.name}</strong>. Confirm to link this account to the
                  spot and its expense history.
                </p>
                <button type="button" disabled={status === 'saving'} onClick={confirm}>
                  Join as {spot.memberName}
                </button>
              </>
            ) : (
              <>
                {new URLSearchParams(location.search).has('googleError') && (
                  <p role="alert">Google sign-in did not finish. Please try again.</p>
                )}
                <Link className="invite-primary" to="/?returnTo=/claim">
                  Sign in or continue as guest
                </Link>
              </>
            )}
          </>
        ) : (
          !error && <p role="status">Checking invitation…</p>
        )}
        {error && <p role="alert">{error}</p>}
        <Link to="/">{status === 'done' ? 'Back to account' : 'Cancel'}</Link>
      </article>
    </main>
  )
}
