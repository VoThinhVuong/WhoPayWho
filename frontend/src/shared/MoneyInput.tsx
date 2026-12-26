import { useState, type ComponentProps } from 'react'

// Accept a single currency's grouping convention. Never round an unfinished decimal.
export function parseMinor(text: string, currency: string): number | null {
  const raw = text.trim()
  let digits: string
  if (currency === 'VND') {
    if (!/^(?:\d+|[1-9]\d{0,2}(?:\.\d{3})+)(?:\s*(?:₫|VND))?$/.test(raw)) return null
    digits = raw.replace(/\D/g, '')
  } else if (currency === 'USD') {
    const match = /^(?:(?:\$|USD)\s*)?(\d+|[1-9]\d{0,2}(?:,\d{3})+)(?:\.(\d{1,2}))?$/.exec(raw)
    if (!match) return null
    digits = match[1].replaceAll(',', '') + (match[2] ?? '').padEnd(2, '0')
  } else return null
  const n = Number(digits)
  return Number.isSafeInteger(n) && (currency === 'VND' || n <= Number.MAX_SAFE_INTEGER / 2)
    ? n
    : null
}
export function minorText(minor: number, currency: string) {
  if (currency === 'VND') return String(minor)
  const digits = String(Math.abs(minor)).padStart(3, '0')
  return (minor < 0 ? '-' : '') + digits.slice(0, -2) + '.' + digits.slice(-2)
}
type Props = Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type'> & {
  value: string
  onChange: (value: string) => void
  currency: string
}
export function MoneyInput({ value, onChange, currency, onBlur, onFocus, ...rest }: Props) {
  const [editing, setEditing] = useState(false)
  const n = parseMinor(value, currency)
  const display =
    editing || n === null
      ? value
      : new Intl.NumberFormat(currency === 'VND' ? 'vi-VN' : 'en-US', {
          style: 'currency',
          currency,
        }).format(Number(minorText(n, currency)))
  return (
    <input
      {...rest}
      type="text"
      inputMode={currency === 'VND' ? 'numeric' : 'decimal'}
      value={display}
      onFocus={(e) => {
        setEditing(true)
        onFocus?.(e)
      }}
      onBlur={(e) => {
        setEditing(false)
        onBlur?.(e)
      }}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}
