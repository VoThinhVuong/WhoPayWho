import { act, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import App from './App'
import { queryClient, setSession } from '@/shared/queries'

afterEach(() => {
  queryClient.clear()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
vi.mock('@/features/dashboard/Dashboard', () => ({ default: () => <h1>Dashboard</h1> }))
vi.mock('@/features/claims/ClaimPage', () => ({ default: () => <h1>Join group</h1> }))
vi.mock('@/features/settlements/SettlementPage', () => ({
  default: () => <h1>Settlement</h1>,
}))

// Exercise routing independently of requests made by the account screens.
vi.mock('@/features/auth/LoginPage', () => ({ default: () => <h1>Account</h1> }))
vi.mock('@/features/auth/ReviewPage', () => ({
  default: function Review() {
    return <h1>Samples</h1>
  },
}))

it.each([
  ['/', 'Account'],
  ['/g/00000000-0000-4000-8000-000000000009/members', 'Account'],
  ['/g/00000000-0000-4000-8000-000000000009/settle/current/Direct', 'Account'],
  ['/preview/social', 'Samples'],
  ['/unknown', 'Account'],
])('routes %s to %s', async (path, heading) => {
  setSession(null)
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
  expect(await screen.findByRole('heading', { name: heading })).toBeVisible()
})

it('keeps a cold offline route and checks account then group on reconnection', async () => {
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  const requests: string[] = []
  vi.stubGlobal('fetch', async (path: string) => {
    requests.push(path)
    if (path === '/api/auth/me') return Response.json({ id: '00000000-0000-4000-8000-000000000003', name: 'An', kind: 'Registered' })
    if (path === '/groups/00000000-0000-4000-8000-000000000009') return Response.json({ id: '00000000-0000-4000-8000-000000000009' })
    throw new Error('Unexpected request ' + path)
  })
  render(
    <MemoryRouter initialEntries={['/g/00000000-0000-4000-8000-000000000009/settle/latest']}>
      <App />
    </MemoryRouter>,
  )
  expect(screen.getByRole('alert')).toHaveTextContent('offline')
  expect(screen.queryByRole('heading', { name: 'Account' })).toBeNull()
  expect(requests).toEqual([])
  online.mockReturnValue(true)
  act(() => window.dispatchEvent(new Event('online')))
  expect(await screen.findByRole('heading', { name: 'Settlement' })).toBeVisible()
  expect(requests.slice(0, 2)).toEqual(['/api/auth/me', '/groups/00000000-0000-4000-8000-000000000009'])
})

it('checks the returning tab and evacuates the old account’s group cache', async () => {
  const oldKey = ['groups', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000009', 'detail']
  setSession({ id: '00000000-0000-4000-8000-000000000001', name: 'Old', kind: 'Registered' })
  queryClient.setQueryData(oldKey, { id: '00000000-0000-4000-8000-000000000009' })
  vi.stubGlobal('fetch', async (path: string) => {
    if (path === '/api/auth/me') return Response.json({ id: '00000000-0000-4000-8000-000000000002', name: 'New', kind: 'Registered' })
    if (path === '/groups/00000000-0000-4000-8000-000000000009') return new Response(null, { status: 404 })
    throw new Error('Unexpected request ' + path)
  })
  render(
    <MemoryRouter initialEntries={['/g/00000000-0000-4000-8000-000000000009/settle/latest']}>
      <App />
    </MemoryRouter>,
  )
  expect(await screen.findByRole('heading', { name: 'Settlement' })).toBeVisible()
  act(() => window.dispatchEvent(new Event('focus')))
  await waitFor(() => expect(screen.queryByRole('heading', { name: 'Settlement' })).toBeNull())
  expect(await screen.findByRole('heading', { name: 'Dashboard' })).toBeVisible()
  expect(queryClient.getQueryData(oldKey)).toBeUndefined()
})

it.each([
  ['/', 'Dashboard'],
  ['/my-groups', 'Dashboard'],
  ['/?returnTo=/claim', 'Join group'],
  ['/?returnTo=//outside.test', 'Dashboard'],
  ['/?returnTo=/g/00000000-0000-4000-8000-000000000009/settle', 'Settlement'],
  ['/?returnTo=/g/00000000-0000-4000-8000-000000000009/settle/current/Direct', 'Settlement'],
  ['/?returnTo=/g/00000000-0000-4000-8000-000000000009/settle/current/Simplified', 'Settlement'],
  ['/?returnTo=/g/00000000-0000-4000-8000-000000000009/settle/latest', 'Settlement'],
  ['/?returnTo=/g/00000000-0000-4000-8000-000000000009/settle/current/Other', 'Dashboard'],
  ['/?returnTo=/g/00000000-0000-4000-8000-000000000009/settle/current/00000000-0000-4000-8000-000000000002', 'Dashboard'],
  ['/?returnTo=/g/00000000-0000-4000-8000-000000000009/settle/current/direct', 'Dashboard'],
  ['/g/00000000-0000-4000-8000-000000000009/settle/current/unknown', 'Dashboard'],
  ['/account', 'Account'],
])('routes signed-in sessions at %s to %s', async (path, heading) => {
  setSession({ id: '00000000-0000-4000-8000-000000000001', kind: 'Registered', name: 'An' })
  queryClient.setQueryData(['groups', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000009', 'detail'], { id: '00000000-0000-4000-8000-000000000009' })
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
  expect(await screen.findByRole('heading', { name: heading })).toBeVisible()
})
