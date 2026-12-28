import type { MoneyUnit } from '@/shared/currency'
import { minorText, parseMinor } from '@/shared/MoneyInput'
import type { EventForm, Schema } from './eventSchema'

export function today(d = new Date()) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}
export function initialForm(
  me: string,
  ids: string[],
  source?: Schema['EventResponse'],
  duplicate = false,
): EventForm {
  if (source?.conversion) source = { ...source, ...source.conversion }
  const magnitude = (value: number | string) => String(value).replace(/^-/, '')
  const participants = source?.participants ?? []
  return {
    title: source?.title ?? '',
    date: source && !duplicate ? source.date : today(),
    total: source ? magnitude(source.total) : '',
    refund: Number(source?.total) < 0,
    multiple: (source?.payments.length ?? 0) > 1,
    payments: source?.payments.map((p) => ({
      memberId: String(p.memberId),
      amount: magnitude(p.amount),
    })) ?? [{ memberId: me, amount: '' }],
    selected: source ? participants.map((p) => String(p.memberId)) : ids,
    split: source?.split ?? 'Equal',
    amounts: Object.fromEntries(participants.map((p) => [p.memberId, magnitude(p.value ?? 0)])),
    coverage: Object.fromEntries(participants.map((p) => [p.memberId, p.coveredBy ?? ''])),
    adjusted: source?.originalTotal != null || !!source?.itemization,
    subtotal: String(source?.originalTotal ?? source?.itemization?.subtotal ?? ''),
    items:
      source?.itemization?.items.map((i) => ({
        memberIds: [String(i.memberId)],
        amount: String(i.amount),
        label: i.label ?? '',
      })) ?? [],
  }
}

// Only called with validated fields. The API accepts decimal strings.
export function eventRequest(f: EventForm, currency: MoneyUnit): Schema['CreateEventRequest'] {
  const decimal = (text: string, signed = false, unit = currency) => {
    const n = parseMinor(text, unit)
    if (n === null) throw new Error('Invalid decimal')
    return minorText(signed && f.refund ? -n : n, unit)
  }
  const total = decimal(f.total, true)
  return {
    ...(typeof currency === 'string' ? {} : { rate: currency }),
    title: f.title.trim(),
    date: f.date,
    total,
    split: f.split,
    ...(!f.refund && (f.adjusted || f.split === 'Itemized')
      ? { originalTotal: decimal(f.subtotal) }
      : {}),
    payments: (f.multiple ? f.payments : f.payments.slice(0, 1)).map((p) => ({
      memberId: p.memberId,
      amount: f.multiple ? decimal(p.amount, true) : total,
    })),
    participants: f.selected.map((memberId) => ({
      memberId,
      coveredBy: f.coverage[memberId] || null,
      value:
        f.split === 'Percentage'
          ? decimal(f.amounts[memberId], false, 'USD')
          : f.split === 'Exact' || f.split === 'Proportional'
            ? decimal(f.amounts[memberId], f.split === 'Exact')
            : 0,
    })),
    ...(f.split === 'Itemized'
      ? {
          itemization: {
            subtotal: decimal(f.subtotal),
            items: f.items.flatMap(({ memberIds, amount, label }) =>
              memberIds.map((memberId) => ({ memberId, amount: decimal(amount), label })),
            ),
          },
        }
      : {}),
  }
}
