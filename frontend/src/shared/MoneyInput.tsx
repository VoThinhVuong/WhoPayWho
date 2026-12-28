import './moneyInput.css'
import { placesFor, formatForeign, vndAmount, type MoneyUnit } from './currency'
import { useEffect, useLayoutEffect, useRef, useState, type ComponentProps } from 'react'

// Accept a single currency's grouping convention. Never round an unfinished decimal.
export function parseMinor(text: string, currency: MoneyUnit): number | null {
  const raw = text.trim()
  let digits: string
  if (currency === 'VND') {
    if (!/^(?:\d+|[1-9]\d{0,2}(?:\.\d{3})+)(?:\s*(?:₫|VND))?$/.test(raw)) return null
    digits = raw.replace(/\D/g, '')
  } else if (typeof currency !== 'string') {
    const places = placesFor(currency)
    const match = /^(\d+|[1-9]\d{0,2}(?:,\d{3})+)(?:\.(\d+))?$/.exec(raw)
    if (!match || (match[2]?.length ?? 0) > places) return null
    digits = match[1].replaceAll(',', '') + (match[2] ?? '').padEnd(places, '0')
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
export function minorText(minor: number, currency: MoneyUnit) {
  const places = placesFor(currency)
  if (!places) return String(minor)
  const digits = String(Math.abs(minor)).padStart(places + 1, '0')
  return (minor < 0 ? '-' : '') + digits.slice(0, -places) + '.' + digits.slice(-places)
}
type Props = Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type'> & {
  value: string
  onChange: (value: string) => void
  currency: MoneyUnit
}
function groupDigits(value: string, separator: string) {
  const [whole, fraction] = separator === ',' ? value.split('.') : [value]
  return (
    whole.replace(/\B(?=(\d{3})+(?!\d))/g, separator) +
    (fraction === undefined ? '' : '.' + fraction)
  )
}

export function MoneyInput({ value, onChange, currency, onBlur, onFocus, ...rest }: Props) {
  const [editing, setEditing] = useState(false)
  const [suggest, setSuggest] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const caret = useRef<number | null>(null)
  // Blur precedes click. Collapsing the chips on pointer-down can move the next control.
  const pressing = useRef(false)
  const wrapper = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!suggest) return
    function down() {
      pressing.current = true
    }
    let timer: number | undefined
    function release() {
      pressing.current = false
      timer = window.setTimeout(() => {
        if (!wrapper.current?.contains(document.activeElement)) setSuggest(false)
      }, 0)
    }
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('pointerup', release, true)
    document.addEventListener('pointercancel', release, true)
    return () => {
      pressing.current = false
      window.clearTimeout(timer)
      document.removeEventListener('pointerdown', down, true)
      document.removeEventListener('pointerup', release, true)
      document.removeEventListener('pointercancel', release, true)
    }
  }, [suggest])
  const vnd = currency === 'VND'
  const separator = vnd ? '.' : ','
  const clean = (s: string) => s.replaceAll(separator, '')
  const places = placesFor(currency)
  const valid = (s: string) =>
    !places
      ? /^\d*$/.test(s)
      : /^\d*(?:\.\d*)?$/.test(s) && (s.split('.')[1]?.length ?? 0) <= places
  const n = parseMinor(value, currency)
  const raw = valid(value) ? value : n === null ? value : minorText(n, currency)
  const display =
    !editing && n !== null
      ? typeof currency !== 'string'
        ? formatForeign(minorText(n, currency), currency)
        : new Intl.NumberFormat(vnd ? 'vi-VN' : 'en-US', { style: 'currency', currency }).format(
            Number(minorText(n, currency)),
          )
      : valid(raw)
        ? groupDigits(raw, separator)
        : raw
  useLayoutEffect(() => {
    if (caret.current !== null) {
      input.current?.setSelectionRange(caret.current, caret.current)
      caret.current = null
    }
  })
  const options =
    vnd && suggest && n && !rest.disabled && !rest.readOnly
      ? [1000, 10000, 1000000].map((f) => n * f).filter(Number.isSafeInteger)
      : []
  return (
    <span
      ref={wrapper}
      className="money-input"
      onBlur={(e) => {
        if (!pressing.current && !e.currentTarget.contains(e.relatedTarget)) setSuggest(false)
      }}
    >
      <input
        {...rest}
        ref={input}
        type="text"
        inputMode={!places ? 'numeric' : 'decimal'}
        value={display}
        onFocus={(e) => {
          setEditing(true)
          onFocus?.(e)
        }}
        onBlur={(e) => {
          setEditing(false)
          onBlur?.(e)
        }}
        onChange={(e) => {
          const text = e.target.value
          const pos = e.target.selectionStart ?? text.length
          const kind = (e.nativeEvent as InputEvent).inputType
          let next = clean(text)
          let offset = clean(text.slice(0, pos)).length
          // Only strip grouping from an edited number. Validate pasted separators before normalizing.
          if (
            kind === 'insertFromPaste' ||
            kind === 'insertFromDrop' ||
            !valid(next) ||
            (!kind && text.includes(separator))
          ) {
            const parsed = parseMinor(text, currency)
            next = parsed === null ? text : minorText(parsed, currency)
            offset = next.length
          } else if (
            next === raw &&
            text.length === display.length - 1 &&
            kind?.startsWith('delete')
          ) {
            // Removing just a separator should delete the adjacent digit instead.
            if (kind === 'deleteContentBackward') offset--
            next = next.slice(0, offset) + next.slice(offset + 1)
          }
          if (valid(next)) {
            const formatted = groupDigits(next, separator)
            let index = 0
            for (let count = 0; count < offset && index < formatted.length; index++) {
              if (formatted[index] !== separator) count++
            }
            caret.current = index
          }
          setSuggest(vnd)
          onChange(next)
        }}
      />
      {typeof currency !== 'string' && n !== null && (
        <small className="money-equivalent">
          ≈ {vndAmount(n, currency).toLocaleString('vi-VN')} ₫
        </small>
      )}
      {options.length > 0 && (
        <span className="money-suggestions">
          {options.map((amount) => (
            <button
              type="button"
              key={amount}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                input.current?.focus()
                setSuggest(false)
                onChange(String(amount))
              }}
            >
              {amount.toLocaleString('vi-VN')} ₫
            </button>
          ))}
        </span>
      )}
    </span>
  )
}
