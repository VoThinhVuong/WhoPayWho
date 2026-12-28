import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { MoneyInput } from './MoneyInput'

function Field({ currency = 'VND' }) {
  const [value, set] = useState('')
  return (
    <>
      <MoneyInput currency={currency} value={value} onChange={set} />
      <output>{value}</output>
    </>
  )
}
it('groups VND as you type and keeps edits beside separators predictable', async () => {
  const user = userEvent.setup()
  render(<Field />)
  const field = screen.getByRole<HTMLInputElement>('textbox')
  await user.type(field, '12000')
  expect(field).toHaveValue('12.000')
  field.setSelectionRange(3, 3)
  await user.keyboard('{Backspace}')
  expect(field).toHaveValue('1.000')
  expect(field.selectionStart).toBe(1)
  await user.keyboard('2')
  expect(field).toHaveValue('12.000')
  expect(screen.getByRole('status')).toHaveTextContent('12000')
  await user.clear(field)
  await user.paste('1.500.000 ₫')
  expect(field).toHaveValue('1.500.000')
})
it('offers three quick amounts and dismisses them after selection', async () => {
  const user = userEvent.setup()
  render(<Field />)
  const field = screen.getByRole('textbox')
  await user.type(field, '12')
  expect(screen.getAllByRole('button')).toHaveLength(3)
  await user.click(screen.getByRole('button', { name: '120.000 ₫' }))
  expect(field).toHaveValue('120.000')
  expect(screen.queryByRole('button')).toBeNull()
})
it('preserves USD cents while editing', async () => {
  const user = userEvent.setup()
  render(<Field currency="USD" />)
  const field = screen.getByRole('textbox')
  await user.type(field, '12000.05')
  expect(field).toHaveValue('12,000.05')
  expect(screen.queryByRole('button')).toBeNull()
  await user.tab()
  expect(field).toHaveValue('$12,000.05')
})

it('uses custom precision and previews quantity-based fractional rates in VND', async () => {
  const user = userEvent.setup()
  const rate = {
    code: 'TEST',
    name: 'Test',
    symbol: 'T',
    quantity: 100,
    vndRate: 17500,
    decimalPlaces: 3,
  }
  function Custom() {
    const [value, set] = useState('')
    return <MoneyInput currency={rate} value={value} onChange={set} />
  }
  render(<Custom />)
  const field = screen.getByRole('textbox')
  await user.type(field, '1000.125')
  expect(field).toHaveValue('1,000.125')
  expect(screen.getByText('≈ 175.022 ₫')).toBeVisible()
  await user.tab()
  expect(field).toHaveValue('1,000.125 TEST')
})
