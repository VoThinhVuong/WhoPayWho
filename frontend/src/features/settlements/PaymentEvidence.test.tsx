import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { expect, it } from 'vitest'
import { PaymentEvidence, type PaymentEvidenceContext } from './PaymentEvidence'

const original = (fromId: number, toId: number, obligationId: number) => ({
  fromId: String(fromId),
  toId: String(toId),
  obligationId: String(obligationId),
  transferId: null,
})
const reversed = (fromId: number, toId: number, transferId: number) => ({
  fromId: String(fromId),
  toId: String(toId),
  transferId: String(transferId),
  obligationId: null,
})

const context: PaymentEvidenceContext = {
  currency: 'USD',
  viewer: 1,
  members: ['Alice', 'Dana', 'Ben', 'Cara'].map((name, index) => ({ id: String(index + 1), name })),
  events: ['Dinner', 'Taxi', 'Tickets'].map((title, index) => ({ id: String(index + 1), title })),
  eventLink: (id, member) => ({ to: `/breakdown/${member}/events/${id}`, state: {} }),
  source: {
    obligations: [
      { id: '1', eventId: '1', fromId: '1', toId: '4', amount: 5, repaymentId: null },
      { id: '4', eventId: '1', fromId: '1', toId: '4', amount: 1, repaymentId: null },
      { id: '2', eventId: '2', fromId: '1', toId: '2', amount: 4, repaymentId: null },
      { id: '3', eventId: '3', fromId: '3', toId: '4', amount: 4, repaymentId: null },
    ],
    evidence: [
      { id: '1', amount: 5, kind: 'Direct', legs: [original(1, 4, 1), reversed(4, 1, 1)] },
      { id: '3', amount: 1, kind: 'Direct', legs: [original(1, 4, 4), reversed(4, 1, 1)] },
      {
        id: '2',
        amount: 4,
        kind: 'Reassignment',
        legs: [original(1, 2, 2), reversed(2, 3, 2), original(3, 4, 3), reversed(4, 1, 1)],
      },
    ],
  },
}

it('starts collapsed and reveals the retained and exchanged amounts and both payments', async () => {
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={[{ pathname: '/', key: 'exchange' }]}>
      <PaymentEvidence context={context} transferId={1} />
    </MemoryRouter>,
  )
  const why = screen.getByText('Why this payment?')
  expect(why.parentElement).not.toHaveAttribute('open')
  expect(screen.queryByRole('link', { name: 'Taxi' })).toBeNull()
  await user.click(why)
  expect(await screen.findByText('You owe Cara $6.00.')).toBeVisible()
  expect(screen.getByRole('link', { name: 'Dinner' })).toBeVisible()
  expect(screen.getByText('You owe Dana $4.00.')).toBeVisible()
  expect(screen.getByText('You pay Cara $4.00.')).toBeVisible()
  expect(screen.getByText('Ben pays Dana $4.00.')).toBeVisible()
  expect(
    screen.getByText(
      'This $4.00 portion replaces the payment you owed Dana. Ben pays Dana instead.',
    ),
  ).toBeVisible()
  expect(screen.getByRole('link', { name: 'Tickets' })).toHaveAttribute(
    'href',
    '/breakdown/3/events/3',
  )
})

it('shows both obligations in a chain from the recipient’s perspective', async () => {
  const user = userEvent.setup()
  const chain: PaymentEvidenceContext = {
    ...context,
    viewer: 4,
    source: {
      obligations: context.source.obligations,
      evidence: [
        {
          id: '1',
          amount: 6,
          kind: 'Chain',
          legs: [original(1, 2, 1), original(2, 4, 2), reversed(4, 1, 1)],
        },
      ],
    },
  }
  render(
    <MemoryRouter initialEntries={[{ pathname: '/', key: 'chain' }]}>
      <PaymentEvidence context={chain} transferId={1} />
    </MemoryRouter>,
  )
  await user.click(screen.getByText('Why this payment?'))
  expect(await screen.findByText('Alice owes Dana $6.00.')).toBeVisible()
  expect(screen.getByText('Dana owes you $6.00.')).toBeVisible()
  expect(screen.getByText('Alice pays you $6.00.')).toBeVisible()
  expect(screen.getByText('The $6.00 payment to you covers the debt Dana owes you.')).toBeVisible()
  expect(screen.getByRole('link', { name: 'Taxi' })).toHaveAttribute(
    'href',
    '/breakdown/2/events/2',
  )
})

it('shows the original obligations that cancel without a transfer', async () => {
  const user = userEvent.setup()
  const cancellation: PaymentEvidenceContext = {
    ...context,
    source: {
      obligations: context.source.obligations,
      evidence: [
        {
          id: '1',
          amount: 5,
          kind: 'Cancellation',
          legs: [original(1, 2, 1), original(2, 3, 2), original(3, 1, 3)],
        },
      ],
    },
  }
  render(
    <MemoryRouter initialEntries={[{ pathname: '/', key: 'cancellation' }]}>
      <PaymentEvidence context={cancellation} />
    </MemoryRouter>,
  )
  await user.click(screen.getByText('Which amounts cancel out?'))
  expect(await screen.findByText('These amounts cancel each other out.')).toBeVisible()
  expect(screen.getByText('Ben owes you $5.00.')).toBeVisible()
  expect(screen.getAllByRole('link')).toHaveLength(3)
})
