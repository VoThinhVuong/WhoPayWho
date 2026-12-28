import { beforeEach, expect, it } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useForm, useWatch } from 'react-hook-form'
import '@/app/resources'
import i18n from '@/shared/i18n'
import { initialForm } from '../eventMapper'
import type { EventForm } from '../eventSchema'
import { EventBasics } from './EventBasics'
import { PayerEditor } from './PayerEditor'

function Fixture() {
  const members = [
    { id: '4', name: 'Linh' },
    { id: '7', name: 'Bao' },
    { id: '8', name: 'Chi' },
  ]
  const form = useForm<EventForm>({
    defaultValues: { ...initialForm('7', ['4', '8']), split: 'Itemized' },
  })
  const values = useWatch({ control: form.control }) as EventForm
  const props = { form, members, me: '7', values, currency: 'USD' }
  return (
    <>
      <EventBasics {...props} />
      <PayerEditor {...props} />
      <output>{props.values.split}</output>
    </>
  )
}

beforeEach(async () => {
  await i18n.changeLanguage('en')
})

it('lets an excluded payer split the cost and assigns remaining cents without duplicating anyone', async () => {
  const user = userEvent.setup()
  render(<Fixture />)
  expect(screen.getByLabelText('Paid by')).toHaveValue('7')
  await user.type(screen.getByLabelText(/Final total/), '10.23')
  await user.click(screen.getByText('Multiple payers'))
  expect(within(screen.getByLabelText('Paid by 2')).queryByText('You')).toBeNull()
  await user.type(screen.getByLabelText('Payment by You'), '6.94')
  await user.type(screen.getByLabelText('Payment by Linh'), '1')
  expect(screen.getByText('Remaining')).toHaveTextContent('$2.29')
  await user.click(screen.getByLabelText('Assign remaining to Linh'))
  expect(screen.getByLabelText('Payment by Linh')).toHaveValue('$3.29')
  expect(screen.getByText('Remaining')).toHaveTextContent('$0.00')
  await user.click(screen.getByLabelText('Remove You'))
  expect(screen.getByLabelText('Paid by')).toHaveValue('4')
  expect(screen.queryByText('Remaining')).toBeNull()
})

it('switches itemized costs to equal refunds in Vietnamese and preserves common inputs', async () => {
  await i18n.changeLanguage('vi')
  const user = userEvent.setup()
  render(<Fixture />)
  await user.type(screen.getByLabelText('Tên sự kiện'), 'Taxi')
  await user.click(screen.getByLabelText('Hoàn tiền'))
  expect(screen.getByLabelText('Người nhận')).toHaveValue('7')
  expect(screen.getByLabelText('Tên sự kiện')).toHaveValue('Taxi')
  expect(screen.getByText('Equal')).toBeVisible()
})
