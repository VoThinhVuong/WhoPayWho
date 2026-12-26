import { Sheet } from '@/shared/dialog'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { QRCodeSVG } from 'qrcode.react'
import { toast } from 'sonner'
import { call } from '@/shared/api'
import { errorMessage } from '@/shared/i18n'
import { refreshGroups } from '@/shared/queries'
import { Button } from '@/shared/ui'
import { useServerActionsAllowed } from '@/shared/connection'
import { useUpdateBlocker } from '@/app/pwa/updateBlockers'

export default function Invitation({
  path,
  active,
  name,
}: {
  path: string
  active: boolean
  name: string
}) {
  const { t, i18n } = useTranslation('groups')
  const [busy, setBusy] = useState(false)
  // The one-time secret lives only in this component, never the query or mutation cache.
  const [link, setLink] = useState<{ url: string; expiresAt: string }>()
  const [copyFailed, setCopyFailed] = useState(false)
  const allowed = useServerActionsAllowed()
  useUpdateBlocker(!!link || busy)

  async function change(revoke: boolean) {
    if (busy || !allowed || !navigator.onLine) return
    setBusy(true)
    setCopyFailed(false)
    try {
      if (revoke) {
        await call(path, 'DELETE')
        setLink(undefined)
        toast.success(t('revoked', { name }))
      } else {
        const issued = await call<{ token: string; expiresAt: string }>(path, 'POST')
        setLink({
          url: location.origin + '/claim#t=' + encodeURIComponent(issued.token),
          expiresAt: issued.expiresAt,
        })
      }
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      await refreshGroups()
      setBusy(false)
    }
  }
  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      toast.success(t('copied'))
    } catch {
      setCopyFailed(true)
    }
  }
  return (
    <>
      <Button disabled={busy || !allowed} onClick={() => void change(false)}>
        {t(active ? 'replace' : 'invite')}
      </Button>
      {active && (
        <Button variant="secondary" disabled={busy || !allowed} onClick={() => void change(true)}>
          {t('revoke')}
        </Button>
      )}
      {link && active && (
        <Sheet
          open
          onClose={() => setLink(undefined)}
          busy={busy}
          title={t('privateFor', { name })}
        >
          <div className="gm-form invite-qr">
            <QRCodeSVG
              value={link.url}
              title={t('privateFor', { name })}
              marginSize={4}
              size={224}
              level="M"
            />
            <p>
              {t('expires', {
                expiry: new Date(link.expiresAt).toLocaleString(
                  i18n.language === 'vi' ? 'vi-VN' : 'en-US',
                ),
              })}
            </p>
            <input
              readOnly
              value={link.url}
              onFocus={(e) => e.target.select()}
              aria-label={t('private')}
            />
            {copyFailed && <p role="alert">{t('copyFailed')}</p>}
            <Button onClick={() => void copy(link.url)}>{t('copy')}</Button>
            <div className="gm-actions">
              <Button variant="secondary" onClick={() => setLink(undefined)}>
                {t('hide')}
              </Button>
              <Button
                variant="ghost"
                busy={busy}
                disabled={!allowed}
                onClick={() => void change(true)}
              >
                {t('revoke')}
              </Button>
            </div>
          </div>
        </Sheet>
      )}
    </>
  )
}
