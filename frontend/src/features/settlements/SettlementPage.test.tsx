import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import '@/app/resources'
import i18n from '@/shared/i18n'
import { queryClient, setSession } from '@/shared/queries'
import SettlementPage from './SettlementPage'

const group = {
  name: 'Road trip',
  currency: 'USD',
  mode: 'Simplified',
  isCreator: true,
  myMembershipId: '9',
}

const events = [{ id: '1', title: 'Refund', total: -12.5, date: '2026-09-03' }]
const members = [
  { id: '9', name: 'Bob' },
  { id: '10', name: 'Alice' },
  { id: '11', name: 'Placeholder Chi' },
]
const transfers = [
  { fromId: '9', toId: '10', amount: 2.25 },
  { fromId: '11', toId: '10', amount: 3 },
]

function preview(mode = 'Simplified', included = true) {
  return {
    mode,
    currency: 'USD',
    previewVersion: 'opaque-' + mode,
    includedEventIds: included ? [1] : [],
    includedEvents: included ? events : [],
    transfers: included ? transfers : [],
    members,
    note: mode === 'Direct' ? 'Server note' : null,
  }
}

function snapshot(mode = 'Simplified') {
  return {
    schemaVersion: 1,
    settledAt: '2026-09-04T07:05:00Z',
    preview: preview(mode),
    events: [{ ...events[0], title: 'Saved refund' }],
    explanations: members.map((member) => ({
      member: { ...member, name: 'Saved ' + member.name },
    })),
  }
}

type Fixture = {
  group?: typeof group
  preview?: (mode: string) => Response | Promise<Response>
  latest?: () => Response
  finalise?: () => Response | Promise<Response>
}

function mount(path: string, fixture: Fixture = {}) {
  const groupData = fixture.group ?? group
  setSession({ id: '8', name: 'Bob', kind: 'Guest' })
  queryClient.setQueryData(['groups', '8', '7', 'detail'], groupData)
  const fetch = vi.fn((url: string, init: RequestInit) => {
    if (url === '/groups/7') return Response.json(groupData)
    if (url === '/api/auth/me') return Response.json({ id: '8', name: 'Bob', kind: 'Guest' })
    if (url === '/api/auth/csrf') return Response.json({ token: 'csrf' })
    if (url === '/groups/7/settlements/finalise') {
      return fixture.finalise?.() ?? Response.json(snapshot())
    }
    if (url === '/groups/7/settlements/latest')
      return fixture.latest?.() ?? new Response(null, { status: 204 })
    const mode = new URL(url, 'https://local.test').searchParams.get('mode')
    if (mode) return fixture.preview?.(mode) ?? Response.json(preview(mode))
    throw new Error(`Unexpected request ${url} (${init.method})`)
  })
  vi.stubGlobal('fetch', fetch)
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/g/:groupId/settle" element={<SettlementPage />}>
            <Route index element={null} />
            <Route path="current/:mode" element={null} />
            <Route path="latest" element={null} />
          </Route>
        </Routes>
        <Location />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return {
    writes: () => fetch.mock.calls.filter(([url]) => url.endsWith('/finalise')),
    requests: fetch,
  }
}

function Location() {
  return <output aria-label="Current URL">{useLocation().pathname}</output>
}

beforeEach(async () => {
  await i18n.changeLanguage('en')
})

afterEach(() => {
  queryClient.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('selects a fresh current preview from the bare route and shows refunds and member names', async () => {
  const user = userEvent.setup()
  const { requests } = mount('/g/7/settle', {
    group: { ...group, mode: 'Direct', isCreator: false },
  })
  expect(await screen.findByRole('link', { name: 'Bob (You)' }, { timeout: 5000 })).toHaveAttribute(
    'href',
    '/g/7/breakdown/current/Direct/9',
  )
  expect(screen.getByRole('link', { name: 'Placeholder Chi' })).toHaveAttribute(
    'href',
    '/g/7/breakdown/current/Direct/11',
  )
  expect(screen.getByText('$2.25')).toBeVisible()
  expect(screen.getByLabelText('Current URL')).toHaveTextContent('/g/7/settle/current/Direct')
  expect(screen.getByText(/a fixed matching order/)).toBeVisible()
  expect(screen.queryByRole('button', { name: 'Finalise' })).toBeNull()
  expect(requests.mock.calls.some(([url]) => url.endsWith('/latest'))).toBe(false)
  await user.click(screen.getByText('Included events (1)'))
  expect(screen.getByText('Refund')).toBeVisible()
  expect(screen.getByText('-$12.50')).toBeVisible()
  await user.selectOptions(screen.getByLabelText('Mode'), 'Simplified')
  await waitFor(() =>
    expect(screen.getByLabelText('Current URL')).toHaveTextContent('/current/Simplified'),
  )
  expect(await screen.findByRole('link', { name: 'Bob (You)' })).toBeVisible()
  expect(screen.queryByText(/a fixed matching order/)).toBeNull()
})

it('remembers current included-event toggles across mode loading and keeps saved details independent', async () => {
  const user = userEvent.setup()
  let resolveDirect = () => {}
  mount('/g/7/settle/current/Simplified', {
    preview: (mode) =>
      mode === 'Direct'
        ? new Promise<Response>((resolve) => {
            resolveDirect = () => resolve(Response.json(preview(mode)))
          })
        : Response.json(preview(mode)),
    latest: () => Response.json(snapshot()),
  })
  const included = await screen.findByText('Included events (1)')
  expect(screen.getByText('Refund')).not.toBeVisible()
  await user.click(included)
  expect(screen.getByText('Refund')).toBeVisible()
  await user.selectOptions(screen.getByLabelText('Mode'), 'Direct')
  expect(screen.queryByText('Included events (1)')).toBeNull()
  await act(async () => resolveDirect())
  expect(await screen.findByText('Refund')).toBeVisible()

  await user.click(screen.getByRole('link', { name: 'Latest saved' }))
  expect(await screen.findByText('Saved refund')).not.toBeVisible()
  await user.click(screen.getByRole('link', { name: 'Current' }))
  expect(await screen.findByText('Refund')).toBeVisible()
  await user.click(screen.getByText('Included events (1)'))
  await user.selectOptions(screen.getByLabelText('Mode'), 'Simplified')
  expect(await screen.findByText('Refund')).not.toBeVisible()
})

it('routes an empty preview to the saved result and uses saved names, events and mode', async () => {
  const user = userEvent.setup()
  mount('/g/7/settle', {
    preview: (mode) => Response.json(preview(mode, false)),
    latest: () => Response.json(snapshot('Direct')),
  })
  expect(await screen.findByRole('link', { name: 'Saved Bob (You)' })).toHaveAttribute(
    'href',
    '/g/7/breakdown/latest/9',
  )
  expect(screen.getByText('Mode: Direct')).toBeVisible()
  expect(screen.getByLabelText('Current URL')).toHaveTextContent('/g/7/settle/latest')
  expect(screen.queryByLabelText('Mode')).toBeNull()
  await user.click(screen.getByText('Included events (1)'))
  expect(screen.getByText('Saved refund')).toBeVisible()
  await user.click(screen.getByRole('link', { name: 'Current' }))
  expect(await screen.findByText('No unchecked events to include.')).toBeVisible()
  expect(screen.getByRole('button', { name: 'Finalise' })).toBeDisabled()
})

it('offers retry for a failed latest read from the bare route and falls back on 204', async () => {
  const user = userEvent.setup()
  let attempt = 0
  mount('/g/7/settle', {
    preview: (mode) => Response.json(preview(mode, false)),
    latest: () =>
      ++attempt === 1 ? new Response(null, { status: 500 }) : new Response(null, { status: 204 }),
  })
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Could not load the latest saved result.',
  )
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(await screen.findByText('No unchecked events to include.')).toBeVisible()
  expect(screen.getByLabelText('Current URL')).toHaveTextContent('/g/7/settle/current/Simplified')
})

it('cancels without writing and can save a reviewed nonempty preview with zero transfers', async () => {
  const user = userEvent.setup()
  const direct = snapshot('Direct')
  const saved = { ...direct, preview: { ...direct.preview, transfers: [] } }
  let hasSaved = false
  let finish = () => {}
  const { writes } = mount('/g/7/settle/current/Direct', {
    preview: (mode) => Response.json({ ...preview(mode, !hasSaved), transfers: [] }),
    latest: () => (hasSaved ? Response.json(saved) : new Response(null, { status: 204 })),
    finalise: () =>
      new Promise<Response>((resolve) => {
        finish = () => {
          hasSaved = true
          resolve(Response.json(saved))
        }
      }),
  })
  expect(
    await screen.findByText('You can still finalise to account for these events.'),
  ).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Finalise' }))
  const dialog = screen.getByRole('dialog')
  expect(dialog).toHaveTextContent('Mode: Direct')
  expect(dialog).toHaveTextContent('0 suggested transfers')
  expect(dialog).toHaveTextContent('This replaces the previous saved result')
  await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
  expect(writes()).toHaveLength(0)
  await user.click(screen.getByRole('button', { name: 'Finalise' }))
  await user.dblClick(screen.getByRole('button', { name: 'Save settlement' }))
  await waitFor(() => expect(writes()).toHaveLength(1))
  expect(writes()[0][1].body).toBe(
    JSON.stringify({ mode: 'Direct', previewVersion: 'opaque-Direct' }),
  )
  await act(async () => finish())
  expect(await screen.findByText('Mode: Direct')).toBeVisible()
  expect(screen.getByText('No transfers are suggested.')).toBeVisible()
  expect(screen.getByLabelText('Current URL')).toHaveTextContent('/g/7/settle/latest')
})

it('closes confirmation when the preview refreshes with a different version', async () => {
  const user = userEvent.setup()
  const { writes } = mount('/g/7/settle/current/Simplified')
  await screen.findByRole('link', { name: 'Bob (You)' })
  await user.click(screen.getByRole('button', { name: 'Finalise' }))
  expect(screen.getByRole('dialog')).toBeVisible()
  act(() => {
    queryClient.setQueryData(['groups', '8', '7', 'settlements', 'preview', 'Simplified'], {
      ...preview(),
      previewVersion: 'new-version',
    })
  })
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(screen.getByRole('alert')).toHaveTextContent('The preview changed')
  expect(writes()).toHaveLength(0)
})

it('refreshes a stale conflict and requires the creator to review again', async () => {
  const user = userEvent.setup()
  const { writes, requests } = mount('/g/7/settle/current/Simplified', {
    finalise: () => new Response(null, { status: 409 }),
  })
  await screen.findByRole('link', { name: 'Bob (You)' })
  await user.click(screen.getByRole('button', { name: 'Finalise' }))
  await user.click(screen.getByRole('button', { name: 'Save settlement' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('The preview changed')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(writes()).toHaveLength(1)
  expect(requests.mock.calls.filter(([url]) => url.includes('?mode=')).length).toBeGreaterThan(1)
})

it('requires checking the latest result after an uncertain failure and never resubmits', async () => {
  const user = userEvent.setup()
  const { writes } = mount('/g/7/settle/current/Simplified', {
    finalise: () => new Response(null, { status: 503 }),
    latest: () => Response.json(snapshot()),
  })
  await screen.findByRole('link', { name: 'Bob (You)' })
  await user.click(screen.getByRole('button', { name: 'Finalise' }))
  await user.click(screen.getByRole('button', { name: 'Save settlement' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Check Latest saved')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(screen.getByRole('button', { name: 'Finalise' })).toBeDisabled()
  await user.click(screen.getByRole('link', { name: 'Latest saved' }))
  expect(await screen.findByRole('link', { name: 'Saved Bob (You)' })).toBeVisible()
  await user.click(await screen.findByRole('button', { name: 'I checked the latest saved result' }))
  await user.click(screen.getByRole('link', { name: 'Current' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Finalise' })).toBeEnabled())
  expect(writes()).toHaveLength(1)
})

it('discards an open confirmation when the browser goes offline', async () => {
  const user = userEvent.setup()
  const { writes } = mount('/g/7/settle/current/Simplified')
  await screen.findByRole('link', { name: 'Bob (You)' })
  await user.click(screen.getByRole('button', { name: 'Finalise' }))
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  act(() => window.dispatchEvent(new Event('offline')))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Finalise' })).toBeDisabled()
  online.mockReturnValue(true)
  act(() => window.dispatchEvent(new Event('online')))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Finalise' })).toBeEnabled())
  expect(writes()).toHaveLength(0)
})
