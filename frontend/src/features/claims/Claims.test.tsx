import { StrictMode } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import ClaimPage from './ClaimPage'

afterEach(() => {
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

it('asks for fresh confirmation if the invitation was renamed while open', async () => {
  let version = 1
  const fetch = vi.fn(async (path: string) => {
    if (path === '/api/auth/me') return Response.json({ id: '9', name: 'Robert' })
    if (path === '/api/auth/csrf') return Response.json({ token: 'csrf' })
    if (path === '/api/claims/pending')
      return Response.json({
        claimId: '7',
        memberName: version === 1 ? 'Bob' : 'Bobby',
        groupName: 'Picnic',
        reviewVersion: String(version),
      })
    if (path === '/api/claims/confirm') {
      version++
      return Response.json({ code: 'claim_changed' }, { status: 409 })
    }
    throw Error('Unexpected request')
  })
  vi.stubGlobal('fetch', fetch)
  render(
    <MemoryRouter>
      <ClaimPage />
    </MemoryRouter>,
  )
  await userEvent.click(await screen.findByRole('button', { name: 'Join as Bob' }))
  expect(await screen.findByRole('button', { name: 'Join as Bobby' })).toBeEnabled()
  expect(screen.getByRole('alert')).toHaveTextContent('invitation changed')
  expect(version).toBe(2)
})

it('removes the secret, previews once and waits for explicit confirmation', async () => {
  window.history.replaceState(null, '', '/claim#t=private-token')
  const fetch = vi.fn(async (path: string, options?: RequestInit) => {
    if (path === '/api/auth/me') return Response.json({ id: '9', name: 'Robert' })
    if (path === '/api/auth/csrf') return Response.json({ token: 'csrf' })
    if (path === '/api/claims/pending' && options?.method === 'POST')
      return new Response(null, { status: 204 })
    if (path === '/api/claims/pending')
      return Response.json({
        claimId: '7',
        memberName: 'Bob',
        groupName: 'Picnic',
        reviewVersion: 'v1',
      })
    if (path === '/api/claims/confirm') return Response.json({ groupId: '2', memberId: '3' })
    throw new Error('Unexpected request')
  })
  vi.stubGlobal('fetch', fetch)
  render(
    <StrictMode>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<ClaimPage />} />
          <Route path="/g/2" element={<h1>Joined group</h1>} />
        </Routes>
      </MemoryRouter>
    </StrictMode>,
  )
  const button = await screen.findByRole('button', { name: 'Join as Bob' })
  expect(window.location.hash).toBe('')
  expect(screen.getByText('Robert')).toBeInTheDocument()
  expect(
    fetch.mock.calls.filter(
      ([path, options]) => path === '/api/claims/pending' && options?.method === 'POST',
    ),
  ).toHaveLength(1)
  expect(
    fetch.mock.calls.some(([path]) => path.includes('private-token') || path.endsWith('confirm')),
  ).toBe(false)
  await userEvent.click(button)
  expect(await screen.findByRole('heading', { name: 'Joined group' })).toBeVisible()
  expect(fetch).toHaveBeenLastCalledWith(
    '/api/claims/confirm',
    expect.objectContaining({
      body: JSON.stringify({ claimId: '7', accountId: '9', reviewVersion: 'v1' }),
    }),
  )
})

it('offers a guest login with a clean return path for an anonymous preview', async () => {
  vi.stubGlobal('fetch', async (path: string) =>
    path === '/api/auth/me'
      ? new Response(null, { status: 401 })
      : Response.json({ claimId: '7', memberName: 'Bob', groupName: 'Picnic', reviewVersion: 'v1' }),
  )
  render(
    <MemoryRouter>
      <ClaimPage />
    </MemoryRouter>,
  )
  expect(await screen.findByRole('link', { name: /Sign in/ })).toHaveAttribute(
    'href',
    '/?returnTo=/claim',
  )
  expect(screen.queryByRole('button', { name: /Join/ })).toBeNull()
})
