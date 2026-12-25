import { StrictMode } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import ClaimPage from './ClaimPage'
import InvitePage from './InvitePage'

afterEach(() => {
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
})

it('removes the secret, previews once and waits for explicit confirmation', async () => {
  window.history.replaceState(null, '', '/claim#t=private-token')
  const fetch = vi.fn(async (path: string, options?: RequestInit) => {
    if (path === '/api/auth/me') return Response.json({ id: 9, name: 'Robert' })
    if (path === '/api/auth/csrf') return Response.json({ token: 'csrf' })
    if (path === '/api/claims/pending' && options?.method === 'POST')
      return new Response(null, { status: 204 })
    if (path === '/api/claims/pending')
      return Response.json({ claimId: 7, memberName: 'Bob', groupName: 'Picnic' })
    if (path === '/api/claims/confirm') return Response.json({ groupId: 2, memberId: 3 })
    throw new Error('Unexpected request')
  })
  vi.stubGlobal('fetch', fetch)
  render(
    <StrictMode>
      <MemoryRouter>
        <ClaimPage />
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
  expect(await screen.findByRole('status')).toHaveTextContent('You joined as Bob')
  expect(fetch).toHaveBeenLastCalledWith(
    '/api/claims/confirm',
    expect.objectContaining({ body: JSON.stringify({ claimId: 7, accountId: 9 }) }),
  )
})

it('offers a guest login with a clean return path for an anonymous preview', async () => {
  vi.stubGlobal('fetch', async (path: string) =>
    path === '/api/auth/me'
      ? new Response(null, { status: 401 })
      : Response.json({ claimId: 7, memberName: 'Bob', groupName: 'Picnic' }),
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

it('generates a local QR with a private link and hides both on revocation', async () => {
  const fetch = vi.fn(async (path: string, options?: RequestInit) => {
    if (path === '/api/auth/csrf') return Response.json({ token: 'csrf' })
    if (path === '/groups/4') return Response.json({ name: 'Trip' })
    if (path === '/groups/4/claims') return Response.json([{ id: 2, name: 'Chi', active: false }])
    if (path === '/groups/4/claims/2' && options?.method === 'POST')
      return Response.json({ token: 'link-secret', expiresAt: '2026-01-01T10:00:00Z' })
    if (path === '/groups/4/claims/2' && options?.method === 'DELETE')
      return new Response(null, { status: 204 })
    throw new Error('Unexpected request')
  })
  vi.stubGlobal('fetch', fetch)
  render(
    <MemoryRouter initialEntries={['/invites/4']}>
      <Routes>
        <Route path="/invites/:groupId" element={<InvitePage />} />
      </Routes>
    </MemoryRouter>,
  )
  await userEvent.click(await screen.findByRole('button', { name: 'Invite' }))
  expect(await screen.findByLabelText('Private link')).toHaveValue(
    location.origin + '/claim#t=link-secret',
  )
  expect(screen.getByTitle('Private invitation for Chi')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Revoke' }))
  expect(await screen.findByText('Invitation revoked for Chi.')).toBeInTheDocument()
  expect(screen.queryByTitle('Private invitation for Chi')).toBeNull()
  expect(screen.queryByLabelText('Private link')).toBeNull()
})
