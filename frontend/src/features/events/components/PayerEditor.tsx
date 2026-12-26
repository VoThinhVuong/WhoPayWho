import { useTranslation } from 'react-i18next'
import { Plus, X } from 'lucide-react'
import { MoneyInput, minorText, parseMinor } from '@/shared/MoneyInput'
import { Button, Money } from '@/shared/ui'
import type { EditorProps } from '../eventSchema'
import '../editorTranslations'
import '../editor.css'

export function PayerEditor({ form, values, members, currency, me }: EditorProps) {
  const { t } = useTranslation('editor')
  const { payments, multiple, refund } = values
  const used = new Set(payments.map((p) => p.memberId))
  const next = members.find((member) => !used.has(member.id))
  const total = parseMinor(values.total, currency)
  const parsed = payments.map((p) => (p.amount.trim() ? parseMinor(p.amount, currency) : 0))
  const sum = parsed.reduce<number>((n, amount) => n + (amount ?? 0), 0)
  const remaining =
    total !== null && Number.isSafeInteger(sum) && !parsed.includes(null) ? total - sum : null
  const name = (id: number) =>
    me === id ? t('shell:you') : (members.find((m) => m.id === id)?.name ?? t('unavailable'))
  const title = t(refund ? 'received' : 'paid')
  function update(index: number, patch: Partial<(typeof payments)[number]>) {
    form.setValue(
      'payments',
      payments.map((p, i) => (i === index ? { ...p, ...patch } : p)),
    )
  }
  function setPayments(rows: typeof payments) {
    form.setValue('payments', rows)
    form.setValue('multiple', rows.length > 1)
  }
  return (
    <section className="event-card ev-payers">
      <h2>{title}</h2>
      {payments.map(({ memberId, amount }, index) => {
        const assign = remaining === null ? null : remaining + (parsed[index] ?? 0)
        return (
          <div className="ev-payer" key={index}>
            <select
              aria-label={multiple ? title + ' ' + (index + 1) : title}
              value={memberId}
              onChange={(e) => update(index, { memberId: Number(e.target.value) })}
            >
              {!members.some((m) => m.id === memberId) && (
                <option value={memberId} disabled>
                  {t('unavailable')}
                </option>
              )}
              {members
                .filter((m) => m.id === memberId || !used.has(m.id))
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id === me ? t('shell:you') : m.name}
                  </option>
                ))}
            </select>
            {multiple && (
              <>
                <Button
                  variant="ghost"
                  aria-label={t('remove', { name: name(memberId) })}
                  onClick={() => setPayments(payments.filter((_, i) => i !== index))}
                >
                  <X size={18} />
                </Button>
                <MoneyInput
                  currency={currency}
                  value={amount}
                  required
                  aria-label={t(refund ? 'receivedAmount' : 'amount', { name: name(memberId) })}
                  onChange={(value) => update(index, { amount: value })}
                />
                <Button
                  variant="ghost"
                  disabled={assign === null || assign <= 0 || remaining === 0}
                  aria-label={t('assignTo', { name: name(memberId) })}
                  onClick={() =>
                    assign !== null && update(index, { amount: minorText(assign, currency) })
                  }
                >
                  {t('assign')}
                </Button>
              </>
            )}
          </div>
        )
      })}
      {multiple && (
        <div className="ev-line">
          {t('remaining')}
          {remaining === null ? (
            '—'
          ) : (
            <Money currency={currency} amount={minorText(remaining, currency)} />
          )}
        </div>
      )}
      {next && (
        <Button
          variant="ghost"
          onClick={() => setPayments([...payments, { memberId: next.id, amount: '' }])}
        >
          <Plus size={18} />
          {multiple
            ? t(refund ? 'addRecipient' : 'add')
            : t(refund ? 'multipleRecipients' : 'multiple')}
        </Button>
      )}
    </section>
  )
}
