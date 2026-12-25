import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { currentAccount, type Account } from '../auth/authApi'
import { Trans, useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ApiError, call } from '@/shared/api'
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
        if (!controller.signal.aborted) setError(err)
      })
    return () => controller.abort()
  }, [])

  async function confirm() {
    if (!user || !spot || saving) return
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
        <h1>{spot?.groupName ?? t('joinGroup')}</h1>
        {spot ? (
          <>
            <p>
              <Trans t={t} i18nKey="intended" values={{ name: spot.memberName }} />
            </p>
            {user ? (
              <>
                <p>
                  <Trans t={t} i18nKey="confirm" values={{ name: user.name }} />
                </p>
                <button type="button" disabled={saving} onClick={confirm}>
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
          !error && <p role="status">{t('checking')}</p>
        )}
        {error && <p role="alert">{errorMessage(error)}</p>}
        <Link to="/">{t('common:cancel')}</Link>
      </article>
    </main>
  )
}
