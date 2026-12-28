import type { MoneyUnit } from '@/shared/currency'
import { z } from 'zod'
import type { UseFormReturn } from 'react-hook-form'
import type { components } from '@/shared/contracts'
import { parseMinor } from '@/shared/MoneyInput'

export type Schema = components['schemas']
export type Member = { id: string; name: string }
const payment = z.object({ memberId: z.string(), amount: z.string() })
const fields = z.object({
  title: z.string(),
  date: z.string(),
  total: z.string(),
  refund: z.boolean(),
  multiple: z.boolean(),
  payments: z.array(payment),
  split: z.enum(['Equal', 'Exact', 'Percentage', 'Proportional', 'Itemized']),
  selected: z.array(z.string()),
  amounts: z.record(z.string(), z.string()),
  coverage: z.record(z.string(), z.string()),
  adjusted: z.boolean().optional(),
  subtotal: z.string(),
  items: z.array(
    z.object({ memberIds: z.array(z.string()), amount: z.string(), label: z.string() }),
  ),
})
export type EventForm = z.infer<typeof fields>
export type EditorProps = {
  form: UseFormReturn<EventForm>
  values: EventForm
  members: Member[]
  currency: MoneyUnit
  me: string
}

export function eventSchema(currency: MoneyUnit, members: Member[]) {
  const ids = new Set(members.map((m) => m.id))
  return fields.superRefine((f, ctx) => {
    function issue(message: string, ...path: (string | number)[]) {
      ctx.addIssue({ code: 'custom', message, path })
    }
    const money = (s: string) => parseMinor(s, currency)
    if (!f.title.trim()) issue('title', 'title')
    if (!z.iso.date().safeParse(f.date).success || f.date.startsWith('0000')) issue('date', 'date')
    const total = money(f.total)
    if (!total) issue('total', 'total')
    const payments = f.multiple ? f.payments : f.payments.slice(0, 1)
    if (!payments.length || new Set(payments.map((p) => p.memberId)).size !== payments.length)
      issue('duplicate_payer', 'payments')
    let paid = 0
    payments.forEach((p, i) => {
      if (!ids.has(p.memberId)) issue('unknown_member', 'payments', i)
      if (f.multiple) {
        const n = money(p.amount)
        if (!n) issue('payment_sign', 'payments', i)
        paid += n ?? 0
      }
    })
    if (f.multiple && paid !== total) issue('payment_sum', 'payments')
    if (!f.selected.length && f.split !== 'Itemized') issue('participants', 'selected')
    if (new Set(f.selected).size !== f.selected.length) issue('duplicate_participant', 'selected')
    let sum = 0
    for (const id of f.selected) {
      const by = f.coverage[id]
      if (!ids.has(id) || (by && !ids.has(by))) issue('unknown_member', 'selected', id)
      if (by === id) issue('self_cover', 'coverage', id)
      else if (by && f.selected.includes(by) && f.coverage[by]) issue('cover_chain', 'coverage', id)
      if (f.split === 'Equal' || f.split === 'Itemized') continue
      const raw = f.amounts[id] ?? ''
      const percent = f.split === 'Percentage'
      const value = percent
        ? /^\d+(?:\.\d{1,2})?$/.test(raw)
          ? parseMinor(raw, 'USD')
          : null
        : money(raw)
      if (value === null)
        issue(percent ? 'percentage_precision' : 'currency_precision', 'amounts', id)
      sum += value ?? 0
    }
    if (f.split === 'Exact' && sum !== total) issue('exact_sum', 'amounts')
    if (f.split === 'Percentage' && sum !== 10000) issue('percentage_sum', 'amounts')
    if (f.split === 'Proportional' && !sum) issue('proportional_sum', 'amounts')
    const subtotal = money(f.subtotal)
    if (!f.refund && (f.adjusted || f.split === 'Itemized')) {
      if (!subtotal) issue('subtotal', 'subtotal')
      else if (f.split === 'Proportional' && sum !== subtotal) issue('subtotal_sum', 'amounts')
    }
    if (f.split === 'Itemized') {
      if (f.refund) issue('itemized_refund', 'split')
      let items = 0
      f.items.forEach((item, i) => {
        const n = money(item.amount)
        if (!n) issue('positive_amount', 'items', i)
        if (!item.memberIds.length) issue('item_people', 'items', i)
        if (item.memberIds.some((id) => !ids.has(id))) issue('unknown_member', 'items', i)
        if (new Set(item.memberIds).size !== item.memberIds.length)
          issue('duplicate_participant', 'items', i)
        items += (n ?? 0) * item.memberIds.length
      })
      if (subtotal && items > subtotal) issue('items_exceed_subtotal', 'items')
      if (subtotal && items < subtotal && !f.selected.length)
        issue('remainder_participants', 'selected')
    }
  })
}
