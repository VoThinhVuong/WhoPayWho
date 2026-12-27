import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router'
import '@/app/resources'
import i18n from '@/shared/i18n'
import { queryClient, setSession } from '@/shared/queries'
import type { Schema } from '../events/eventSchema'
import SavedEventDetailPage from './SavedEventDetailPage'

const snapshot: Schema['SettlementSnapshot'] = {
  schemaVersion: 1,
  settledAt: '2026-12-26T10:00:00Z',
  preview: {
    currency: 'USD',
    previewVersion: 'saved-v1',
    mode: 'Direct',
    includedEventIds: ['00000000-0000-4000-8000-000000000008'],
    note: null,
    transfers: [],
  },
  events: [
    {
      id: '00000000-0000-4000-8000-000000000008',
      title: 'Original ticket refund',
      date: '2026-12-25',
      total: -30,
      payments: [{ memberId: '00000000-0000-4000-8000-000000000003', amount: -30 }],
      split: 'Exact',
      participants: [
        { memberId: '00000000-0000-4000-8000-000000000003', value: -10 },
        { memberId: '00000000-0000-4000-8000-000000000004', value: -20, coveredBy: '00000000-0000-4000-8000-000000000005' },
      ],
    },
  ],
  explanations: [
    {
      member: { id: '00000000-0000-4000-8000-000000000003', name: 'Original Bob' },
      balance: -20,
      transfers: [],
      events: [
        {
          eventId: '00000000-0000-4000-8000-000000000008',
          title: 'Original ticket refund',
          date: '2026-12-25',
          paid: -30,
          share: -10,
          net: -20,
          runningBalance: -20,
          items: [],
        },
      ],
    },
    {
      member: { id: '00000000-0000-4000-8000-000000000004', name: 'Original Alice' },
      balance: 0,
      transfers: [],
      events: [
        {
          eventId: '00000000-0000-4000-8000-000000000008',
          title: 'Original ticket refund',
          date: '2026-12-25',
          paid: 0,
          share: 0,
          net: 0,
          runningBalance: 0,
          items: [],
        },
      ],
    },
    {
      member: { id: '00000000-0000-4000-8000-000000000005', name: 'Original Claire' },
      balance: 20,
      transfers: [],
      events: [
        {
          eventId: '00000000-0000-4000-8000-000000000008',
          title: 'Original ticket refund',
          date: '2026-12-25',
          paid: 0,
          share: -20,
          net: 20,
          runningBalance: 20,
          items: [],
        },
      ],
    },
  ],
}

beforeEach(async () => {
  await i18n.changeLanguage('en')
  setSession({ id: '00000000-0000-4000-8000-000000000080', kind: 'Registered', name: 'Renamed Bob' })
})

afterEach(() => {
  queryClient.clear()
  vi.unstubAllGlobals()
})

function mount({
  latest = snapshot,
  reviewedVersion,
  memberId = '00000000-0000-4000-8000-000000000003',
  eventId = '00000000-0000-4000-8000-000000000008',
}: {
  latest?: Schema['SettlementSnapshot']
  reviewedVersion?: string
  memberId?: string
  eventId?: string
} = {}) {
  const overview = '/g/00000000-0000-4000-8000-000000000007/breakdown/latest/' + memberId
  const request = vi.fn(async (url: string) =>
    url === '/groups/00000000-0000-4000-8000-000000000007/settlements/latest'
      ? Response.json(latest)
      : new Response(null, { status: 404 }),
  )
  vi.stubGlobal('fetch', request)
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter
        initialEntries={[
          overview,
          {
            pathname: overview + '/events/' + eventId,
            state: reviewedVersion
              ? {
                  fromOverview: true,
                  snapshot: { previewVersion: reviewedVersion, settledAt: snapshot.settledAt },
                }
              : null,
          },
        ]}
      >
        <Routes>
          <Route
            path="/g/:groupId/breakdown/latest/:memberId/events/:eventId"
            element={<SavedEventDetailPage />}
          />
          <Route path="/g/:groupId/breakdown/latest/:memberId" element={<p>Saved overview</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return request
}

it('shows archived names, signed refund arithmetic and coverage without asking for the current event', async () => {
  const request = mount({ reviewedVersion: 'saved-v1' })
  expect(await screen.findByRole('heading', { name: 'Original ticket refund' })).toBeVisible()
  const calculation = screen
    .getByRole('heading', { name: 'Balance change for Original Bob' })
    .closest('section')!
  expect(within(calculation).getByText('Received')).toBeVisible()
  expect(calculation).toHaveTextContent('Received-$30.00')
  expect(calculation).toHaveTextContent('Effective share after coverage-$10.00')
  expect(calculation).toHaveTextContent('Balance after this event-$20.00')
  expect(screen.getByText('Original Claire covers Original Alice’s share.')).toBeVisible()
  const settledAt = screen.getByText(/^Saved /)
  expect(settledAt).toHaveAttribute('dateTime', snapshot.settledAt)
  expect(settledAt.closest('strong')).toHaveTextContent(/Latest saved · Saved .* · Direct/)
  expect(screen.queryByText('Renamed Bob')).toBeNull()
  expect(screen.queryByRole('link', { name: 'Duplicate' })).toBeNull()
  expect(screen.queryByRole('button', { name: /Delete|Uncheck/ })).toBeNull()
  expect(request.mock.calls.map(([url]) => url)).toEqual(['/groups/00000000-0000-4000-8000-000000000007/settlements/latest'])
  await userEvent.click(screen.getByRole('link', { name: 'Back' }))
  expect(screen.getByText('Saved overview')).toBeVisible()
})

it('keeps a covered member’s zero-change row', async () => {
  mount({ memberId: '00000000-0000-4000-8000-000000000004' })
  const heading = await screen.findByRole('heading', { name: 'Balance change for Original Alice' })
  expect(heading.closest('section')).toHaveTextContent('Balance change$0.00')
})

it('warns when another finalisation replaced the reviewed snapshot', async () => {
  mount({
    reviewedVersion: 'saved-v1',
    latest: { ...snapshot, settledAt: '2026-12-26T11:00:00Z' },
  })
  expect(await screen.findByRole('alert')).toHaveTextContent('A newer saved result')
  expect(screen.queryByRole('heading', { name: 'Original ticket refund' })).toBeNull()
  await userEvent.click(screen.getByRole('link', { name: 'Open latest breakdown' }))
  expect(screen.getByText('Saved overview')).toBeVisible()
})

it.each([
  [{ memberId: '00000000-0000-4000-8000-000000000100' }, 'This member was absent'],
  [{ eventId: '00000000-0000-4000-8000-000000000100' }, 'This event is unavailable'],
])('checks the deep link against saved membership and event IDs', async (options, message) => {
  const request = mount(options)
  expect(await screen.findByRole('alert')).toHaveTextContent(message)
  expect(request.mock.calls.map(([url]) => url)).toEqual(['/groups/00000000-0000-4000-8000-000000000007/settlements/latest'])
})
