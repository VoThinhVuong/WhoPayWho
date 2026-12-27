import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { queryClient, setSession } from '@/shared/queries'
import MembersPage from './MembersPage'

afterEach(() => {
  vi.unstubAllGlobals()
  queryClient.clear()
})

function renderMembers(creator: boolean, path = '/g/4/members', lastPlaceTaken = false) {
  setSession({ id: '9', name: 'Robert', kind: 'Guest' })
  let active = false
  let full = false
  const fetch = vi.fn(async (url: string, options: RequestInit) => {
    if (url === '/api/auth/csrf') return Response.json({ token: 'csrf' })
    if (url === '/groups/4')
      return Response.json({ name: 'Trip', currency: 'USD', isCreator: creator, myMembershipId: '1' })
    if (url === '/groups/4/members')
      return Response.json([
        { id: '1', name: 'Bob', isCreator: creator, canRename: true },
        { id: '2', name: 'Chi', isPlaceholder: true, canRename: creator, canRemove: creator },
        ...Array.from({ length: lastPlaceTaken ? (full ? 18 : 17) : 0 }, (_, index) => ({
          id: index + 3,
          name: 'Member ' + (index + 3),
        })),
      ])
    if (url === '/groups/4/balances')
      return Response.json([
        { memberId: '1', balance: 40 },
        { memberId: '2', balance: -40 },
      ])
    if (url === '/groups/4/claims') return Response.json([{ id: '2', active }])
    if (url === '/groups/4/claims/2' && options.method === 'POST') {
      active = true
      return Response.json({ token: 'link-secret', expiresAt: '2030-01-01T10:00:00Z' })
    }
    if (url === '/groups/4/claims/2' && options.method === 'DELETE') {
      active = false
      return new Response(null, { status: 204 })
    }
    if (url === '/groups/4/members/batch') {
      if (!lastPlaceTaken) return Response.json([])
      full = true
      return Response.json({ code: 'group_member_limit' }, { status: 409 })
    }
    throw new Error('Unexpected request')
  })
  vi.stubGlobal('fetch', fetch)
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/g/:groupId/members" element={<MembersPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return fetch
}

it('offers personal QR links to creators without storing secrets in query data', async () => {
  const user = userEvent.setup()
  renderMembers(true)
  await user.click(await screen.findByRole('button', { name: 'Invite' }))
  expect(await screen.findByLabelText('Private link')).toHaveValue(
    location.origin + '/claim#t=link-secret',
  )
  expect(screen.getByTitle('Private invitation for Chi')).toBeInTheDocument()
  expect(JSON.stringify(queryClient.getQueriesData({}))).not.toContain('link-secret')
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Revoke' }))
  await waitFor(() => expect(screen.queryByLabelText('Private link')).toBeNull())
  expect(await screen.findByRole('button', { name: 'Invite' })).toBeVisible()
})

it('refreshes capacity after a competing batch and preserves the rejected names', async () => {
  const user = userEvent.setup()
  renderMembers(true, '/g/4/members?add=1', true)
  const dialog = within(await screen.findByRole('dialog'))
  const names = dialog.getByLabelText('Member names')
  const submit = dialog.getByRole('button', { name: 'Add members' })
  expect(dialog.getByText('1 place left')).toBeVisible()
  await user.type(names, 'Lan, An')
  expect(dialog.getByText('Remove 1 name to fit the group.')).toBeVisible()
  expect(submit).toBeDisabled()
  await user.clear(names)
  expect(submit).toBeEnabled()
  await user.click(submit)
  expect(await dialog.findByRole('alert')).toHaveTextContent('up to 20 members')
  await waitFor(() => expect(names).toBeDisabled())
  expect(dialog.getByLabelText('Name 1')).toHaveValue('Lan')
  expect(submit).toBeDisabled()
  await user.keyboard('{Escape}')
  expect(screen.getByRole('button', { name: 'Add members' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Invite' })).toBeEnabled()
  expect(screen.getAllByRole('button', { name: 'Rename' })[0]).toBeEnabled()
})

it('allows ordinary members to add names but hides invitations and other rename actions', async () => {
  const user = userEvent.setup()
  const fetch = renderMembers(false, '/g/4/members?add=1')
  const dialog = within(await screen.findByRole('dialog'))
  await user.type(dialog.getByLabelText('Member names'), 'Bob{Enter}An')
  await user.click(dialog.getByRole('button', { name: 'Add members' }))
  expect(dialog.getByRole('alert')).toHaveTextContent('unique')
  await user.click(dialog.getByLabelText('Remove Bob from this list'))
  await user.click(dialog.getByRole('button', { name: 'Add members' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(screen.getAllByRole('button', { name: 'Rename' })).toHaveLength(1)
  expect(screen.queryByRole('button', { name: 'Invite' })).toBeNull()
  expect(fetch.mock.calls.some(([path]) => path.endsWith('/claims'))).toBe(false)
  expect(fetch).toHaveBeenCalledWith(
    '/groups/4/members/batch',
    expect.objectContaining({ body: JSON.stringify({ names: ['An'] }) }),
  )
})
