import { useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { browserState, deferUpdate, offerInstallation, requestUpdate, subscribe } from './browser'
import './pwa.css'

function UpdateControls({ showLater }: { showLater: boolean }) {
  const { t } = useTranslation('pwa')
  const { prepared, updateState } = useSyncExternalStore(subscribe, browserState)
  return (
    <>
      <p>{t('updateReady')}</p>
      <div className="pwa-actions">
        <button
          type="button"
          onClick={requestUpdate}
          disabled={prepared || updateState === 'checking'}
        >
          {t('update')}
        </button>
        {showLater && (
          <button
            type="button"
            onClick={deferUpdate}
            disabled={prepared || updateState === 'checking'}
          >
            {t('later')}
          </button>
        )}
      </div>
      <p className="pwa-status" role="status">
        {updateState !== 'idle' && t(updateState)}
      </p>
    </>
  )
}

export function UpdateBanner() {
  const { updateReady, deferred } = useSyncExternalStore(subscribe, browserState)
  return updateReady && !deferred ? (
    <aside className="pwa-banner" aria-label="WhoPayWho">
      <UpdateControls showLater />
    </aside>
  ) : null
}

export function InstallationHelp({ account = false }: { account?: boolean }) {
  const { t } = useTranslation('pwa')
  const { installPrompt, standalone, updateReady, deferred } = useSyncExternalStore(
    subscribe,
    browserState,
  )
  const ios =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const chromium = /Chrome|Chromium|Edg|SamsungBrowser/.test(navigator.userAgent)
  return (
    <>
      {!standalone && (
        <details className="pwa-help">
          <summary>{t('installHelp')}</summary>
          {installPrompt ? (
            <button type="button" onClick={() => void offerInstallation()}>
              {t('install')}
            </button>
          ) : (
            <p>{t(ios ? 'ios' : chromium ? 'chromium' : 'unavailable')}</p>
          )}
        </details>
      )}
      {account && updateReady && deferred && (
        <section className="pwa-help" aria-label={t('updateReady')}>
          <UpdateControls showLater={false} />
        </section>
      )}
    </>
  )
}
