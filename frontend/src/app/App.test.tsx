import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import App from './App'
import { queryClient, setSession } from '@/shared/queries'

afterEach(() => queryClient.clear())
vi.mock('@/features/dashboard/Dashboard', () => ({ default: () => <h1>Dashboard</h1> }))
vi.mock('@/features/claims/ClaimPage', () => ({ default: () => <h1>Join group</h1> }))

// Exercise routing independently of requests made by the account screens.
vi.mock('@/features/auth/LoginPage', () => ({ default: () => <h1>Account</h1> }))
vi.mock('@/features/auth/ReviewPage', () => ({
  default: function Review() {
    return <h1>Samples</h1>
  },
}))

it.each([
  ['/', 'Account'],
  ['/g/9/members', 'Account'],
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

it.each([
  ['/', 'Dashboard'],
  ['/my-groups', 'Dashboard'],
  ['/?returnTo=/claim', 'Join group'],
  ['/?returnTo=//outside.test', 'Dashboard'],
  ['/account', 'Account'],
])('routes signed-in sessions at %s to %s', async (path, heading) => {
  setSession({ id: 1, kind: 'Registered', name: 'An' })
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
  expect(await screen.findByRole('heading', { name: heading })).toBeVisible()
})
