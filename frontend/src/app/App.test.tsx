import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { expect, it, vi } from 'vitest'
import App from './App'

// Exercise routing independently of requests made by the account screens.
vi.mock('@/features/auth/LoginPage', () => ({ default: () => <h1>Account</h1> }))
vi.mock('@/features/auth/ReviewPage', () => ({
  default: function Review() {
    return <h1>Samples</h1>
  },
}))

it.each([
  ['/', 'Account'],
  ['/preview/social', 'Samples'],
  ['/unknown', 'Account'],
])('routes %s to %s', async (path, heading) => {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
  expect(await screen.findByRole('heading', { name: heading })).toBeVisible()
})
