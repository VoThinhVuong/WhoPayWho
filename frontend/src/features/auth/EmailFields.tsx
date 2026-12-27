import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { post } from './authApi'

export function verification(fields: FormData) {
  return { email: String(fields.get('email')), code: String(fields.get('code')) }
}

export function EmailFields({ reset = false }: { reset?: boolean }) {
  const { t } = useTranslation('auth')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  return (
    <div className="wpw-options">
      <label>
        Email
        <input type="email" name="email" autoComplete="email" required maxLength={254} />
      </label>
      <button
        type="button"
        disabled={busy}
        onClick={async (event) => {
          const email = event.currentTarget.form?.elements.namedItem('email') as HTMLInputElement
          if (!email.reportValidity()) return
          setBusy(true)
          setMessage('')
          try {
            await post(reset ? 'forgot-password' : 'send-verification', { email: email.value })
            setMessage(t(reset ? 'resetSent' : 'codeSent'))
          } catch {
            setMessage(t('sendFailed'))
          } finally {
            setBusy(false)
          }
        }}
      >
        {t('sendCode')}
      </button>
      <small role="status">{message}</small>
      <label>
        {t('emailCode')}
        <input name="code" required autoComplete="one-time-code" />
      </label>
    </div>
  )
}

export function PasswordHelp({ attach = false }: { attach?: boolean }) {
  const { t } = useTranslation('auth')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <details>
      <summary>{t(attach ? 'addEmail' : 'forgot')}</summary>
      <form
        className="wpw-options"
        onSubmit={async (event) => {
          event.preventDefault()
          const form = event.currentTarget
          const fields = new FormData(form)
          setBusy(true)
          try {
            await post(attach ? 'verify-email' : 'reset-password', {
              ...verification(fields),
              password: String(fields.get('password')),
            })
            form.reset()
            setMessage(t(attach ? 'verified' : 'resetDone'))
          } catch {
            setMessage(t('codeError'))
          } finally {
            setBusy(false)
          }
        }}
      >
        <EmailFields reset={!attach} />
        <label>
          {t(attach ? 'password' : 'newPassword')}
          <input
            name="password"
            type="password"
            required
            minLength={15}
            maxLength={128}
            autoComplete={attach ? 'current-password' : 'new-password'}
          />
        </label>
        <button disabled={busy}>{t(attach ? 'addEmail' : 'resetPassword')}</button>
        <p role="status">{message}</p>
      </form>
    </details>
  )
}
