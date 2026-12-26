import { useTranslation } from 'react-i18next'
import { MoneyInput, parseMinor, minorText } from '@/shared/MoneyInput'
import { Money } from '@/shared/ui'
import type { EditorProps } from '../eventSchema'

export function SplitValue({
  form,
  values,
  currency,
  id,
  name,
}: EditorProps & { id: number; name: string }) {
  const { t } = useTranslation('split')
  const { split, amounts } = values
  if (split === 'Equal' || split === 'Itemized') return null
  const value = amounts[id] ?? ''
  const change = (input: string) => form.setValue('amounts', { ...amounts, [id]: input })
  if (split === 'Percentage')
    return (
      <span className="ev-percentage">
        <input
          aria-label={t('percentage', { name })}
          inputMode="decimal"
          value={value}
          onChange={(e) => change(e.target.value)}
        />
        %
      </span>
    )
  return (
    <MoneyInput
      aria-label={t(split === 'Exact' ? 'amount' : 'weight', { name })}
      value={value}
      onChange={change}
      currency={currency}
    />
  )
}

export function SplitSummary({ values, currency }: EditorProps) {
  const { t } = useTranslation('split')
  const { split, items, amounts, selected, subtotal, total } = values
  if (split === 'Equal') return null
  const percentage = split === 'Percentage'
  const unit = percentage ? 'USD' : currency
  const itemized = split === 'Itemized'
  const proportional = split === 'Proportional'
  const target = percentage ? 10000 : parseMinor(itemized ? subtotal : total, currency)
  if (!proportional && target === null) return null
  const inputs = itemized
    ? items.flatMap((item) => item.memberIds.map(() => item.amount))
    : selected.map((id) => amounts[id])
  let sum = 0
  for (const input of inputs) {
    if (!input) continue
    if (percentage && !/^\d+(?:\.\d{1,2})?$/.test(input)) return null
    const minor = parseMinor(input, unit)
    if (minor === null || !Number.isSafeInteger(sum + minor)) return null
    sum += minor
  }
  const result = proportional ? sum : (target ?? 0) - sum
  const label = proportional ? 'basis' : result < 0 ? 'over' : itemized ? 'remainder' : 'remaining'
  return (
    <div className="ev-remainder" data-over={result < 0} aria-live="polite">
      {t(label)}
      {percentage ? (
        <strong>{minorText(Math.abs(result), unit)}%</strong>
      ) : (
        <Money amount={minorText(Math.abs(result), unit)} currency={currency} />
      )}
    </div>
  )
}
