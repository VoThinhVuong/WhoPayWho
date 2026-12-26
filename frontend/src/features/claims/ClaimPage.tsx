import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { currentAccount, type Account } from '../auth/authApi'
import { Trans, useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ApiError, call, isUncertainWrite } from '@/shared/api'
import { useConnection, useServerActionsAllowed } from '@/shared/connection'
import { useUpdateBlocker } from '@/app/pwa/updateBlockers'
import type { components } from '@/shared/contracts'
import { errorMessage } from '@/shared/i18n'
import LanguageSwitcher from '@/shared/LanguageSwitcher'
import { refreshGroups } from '@/shared/queries'
import './claims.css'

type Spot = components['schemas']['ClaimPreview']

async function preview() {
  const token = new URLSearchParams(location.hash.slice(1)).get('t')
  if (location.hash) {
    history.replaceState(history.state, '', location.pathname + location.search)
    if (!token) throw new ApiError(404, { code: 'claim_unavailable' })
    await call('/api/claims/pending', 'POST', { token })
  }
  return call<Spot>('/api/claims/pending')
}

export default function ClaimPage() {
  const { t } = useTranslation('claim')
  const navigate = useNavigate()
  const [spot, setSpot] = useState<Spot>()
  const [user, setUser] = useState<Account | null>()
  const [error, setError] = useState<Error>()
  const [saving, setSaving] = useState(false)
  const connection = useConnection()
  const allowed = useServerActionsAllowed()
  const revision = connection?.revision ?? 0
  const [checked, setChecked] = useState(-1)
  const pending = useRef<{ revision: number; request: Promise<Spot> } | null>(null)
  const write = useRef(false)
  useUpdateBlocker(true)

  useEffect(() => {
    if (!allowed) return
    // StrictMode can run this effect twice. Exchange the fragment only once.
    if (pending.current?.revision !== revision) {
      pending.current = { revision, request: preview() }
    }
    const controller = new AbortController()
    Promise.all([pending.current.request, currentAccount(controller.signal)])
      .then(([invite, account]) => {
        if (!controller.signal.aborted) {
          setSpot(invite)
          setUser(account)
          setError(undefined)
          setChecked(revision)
        }
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setError(err)
          setSpot(undefined)
          setChecked(revision)
        }
      })
    return () => controller.abort()
  }, [allowed, revision])

  async function confirm() {
    if (!user || !spot || !allowed || checked !== revision || !navigator.onLine || write.current)
      return
    write.current = true
    setSaving(true)
    setError(undefined)
    try {
      const result = await call<components['schemas']['ClaimResult']>(
        '/api/claims/confirm',
        'POST',
        {
          claimId: spot.claimId,
          accountId: user.id,
          reviewVersion: spot.reviewVersion,
        } satisfies components['schemas']['ConfirmClaim'],
      )
      await refreshGroups()
      toast.success(t('joined', { name: spot.memberName }))
      void navigate('/g/' + result.groupId, { replace: true })
    } catch (err) {
      if (err instanceof ApiError && err.code === 'claim_changed') {
        // Require another explicit confirmation after a rename.
        setSpot(undefined)
        try {
          setSpot(await preview())
        } catch (refreshError) {
          setError(refreshError as Error)
          return
        }
      }
      setError(err as Error)
    } finally {
      write.current = false
      setSaving(false)
    }
  }

  return (
    <main className="wp-screen claim-page">
      <article>
        <div className="flex flex-wrap justify-between items-center gap-2">
          <span className="invite-label">{t('invitation')}</span>
          <LanguageSwitcher />
        </div>
        <h1>{(allowed && checked === revision && spot?.groupName) || t('joinGroup')}</h1>
        {!allowed ? (
          <>
            <p role="status">
              {t(connection?.phase === 'offline' ? 'shell:offline' : 'shell:staleConnection')}
            </p>
            <button type="button" onClick={connection?.retry}>
              {t('shell:retry')}
            </button>
          </>
        ) : checked === revision && spot ? (
          <>
            <p>
              <Trans t={t} i18nKey="intended" values={{ name: spot.memberName }} />
            </p>
            {user ? (
              <>
                <p>
                  <Trans t={t} i18nKey="confirm" values={{ name: user.name }} />
                </p>
                <button
                  type="button"
                  disabled={saving || isUncertainWrite(error)}
                  onClick={confirm}
                >
                  {t('join', { name: spot.memberName })}
                </button>
              </>
            ) : (
              <>
                {new URLSearchParams(location.search).has('googleError') && (
                  <p role="alert">{t('auth:googleFailure')}</p>
                )}
                <Link className="invite-primary" to="/?returnTo=/claim">
                  {t('login')}
                </Link>
              </>
            )}
          </>
        ) : (
          (!error || checked !== revision) && <p role="status">{t('checking')}</p>
        )}
        {error && <p role="alert">{errorMessage(error)}</p>}
        <Link to="/">{t('common:cancel')}</Link>
      </article>
    </main>
  )
}
