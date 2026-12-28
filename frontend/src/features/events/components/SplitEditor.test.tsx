import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useForm, useWatch } from 'react-hook-form'
import { beforeEach, expect, it } from 'vitest'
import i18n from '@/shared/i18n'
import type { EventForm } from '../eventSchema'
import { EventBasics } from './EventBasics'
import { SplitEditor, splitName } from './SplitEditor'

const members = [
  { id: '7', name: 'Alex' },
  { id: '12', name: 'An' },
  { id: '91', name: 'Lan' },
]

function Fixture({
  refund = false,
  people = members,
}: {
  refund?: boolean
  people?: typeof members
}) {
  const form = useForm<EventForm>({
    defaultValues: {
      title: 'Cafe',
      date: '2026-12-26',
      total: '100',
      refund,
      multiple: false,
      payments: [{ memberId: '7', amount: '' }],
      selected: ['7', '12', '91'],
      amounts: {},
      coverage: {},
      subtotal: '',
      items: [],
      split: 'Equal',
    },
  })
  const values = useWatch({ control: form.control }) as EventForm
  const props = { form, values, members: people, me: '7', currency: 'VND' }
  return (
    <>
      <EventBasics {...props} />
      <SplitEditor {...props} />
    </>
  )
}

beforeEach(async () => {
  await i18n.changeLanguage('en')
})

it('keeps participant choices through additions and switches and counts only selected amounts', async () => {
  const user = userEvent.setup()
  const { rerender } = render(<Fixture />)
  const method = screen.getByLabelText('Split method')
  expect(method).toHaveValue('Equal')
  await user.click(screen.getByRole('checkbox', { name: 'Lan' }))
  rerender(<Fixture people={[...members, { id: '40', name: 'Kim' }]} />)
  expect(screen.getByRole('checkbox', { name: 'Kim' })).not.toBeChecked()
  await user.selectOptions(method, 'Exact')
  expect(screen.queryByLabelText('Amount for Lan')).toBeNull()
  await user.type(screen.getByLabelText('Amount for An'), '42')
  expect(screen.getByText('Remaining')).toHaveTextContent('58 ₫')
  await user.click(screen.getByRole('checkbox', { name: 'An' }))
  expect(screen.getByText('Remaining')).toHaveTextContent('100 ₫')
  await user.click(screen.getByRole('button', { name: 'Select all' }))
  expect(screen.getByRole('checkbox', { name: 'Kim' })).toBeChecked()
  await user.selectOptions(method, 'Percentage')
  expect(screen.getByLabelText('Percentage for An')).toHaveValue('')
  await user.type(screen.getByLabelText('Percentage for An'), '33.33')
  expect(screen.getByText('Remaining')).toHaveTextContent('66.67%')
  await user.type(screen.getByLabelText('Percentage for You'), '67')
  expect(screen.getByText('Over by')).toHaveTextContent('0.33%')
  await user.selectOptions(method, 'Proportional')
  await user.type(screen.getByLabelText('Original subtotal for You'), '120')
  expect(screen.getByText('Combined subtotals')).toHaveTextContent('120 ₫')
})

it('allows personal items to cover the whole bill and retain their owners when rows move', async () => {
  const user = userEvent.setup()
  render(<Fixture />)
  await user.selectOptions(screen.getByLabelText('Split method'), 'Itemized')
  await user.type(screen.getByLabelText('Original subtotal'), '90')
  await user.click(screen.getByText('Clear all'))
  await user.click(screen.getByText('Add item'))
  await user.type(screen.getByLabelText('Item price'), '10')
  expect(screen.getByText('Shared remainder')).toHaveTextContent('80 ₫')
  const first = within(screen.getByRole('group', { name: 'Item 1' }))
  await user.click(first.getByText('Invert selection'))
  expect(first.getByLabelText('You')).not.toBeChecked()
  expect(screen.getByText('Shared remainder')).toHaveTextContent('70 ₫')
  await user.click(first.getByText('Select all'))
  expect(screen.getByText('Shared remainder')).toHaveTextContent('60 ₫')
  await user.click(first.getByText('Clear all'))
  await user.click(first.getByLabelText('You'))
  await user.click(screen.getByText('Add item'))
  const second = within(screen.getByRole('group', { name: 'Item 2' }))
  await user.click(second.getByLabelText('You'))
  await user.click(second.getByLabelText('An'))
  await user.type(second.getByLabelText('Label (optional)'), 'Cake')
  await user.type(second.getByLabelText('Item price'), '90')
  expect(screen.getByText('Over by')).toHaveTextContent('10 ₫')
  await user.click(screen.getByLabelText('Remove item 1'))
  expect(within(screen.getByRole('group', { name: 'Item 1' })).getByLabelText('An')).toBeChecked()
  expect(screen.getByLabelText('Label (optional)')).toHaveValue('Cake')
  expect(screen.getByText('Shared remainder')).toHaveTextContent('0 ₫')
  expect(screen.getByText('0 of 3')).toBeVisible()
})

it('prevents self coverage and chains while allowing an excluded member to cover others', async () => {
  const user = userEvent.setup()
  render(<Fixture />)
  const advanced = screen.getByText('Advanced options')
  expect(advanced.closest('details')).not.toHaveAttribute('open')
  await user.click(advanced)
  const select = (name: string) => screen.getByRole('combobox', { name })
  expect(within(select('An')).queryByText('Covered by An')).toBeNull()
  await user.selectOptions(select('An'), '7')
  expect(select('You')).toBeDisabled()
  expect(within(select('Lan')).queryByText('Covered by An')).toBeNull()
  await user.click(screen.getByRole('checkbox', { name: 'You' }))
  expect(select('An')).toHaveValue('7')
  await user.selectOptions(select('Lan'), '7')
  expect(select('Lan')).toHaveValue('7')
})

it('explains itemized refund restrictions in Vietnamese', async () => {
  await i18n.changeLanguage('vi')
  render(<Fixture refund />)
  expect(splitName('Equal')).toBe('Chia đều')
  expect(screen.getByRole('option', { name: 'Theo từng món' })).toBeDisabled()
  expect(screen.getByText('Không thể chia khoản hoàn tiền theo từng món.')).toBeVisible()
})

it('shows the adjustment and keeps amounts when switching to proportional', async () => {
  const user = userEvent.setup()
  render(<Fixture />)
  await user.click(screen.getByLabelText('Add discount or extra charges'))
  await user.type(screen.getByLabelText('Original subtotal'), '125')
  expect(screen.getByText(/Discount .*20%/)).toBeVisible()
  await user.selectOptions(screen.getByLabelText('Split method'), 'Exact')
  await user.type(screen.getByLabelText(/Amount for You/i), '75')
  await user.click(screen.getByText(/Switch to Proportional/))
  expect(screen.getByLabelText('Original subtotal for You')).toHaveDisplayValue(/75/)
})
