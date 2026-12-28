import { type ComponentProps, type ReactNode } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { ArrowLeft, LoaderCircle } from 'lucide-react'
import { cva } from 'class-variance-authority'
import { twMerge } from 'tailwind-merge'
import { useConnection } from './connection'
import './ui.css'

type Content = { children?: ReactNode }
export function PageHeader({
  title,
  back,
  onBack,
  children,
}: Content & { title: string; back?: string; onBack?: () => void }) {
  const { t } = useTranslation('shell')
  return (
    <header className="gp-header">
      {back && (
        <Link
          to={back}
          aria-label={t('back')}
          onClick={(event) => {
            if (
              onBack &&
              event.button === 0 &&
              !event.metaKey &&
              !event.ctrlKey &&
              !event.altKey &&
              !event.shiftKey
            ) {
              event.preventDefault()
              onBack()
            }
          }}
        >
          <ArrowLeft />
        </Link>
      )}
      <h1>{title}</h1>
      {children}
    </header>
  )
}

const button = cva('gp-btn', {
  variants: {
    variant: {
      primary: 'gp-primary',
      secondary: 'gp-secondary',
      danger: 'gp-danger',
      ghost: 'gp-ghost',
    },
  },
  defaultVariants: { variant: 'primary' },
})
export function Button({
  busy,
  variant,
  className,
  children,
  disabled,
  type = 'button',
  ...props
}: ComponentProps<'button'> & {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost'
  busy?: boolean
}) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || busy}
      aria-busy={busy}
      className={twMerge(button({ variant }), className)}
    >
      {busy && <LoaderCircle className="animate-spin" size={17} aria-hidden />}
      {children}
    </button>
  )
}

import { type MoneyUnit, formatForeign } from './currency'
const formats = {
  VND: new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }),
  USD: new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }),
}
export function formatMoney(amount: number | string, currency: MoneyUnit) {
  if (typeof currency !== 'string') return formatForeign(amount, currency)
  const format = currency === 'VND' ? formats.VND : currency === 'USD' ? formats.USD : null
  return format && Number.isFinite(Number(amount)) ? format.format(Number(amount)) : '—'
}
export function Money({ amount, currency }: { amount: number | string; currency: MoneyUnit }) {
  return <span className="gp-money">{formatMoney(amount, currency)}</span>
}
export function Avatar({ name }: { name: string }) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join('')
    .toUpperCase()
  return (
    <span
      className="gp-avatar"
      aria-hidden
      style={{ background: ['#ffec96', '#ffbdb3', '#bbf4d8', '#cde9ff'][name.length % 4] }}
    >
      {initials}
    </span>
  )
}
export function Skeleton() {
  const { t } = useTranslation('shell')
  const phase = useConnection()?.phase
  if (phase === 'offline' || phase === 'failed') return null
  return (
    <div role="status" className="gp-skeleton">
      <span className="sr-only">{t('loading')}</span>
    </div>
  )
}
export function EmptyState({ children }: Content) {
  return <div className="gp-empty">{children}</div>
}
export function AmountCard({ label, children }: Content & { label: string }) {
  return (
    <article className="gp-amount">
      <h2>{label}</h2>
      {children}
    </article>
  )
}
