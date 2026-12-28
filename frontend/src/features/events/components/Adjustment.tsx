import { vndAmount, type MoneyUnit } from '@/shared/currency'
import { useTranslation } from 'react-i18next'
import { minorText, parseMinor } from '@/shared/MoneyInput'
import { Money } from '@/shared/ui'

export function Adjustment({
  original,
  total,
  currency,
}: {
  original: string
  total: string
  currency: MoneyUnit
}) {
  const { t, i18n } = useTranslation('editor')
  const before = parseMinor(original, currency)
  const after = parseMinor(total, currency)
  if (!before || !after || before === after) return null
  const delta = after - before
  const rate = new Intl.NumberFormat(i18n.language, {
    style: 'percent',
    maximumFractionDigits: 2,
  }).format(Math.abs(delta) / before)
  return (
    <div className="ev-line" aria-live="polite">
      {t(delta < 0 ? 'discount' : 'fees')} ({rate})
      <Money amount={minorText(delta, currency)} currency={currency} />
      {typeof currency !== 'string' && (
        <small>
          ≈ {(vndAmount(after, currency) - vndAmount(before, currency)).toLocaleString('vi-VN')} ₫
        </small>
      )}
    </div>
  )
}
