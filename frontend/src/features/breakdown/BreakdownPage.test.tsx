import { QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import '@/app/resources'
import i18n from '@/shared/i18n'
import { queryClient, setSession } from '@/shared/queries'
import { returnPath } from '@/shared/returnPath'
import BreakdownPage from './BreakdownPage'

const group = { id: '00000000-0000-4000-8000-000000000007', name: 'Trip', mode: 'Simplified', myMembershipId: '00000000-0000-4000-8000-000000000009', currency: 'USD' }
const members = [
  { id: '00000000-0000-4000-8000-000000000009', name: 'Bob' },
  { id: '00000000-0000-4000-8000-000000000010', name: 'Alice' },
  { id: '00000000-0000-4000-8000-000000000011', name: 'Placeholder Chi' },
]
const lines = [
  {
    eventId: '00000000-0000-4000-8000-000000000001',
    title: 'Tickets',
    date: '2026-12-09',
    paid: 12,
    share: 4,
    net: 8,
    runningBalance: 8,
    items: [],
  },
  {
    eventId: '00000000-0000-4000-8000-000000000002',
    title: 'Dinner',
    date: '2026-12-10',
    paid: 0,
    share: 30,
    net: -30,
    runningBalance: -22,
    items: [],
  },
]
const payer = { transfer: { fromId: '00000000-0000-4000-8000-000000000009', toId: '00000000-0000-4000-8000-000000000010', amount: 22 }, note: 'Raw server note' }
const recipient = { transfer: { fromId: '00000000-0000-4000-8000-000000000010', toId: '00000000-0000-4000-8000-000000000009', amount: 22 }, note: null }
const account = (id: number) => ({ id: String(id), name: 'Account', kind: 'Registered' as const })

function mount(
  path: string,
  options: { stale?: boolean; state?: unknown; noSaved?: boolean } = {},
) {
  let accountId = 5
  let stale = options.stale
  const fetch = vi.fn((url: string, init: RequestInit) => {
    if (url === '/api/auth/me') return Response.json(account(accountId))
    if (url === '/groups/00000000-0000-4000-8000-000000000007') return Response.json(group)
    if (url === '/groups/00000000-0000-4000-8000-000000000007/settlements/latest') {
      if (options.noSaved) return new Response(null, { status: 204 })
      return Response.json({
        schemaVersion: 1,
        settledAt: '2026-12-12T12:00:00Z',
        preview: { mode: 'Simplified', currency: 'USD', previewVersion: 'saved' },
        events: lines.map(({ eventId }) => ({ id: eventId })),
        explanations: [
          {
            member: { id: '00000000-0000-4000-8000-000000000009', name: 'Saved Bob' },
            balance: -22,
            events: lines,
            transfers: [payer],
          },
        ],
      })
    }
    if (url.startsWith('/groups/00000000-0000-4000-8000-000000000007/settlements?mode=')) {
      return Response.json({ groupRevision: 'revision-1', currency: 'USD', members })
    }
    const exact = url.match(/^\/groups\/00000000-0000-4000-8000-000000000007\/members\/([\da-f-]+)\/explanation\?mode=(Direct|Simplified)$/)
    if (exact) {
      const member = members.find(({ id }) => String(id) === exact[1])
      if (!member) return new Response(null, { status: 404 })
      const zero = exact[2] === 'Direct' || member.id !== '00000000-0000-4000-8000-000000000009'
      return Response.json({
        member: { ...member, name: accountId === 6 ? 'New account member' : member.name },
        balance: zero ? 0 : -22,
        events:
          member.id === '00000000-0000-4000-8000-000000000009' ? (zero ? [{ ...lines[0], net: 0, runningBalance: 0 }] : lines) : [],
        transfers: member.id !== '00000000-0000-4000-8000-000000000009' ? [] : zero ? [payer, recipient] : [payer],
        groupRevision: stale ? 'revision-0' : 'revision-1',
      })
    }
    throw new Error(`Unexpected request ${url} (${init.method})`)
  })
  vi.stubGlobal('fetch', fetch)
  setSession(account(accountId))
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[{ pathname: path, state: options.state }]}>
        <Routes>
          <Route
            path="/g/:groupId/breakdown/current/:mode/:memberId"
            element={<BreakdownPage source="current" />}
          />
          <Route
            path="/g/:groupId/breakdown/latest/:memberId"
            element={<BreakdownPage source="latest" />}
          />
          <Route path="/g/:groupId" element={<h1>Group home</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return {
    fetch,
    freshen: () => {
      stale = false
    },
    switchAccount: () => {
      accountId = 6
      setSession(account(accountId))
    },
  }
}

beforeEach(async () => {
  await i18n.changeLanguage('en')
})
afterEach(() => {
  queryClient.clear()
  vi.unstubAllGlobals()
})

it('renders server-ordered signed changes, mode-specific transfers, and placeholder members', async () => {
  const user = userEvent.setup()
  mount('/g/00000000-0000-4000-8000-000000000007/breakdown/current/Simplified/00000000-0000-4000-8000-000000000009')
  expect(await screen.findByRole('heading', { name: 'Bob (You)' })).toBeVisible()
  const timeline = screen.getByRole('heading', { name: 'Balance changes' }).parentElement!
  const rows = within(timeline).getAllByRole('link')
  expect(rows[0]).toHaveAccessibleName(/Tickets.*Positive \$8\.00/)
  expect(rows[1]).toHaveAccessibleName(/Dinner.*Negative \$30\.00.*Negative \$22\.00/)
  expect(rows[0]).toHaveAttribute('href', '/g/00000000-0000-4000-8000-000000000007/events/00000000-0000-4000-8000-000000000001')
  expect(screen.getByText(/Simplified can send your payment/)).toBeVisible()
  expect(screen.queryByText('Raw server note')).toBeNull()
  await user.selectOptions(screen.getByLabelText('Mode'), 'Direct')
  expect(await screen.findByText('Your net balance is zero')).toBeVisible()
  expect(screen.getByText('You pay Alice')).toBeVisible()
  expect(screen.getByText('You receive from Alice')).toBeVisible()
  expect(screen.getByText('These events leave a net balance of zero.')).toBeVisible()
  expect(screen.getByRole('link', { name: 'See transfers' })).toHaveAttribute(
    'href',
    '/g/00000000-0000-4000-8000-000000000007/settle/current/Direct',
  )
  await user.selectOptions(screen.getByLabelText('Member'), '00000000-0000-4000-8000-000000000011')
  expect(await screen.findByRole('heading', { name: 'Placeholder Chi' })).toBeVisible()
  expect(screen.getByText('No events affect this member.')).toBeVisible()
})

it('suppresses stale data and refetches both live reads before showing event links', async () => {
  const user = userEvent.setup()
  const { fetch, freshen } = mount('/g/00000000-0000-4000-8000-000000000007/breakdown/current/Simplified/00000000-0000-4000-8000-000000000009', { stale: true })
  expect(await screen.findByRole('alert')).toHaveTextContent('The group changed')
  expect(screen.queryByText('Tickets')).toBeNull()
  freshen()
  await user.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(await screen.findByText('Tickets')).toBeVisible()
  expect(fetch.mock.calls.filter(([url]) => url.includes('?mode='))).toHaveLength(4)
})

it('isolates explanation reads by account and uses cancellation signals', async () => {
  const { fetch, switchAccount } = mount('/g/00000000-0000-4000-8000-000000000007/breakdown/current/Simplified/00000000-0000-4000-8000-000000000009')
  expect(await screen.findByRole('heading', { name: 'Bob (You)' })).toBeVisible()
  act(switchAccount)
  expect(await screen.findByRole('heading', { name: 'New account member (You)' })).toBeVisible()
  expect(screen.queryByRole('heading', { name: 'Bob (You)' })).toBeNull()
  const reads = fetch.mock.calls.filter(([url]) => url.includes('/explanation'))
  expect(reads).toHaveLength(2)
  expect(reads.every(([, init]) => init.signal instanceof AbortSignal)).toBe(true)
})

it('lists saved members for an absent member and links to archived rather than live details', async () => {
  const user = userEvent.setup()
  const { fetch } = mount('/g/00000000-0000-4000-8000-000000000007/breakdown/latest/00000000-0000-4000-8000-000000000011')
  expect(await screen.findByText(/was absent from the saved result/)).toBeVisible()
  await user.selectOptions(screen.getByLabelText('Member'), '00000000-0000-4000-8000-000000000009')
  expect(await screen.findByRole('heading', { name: 'Saved Bob (You)' })).toBeVisible()
  expect(screen.getByRole('link', { name: /Tickets/ })).toHaveAttribute(
    'href',
    '/g/00000000-0000-4000-8000-000000000007/breakdown/latest/00000000-0000-4000-8000-000000000009/events/00000000-0000-4000-8000-000000000001',
  )
  expect(
    fetch.mock.calls.every(([url]) => !url.includes('/explanation') && !url.includes('/events/')),
  ).toBe(true)
})

it('requires acknowledgement before opening a replacement snapshot', async () => {
  const user = userEvent.setup()
  mount('/g/00000000-0000-4000-8000-000000000007/breakdown/latest/00000000-0000-4000-8000-000000000009', {
    state: { snapshot: { previewVersion: 'saved', settledAt: 'older' } },
  })
  expect(await screen.findByText(/newer settlement replaced/)).toBeVisible()
  expect(screen.queryByText('Tickets')).toBeNull()
  await user.click(screen.getByRole('link', { name: 'Open the latest breakdown' }))
  expect(await screen.findByText('Tickets')).toBeVisible()
})

it('distinguishes a missing saved result from a missing member', async () => {
  mount('/g/00000000-0000-4000-8000-000000000007/breakdown/latest/00000000-0000-4000-8000-000000000011', { noSaved: true })
  expect(await screen.findByText('No settlement has been saved yet.')).toBeVisible()
})

it('rejects an invalid route before requesting a preview or member explanation', async () => {
  const { fetch } = mount('/g/00000000-0000-4000-8000-000000000007/breakdown/current/direct/00000000-0000-4000-8000-000000000009')
  expect(await screen.findByRole('heading', { name: 'Group home' })).toBeVisible()
  expect(fetch.mock.calls.every(([url]) => !url.includes('mode='))).toBe(true)
})

it.each([
  ['/g/00000000-0000-4000-8000-000000000007/breakdown/current/Direct/00000000-0000-4000-8000-000000000009', true],
  ['/g/00000000-0000-4000-8000-000000000007/breakdown/current/Simplified/00000000-0000-4000-8000-000000000009', true],
  ['/g/00000000-0000-4000-8000-000000000007/breakdown/latest/00000000-0000-4000-8000-000000000009/events/00000000-0000-4000-8000-002147483647', true],
  ['/g/00000000-0000-4000-8000-000000000007/breakdown/latest/00000000-0000-4000-8000-000000000009', true],
  ['/g/00000000-0000-4000-8000-000000000007/breakdown/current/direct/00000000-0000-4000-8000-000000000009', false],
  ['/g/00000000-0000-4000-8000-000000000007/breakdown/current/Direct/00000000-0000-4000-8000-000000000009/events/00000000-0000-4000-8000-000000000001', false],
  ['/g/00000000-0000-4000-8000-000000000007/breakdown/latest/0', false],
  ['/g/00000000-0000-4000-8000-000000000007/breakdown/latest/00000000-0000-4000-8000-000000000009/events/2147483648', false],
  ['/g/2147483648/breakdown/latest/00000000-0000-4000-8000-000000000009', false],
  ['/g/00000000-0000-4000-8000-000000000007/breakdown/latest/00000000-0000-4000-8000-000000000009\n', false],
])('validates protected destination %s', (path, valid) => {
  expect(returnPath(path)).toBe(valid ? path : '/')
})
