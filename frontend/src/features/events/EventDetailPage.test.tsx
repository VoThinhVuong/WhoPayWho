import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Routes, Route } from 'react-router'
import '@/app/resources'
import i18n from '@/shared/i18n'
import { queryClient, setSession } from '@/shared/queries'
import EventDetailPage from './EventDetailPage'

beforeEach(async () => {
  await i18n.changeLanguage('en')
})
afterEach(() => {
  queryClient.clear()
  vi.unstubAllGlobals()
})

function mount(creator: boolean, checked: boolean, fromBreakdown?: string, deleted = false) {
  setSession({ id: 80, kind: 'Guest', name: 'An' })
  const key = ['groups', 80, '7']
  const group = { name: 'Trip', currency: 'USD', isCreator: creator, myMembershipId: 3 }
  const members = [
    { id: 3, name: 'An' },
    { id: 4, name: 'Chi' },
  ]
  const event = {
    id: 8,
    title: 'Cafe',
    total: 120,
    groupRevision: 'current-revision',
    date: '2026-12-25',
    isAccountedFor: checked,
    split: 'Itemized',
    itemization: { subtotal: 100, items: [{ memberId: 4, label: 'Tea', amount: 20 }] },
    payments: [{ memberId: 3, amount: 120 }],
    participants: [{ memberId: 3 }, { memberId: 4 }],
    members: [
      { memberId: 3, paid: 120, share: 48, net: 72 },
      { memberId: 4, paid: 0, share: 72, net: -72 },
    ],
  }
  queryClient.setQueryData([...key, 'detail'], group)
  queryClient.setQueryData([...key, 'members'], members)
  queryClient.setQueryData([...key, 'events', '8'], event)
  const fetch = vi.fn(async (url: string, request: RequestInit) => {
    if (request.method === 'DELETE') return new Response(null, { status: 204 })
    if (deleted && url.endsWith('/8')) return new Response(null, { status: 404 })
    if (url.includes('/explanation?')) {
      return Response.json({
        groupRevision: 'current-revision',
        member: members[1],
        events: [
          {
            ...event.members[1],
            eventId: 8,
            title: event.title,
            date: event.date,
            runningBalance: -50,
          },
        ],
      })
    }
    return Response.json(
      url === '/api/auth/csrf'
        ? { token: 'csrf' }
        : url.endsWith('/members')
          ? members
          : url.endsWith('/8')
            ? event
            : group,
    )
  })
  vi.stubGlobal('fetch', fetch)
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter
        initialEntries={
          fromBreakdown
            ? [
                '/g/7/breakdown/current/Direct/4',
                {
                  pathname: '/g/7/events/8',
                  state: {
                    eventBreakdown: {
                      groupId: '7',
                      eventId: '8',
                      memberId: '4',
                      mode: 'Direct',
                      groupRevision: fromBreakdown,
                    },
                  },
                },
              ]
            : ['/g/7/events/8']
        }
      >
        <Routes>
          <Route path="/g/7/breakdown/current/Direct/4" element={<p>Member breakdown</p>} />
          <Route path="/g/:groupId/events/:eventId" element={<EventDetailPage />} />
          <Route path="/g/:groupId" element={<p>Group screen</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return fetch
}

it('shows the selected member’s fresh calculation and returns to their breakdown', async () => {
  mount(true, false, 'current-revision')
  const heading = await screen.findByRole('heading', { name: 'Balance change for Chi' })
  expect(heading.closest('section')).toHaveTextContent('Balance after this event-$50.00')
  await userEvent.click(screen.getByRole('link', { name: 'Back' }))
  expect(screen.getByText('Member breakdown')).toBeVisible()
})

it.each([
  ['older-revision', false],
  ['current-revision', true],
  ['current-revision', false],
])(
  'requests refresh when event revision %s, deletion %s or accounting makes the row stale',
  async (revision, deleted) => {
    mount(true, revision === 'current-revision' && !deleted, revision, deleted)
    expect(await screen.findByRole('alert')).toHaveTextContent('balances have changed')
    expect(screen.queryByRole('heading', { name: 'Balance change for Chi' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Refresh breakdown' })).toHaveAttribute(
      'href',
      '/g/7/breakdown/current/Direct/4',
    )
  },
)

it('shows saved items, allows duplication and protects checked events for members', () => {
  mount(false, true)
  expect(screen.getByText('Chi · Tea')).toBeVisible()
  expect(screen.getByRole('link', { name: 'Duplicate' })).toHaveAttribute(
    'href',
    '/g/7/events/8/duplicate',
  )
  expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
  expect(screen.queryByRole('button', { name: 'Uncheck event' })).toBeNull()
})

it('requires creator confirmation to uncheck before editing', async () => {
  const user = userEvent.setup()
  const fetch = mount(true, true)
  await user.click(screen.getByText('Uncheck event'))
  expect(screen.getByRole('dialog')).toHaveTextContent('Cafe')
  await user.click(screen.getByText('Cancel'))
  expect(screen.queryByRole('link', { name: 'Edit' })).toBeNull()
  expect(fetch.mock.calls.map(([, request]) => request.method)).toEqual(['GET'])
})

it('allows editing and only deletes on confirmation, returning to the group', async () => {
  const user = userEvent.setup()
  const fetch = mount(false, false)
  expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute('href', '/g/7/events/8/edit')
  await user.click(screen.getByText('Delete'))
  const dialog = screen.getByRole('dialog')
  expect(dialog).toHaveTextContent('Cafe')
  expect(dialog).toHaveTextContent('Trip')
  expect(dialog).toHaveTextContent('$120.00')
  await user.click(within(dialog).getByText('Cancel'))
  expect(fetch.mock.calls.map(([, request]) => request.method)).toEqual(['GET'])
  await user.click(screen.getByText('Delete'))
  await user.click(screen.getByText('Delete event'))
  expect(await screen.findByText('Group screen')).toBeVisible()
  expect(fetch.mock.calls.filter(([, request]) => request.method === 'DELETE')).toEqual([
    ['/groups/7/events/8', expect.anything()],
  ])
})
