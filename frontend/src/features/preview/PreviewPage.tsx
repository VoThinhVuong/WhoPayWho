import { EmailFields } from '../auth/EmailFields'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import i18n from '@/shared/i18n'
import { useNavigate, useSearchParams } from 'react-router'
import { ArrowRight, Eye, EyeOff, LockKeyhole, UserRound } from 'lucide-react'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/baloo-2'
import Friends from './Artwork'
import SampleScreens from './SampleScreens'
import './preview.css'

interface LoginProps {
  onSubmit: (username: string, password: string, register: boolean, fields?: FormData) => void
  busy: boolean
  submitDisabled?: boolean
  error: string
  sample?: boolean
  alternatives?: React.ReactNode
}

function Brand() {
  return (
    <div className="wp-brand">
      <svg aria-hidden="true" viewBox="0 0 40 40" fill="none">
        <path
          d="M4 11 13 30 20 17 27 30 36 11"
          stroke="currentColor"
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="20" cy="7" r="3" fill="currentColor" />
      </svg>
      WhoPayWho
    </div>
  )
}

function Credentials({ onSubmit, busy, submitDisabled, error, sample, alternatives }: LoginProps) {
  const { t } = useTranslation('auth', { i18n, lng: sample ? 'en' : undefined })
  const [register, setRegister] = useState(false)
  const [visible, setVisible] = useState(false)
  const [lastAction, setLastAction] = useState(false)
  const hint = useId()
  return (
    <section className="wp-credentials">
      <h1>{t(register ? 'register' : 'welcome')}</h1>
      <p>
        {sample
          ? 'Sample account · No real details needed.'
          : register
            ? t('registerIntro')
            : t('loginIntro')}
      </p>
      <form
        key={String(register)}
        autoComplete={sample ? 'off' : 'on'}
        onSubmit={(event) => {
          event.preventDefault()
          if (busy || submitDisabled) return
          setLastAction(register)
          if (sample) return onSubmit('', '', register)
          const fields = new FormData(event.currentTarget)
          onSubmit(String(fields.get('username')), String(fields.get('password')), register, fields)
        }}
      >
        <div>
          <label htmlFor={hint + '-user'}>{t('username')}</label>
          <span className="wp-field">
            <UserRound size={18} aria-hidden="true" />
            <input
              id={hint + '-user'}
              name="username"
              required
              autoCapitalize="none"
              spellCheck="false"
              autoComplete={sample ? 'off' : 'username'}
              defaultValue={sample ? 'minh_nguyen' : ''}
              readOnly={sample}
              placeholder={t('usernamePlaceholder')}
              aria-describedby={register ? hint + '-name' : undefined}
              maxLength={32}
              pattern={register ? '[A-Za-z0-9_]{3,32}' : undefined}
            />
          </span>
          {register && <small id={hint + '-name'}>{t('usernameHint')}</small>}
        </div>
        <div>
          <label htmlFor={hint}>{t('password')}</label>
          <span className="wp-field">
            <LockKeyhole size={18} aria-hidden="true" />
            <input
              id={hint}
              name="password"
              required
              type={visible ? 'text' : 'password'}
              defaultValue={sample ? 'Sample login only' : ''}
              readOnly={sample}
              placeholder={t('passwordPlaceholder')}
              aria-describedby={register ? hint + '-password' : undefined}
              minLength={register ? 15 : undefined}
              maxLength={128}
              autoComplete={sample ? 'off' : register ? 'new-password' : 'current-password'}
            />
            <button
              type="button"
              aria-label={t(visible ? 'hide' : 'show')}
              onClick={() => setVisible(!visible)}
            >
              {visible ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          </span>
          {register && <small id={hint + '-password'}>{t('passwordHint')}</small>}
        </div>
        {register && !sample && <EmailFields />}
        {error && (alternatives || lastAction === register) && <p role="alert">{error}</p>}
        <button className="wp-action" disabled={busy || submitDisabled}>
          {t(busy ? 'wait' : register ? 'register' : 'signIn')} <ArrowRight size={19} />
        </button>
      </form>
      {alternatives}
      <div className="wp-switch">
        {t(register ? 'existing' : 'new')}{' '}
        <button
          disabled={busy}
          onClick={() => {
            setVisible(false)
            setRegister(!register)
          }}
        >
          {t(register ? 'signIn' : 'register')}
        </button>
      </div>
    </section>
  )
}

export function LoginView(props: LoginProps) {
  const { t } = useTranslation('auth', { i18n, lng: props.sample ? 'en' : undefined })
  return (
    <main className="wp-screen wp-login">
      <div className="wp-frame">
        <Brand />
        <div className="wp-scene">
          <div className="wp-pitch">
            {t('tagline')}
            <br />
            <span>{t('taglineEnd')}</span>
          </div>
          <Friends />
        </div>
        <Credentials {...props} />
      </div>
    </main>
  )
}

export default function PreviewPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const screen = params.get('screen') ?? 'login'
  if (screen === 'login')
    return <LoginView sample busy={false} error="" onSubmit={() => navigate('?screen=groups')} />
  return (
    <main className="wp-screen wp-preview">
      <header>
        <Brand />
        <span>Sample group</span>
      </header>
      <SampleScreens key={screen} screen={screen} />
    </main>
  )
}
