import { expect, it } from 'vitest'
import { parseMinor, minorText } from '@/shared/MoneyInput'
import { returnPath } from '@/shared/returnPath'
import { initialForm, eventRequest, today } from './eventMapper'
import { eventSchema } from './eventSchema'
import i18n from '@/shared/i18n'
import './eventTranslations'

it('accepts currency-specific paste, preserves cents and rejects ambiguous input', () => {
  expect(parseMinor('1.500.000 ₫', 'VND')).toBe(1500000)
  expect(parseMinor('$1,500.50', 'USD')).toBe(150050)
  expect(parseMinor('1500.5', 'USD')).toBe(150050)
  expect(minorText(-1, 'USD')).toBe('-0.01')
  for (const text of ['1,2', '1.234', '1.', '-1', '1e3', '1.000,00', '9999999999999999999'])
    expect(parseMinor(text, 'USD')).toBeNull()
  for (const text of ['0.001', '1,000', '5.5', '$1', '12.34.567'])
    expect(parseMinor(text, 'VND')).toBeNull()
})
const base = { ...initialForm('2', ['1', '2']), title: 'Lunch', total: '100', refund: true }
const schema = eventSchema('VND', [
  { id: '1', name: 'A' },
  { id: '2', name: 'B' },
])
it('signs refunds without negating percentages or weights and omits inactive items', () => {
  for (const split of ['Equal', 'Exact', 'Percentage', 'Proportional'] as const) {
    const values = {
      ...base,
      split,
      amounts: split === 'Percentage' ? { 1: '33.33', 2: '66.67' } : { 1: '20', 2: '80' },
      items: [{ memberIds: ['1'], label: 'old', amount: '50' }],
    }
    const request = eventRequest(schema.parse(values), 'VND')
    expect(request.total).toBe('-100')
    expect(request.payments).toEqual([{ memberId: '2', amount: '-100' }])
    expect(request.participants[0].value).toEqual(
      { Equal: 0, Exact: '-20', Percentage: '33.33', Proportional: '20' }[split],
    )
    expect(request.itemization).toBeUndefined()
  }
})
it('validates coverage, excluded payers, exact cents and full item allocation', () => {
  const f = {
    ...base,
    refund: false,
    selected: ['1'],
    coverage: { 1: '2' },
    total: '0.30',
    multiple: true,
    payments: [
      { memberId: '1', amount: '0.1' },
      { memberId: '2', amount: '0.2' },
    ],
  }
  const usd = eventSchema('USD', [
    { id: '1', name: 'A' },
    { id: '2', name: 'B' },
  ])
  expect(usd.safeParse(f).success).toBe(true)
  expect(usd.safeParse({ ...f, total: '0.31' }).success).toBe(false)
  expect(usd.safeParse({ ...f, selected: ['1', '2'], coverage: { 1: 2, 2: 1 } }).success).toBe(
    false,
  )
  const items = {
    ...base,
    refund: false,
    split: 'Itemized',
    subtotal: '90',
    items: [{ memberIds: ['2'], amount: '90', label: 'Tea' }],
    selected: [],
  }
  expect(schema.safeParse(items).success).toBe(true)
  for (const subtotal of ['89', '91'])
    expect(schema.safeParse({ ...items, subtotal }).success).toBe(false)
})
it('expands per-person prices and restores one item per saved owner', () => {
  const ids = ['1', '2', '3', '4', '5']
  const usd = eventSchema(
    'USD',
    ids.map((id) => ({ id, name: String(id) })),
  )
  const f = {
    ...base,
    refund: false,
    total: '30',
    split: 'Itemized',
    subtotal: '30',
    selected: [],
    items: [
      { memberIds: ['1'], amount: '10', label: 'Juice' },
      { memberIds: ['2', '3', '4', '5'], amount: '5', label: 'Tea' },
    ],
  }
  const request = eventRequest(usd.parse(f), 'USD')
  expect(request.itemization?.items).toEqual(
    ids.map((memberId) => ({
      memberId,
      amount: memberId === '1' ? '10.00' : '5.00',
      label: memberId === '1' ? 'Juice' : 'Tea',
    })),
  )
  const saved = { ...request, itemization: request.itemization!, id: '1', isAccountedFor: false }
  const reopened = initialForm('2', ids, saved)
  expect(reopened.items.map((i) => i.memberIds)).toEqual(ids.map((id) => [id]))
  expect(eventRequest(reopened, 'USD')).toEqual(request)
  expect(usd.safeParse({ ...f, subtotal: '29.99' }).success).toBe(false)
  for (const memberIds of [[], [1, 1], [99]])
    expect(
      usd.safeParse({ ...f, selected: ids, items: [{ ...f.items[0], memberIds }] }).success,
    ).toBe(false)
})
it('duplicates inputs without the old date or checked state', () => {
  const saved = {
    ...eventRequest(base, 'VND'),
    itemization: null,
    id: '99',
    date: '2020-01-01',
    isAccountedFor: true,
  }
  const duplicate = initialForm('3', ['1', '2', '3'], saved, true)
  expect(duplicate.date).toBe(today())
  expect(duplicate.selected).toEqual(['1', '2'])
  expect(eventRequest(duplicate, 'VND')).toEqual(eventRequest(base, 'VND'))
  expect(initialForm('3', [], saved).date).toBe(saved.date)
})
it('allows only local event destinations and localizes event errors', () => {
  for (const tail of [
    'new',
    '00000000-0000-4000-8000-000000000002',
    '00000000-0000-4000-8000-000000000002/edit',
    '00000000-0000-4000-8000-000000000002/duplicate',
  ]) {
    const path = '/g/00000000-0000-4000-8000-000000000001/events/' + tail
    expect(returnPath(path)).toBe(path)
  }
  for (const path of [
    '//host',
    '/g/00000000-0000-4000-8000-000000000001/events/00000000-0000-4000-8000-000000000002/delete',
    '/g/00000000-0000-4000-8000-000000000001/events/00000000-0000-4000-8000-000000000002/edit?next=//host',
  ])
    expect(returnPath(path)).toBe('/')
  expect(i18n.t('events:percentage_sum', { lng: 'vi' })).toMatch(/Tổng/)
  expect(i18n.t('events:percentage_sum', { lng: 'en' })).toMatch(/Percentages/)
})

it('keeps the final payment and validates the optional original total', () => {
  const form = { ...base, refund: false, adjusted: true, subtotal: '120' }
  const request = eventRequest(schema.parse(form), 'VND')
  expect(request.originalTotal).toBe('120')
  expect(request.payments[0].amount).toBe('100')
  expect(request.itemization).toBeUndefined()
  expect(eventRequest({ ...form, adjusted: false }, 'VND').originalTotal).toBeUndefined()
  expect(schema.safeParse({ ...form, subtotal: '0' }).success).toBe(false)
  const proportional = { ...form, split: 'Proportional', amounts: { 1: '80', 2: '40' } }
  expect(schema.safeParse(proportional).success).toBe(true)
  expect(schema.safeParse({ ...proportional, subtotal: '125' }).success).toBe(false)
})

it('restores foreign source prices for item edits without converting twice', () => {
  const rate = {
    code: 'JPY',
    name: 'Yen',
    symbol: '¥',
    quantity: 100,
    vndRate: 17500,
    decimalPlaces: 0,
  }
  const source = {
    id: '1',
    isAccountedFor: false,
    title: 'Tea',
    date: '2026-12-26',
    total: 17500,
    split: 'Itemized' as const,
    payments: [{ memberId: '2', amount: 17500 }],
    participants: [],
    itemization: { subtotal: 21000, items: [{ memberId: '1', amount: 21000, label: 'Tea' }] },
    conversion: {
      rate,
      total: 100,
      originalTotal: 120,
      payments: [{ memberId: '2', amount: 100 }],
      participants: [],
      itemization: { subtotal: 120, items: [{ memberId: '1', amount: 120, label: 'Tea' }] },
    },
  }
  const form = initialForm('2', ['1', '2'], source)
  expect(form.total).toBe('100')
  expect(form.items[0].amount).toBe('120')
  expect(eventRequest(form, rate)).toMatchObject({
    total: '100',
    originalTotal: '120',
    rate,
    itemization: { subtotal: '120' },
  })
  expect(parseMinor('1.5', rate)).toBeNull()
})
