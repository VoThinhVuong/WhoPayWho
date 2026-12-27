import { it, expect, vi, afterEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Routes, Route } from 'react-router'
import '@/app/resources'
import { queryClient, setSession, refreshGroups } from '@/shared/queries'
import EventEditorPage from './EventEditorPage'

afterEach(() => {
  queryClient.clear()
  vi.unstubAllGlobals()
})
function open(mode: 'new' | 'edit' = 'new') {
  setSession({ id: '8', kind: 'Guest', name: 'A' })
  let people = [
    { id: '1', name: 'A' },
    { id: '2', name: 'B' },
  ]
  const previews: AbortSignal[] = []
  const writes: unknown[] = []
  let savedTitle = 'Saved tea'
  const fetch = vi.fn(async (url: string, options: RequestInit) => {
    if (url.endsWith('/members')) return Response.json(people)
    if (url.endsWith('/csrf')) return Response.json({ token: 't' })
    if (url.endsWith('/preview')) {
      previews.push(options.signal!)
      if (mode === 'new' && previews.length === 1) return new Promise<Response>(() => {})
      return Response.json({ members: [{ memberId: '1', paid: 200, share: 100, net: 100 }] })
    }
    if (url.endsWith('/events')) {
      writes.push(JSON.parse(String(options.body)))
      throw new TypeError('disconnected')
    }
    if (url.endsWith('/events/11'))
      return Response.json({
        id: '11',
        title: savedTitle,
        date: '2025-01-10',
        total: 200,
        split: 'Equal',
        payments: [{ memberId: '1', amount: 200 }],
        participants: [
          { memberId: '1', value: 0 },
          { memberId: '2', value: 0 },
        ],
        itemization: null,
        isAccountedFor: false,
      })
    return Response.json({ id: '4', myMembershipId: '1', name: 'Trip', currency: 'VND' })
  })
  vi.stubGlobal('fetch', fetch)
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[mode === 'edit' ? '/g/4/events/11/edit' : '/g/4/events/new']}>
        <Routes>
          <Route path="/g/:groupId/events/new" element={<EventEditorPage mode="new" />} />
          <Route
            path="/g/:groupId/events/:eventId/edit"
            element={<EventEditorPage mode="edit" />}
          />
          <Route path="/g/4" element={<p>Home</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return {
    previews,
    writes,
    add: () => {
      people = [...people, { id: '3', name: 'C' }]
      return refreshGroups()
    },
    renameSaved: () => {
      savedTitle = 'Other member changed tea'
      return refreshGroups()
    },
  }
}
it('cancels obsolete previews, preserves selections on refresh and never retries uncertain writes', async () => {
  const { previews, writes, add } = open()
  fireEvent.change(await screen.findByLabelText('Event name'), { target: { value: 'Tea' } })
  const total = screen.getByLabelText(/Total/)
  fireEvent.change(total, { target: { value: '100' } })
  await waitFor(() => expect(previews.length).toBe(1), { timeout: 3000 })
  fireEvent.change(total, { target: { value: '200' } })
  expect(previews[0].aborted).toBe(true)
  const save = screen.getByRole('button', { name: 'Save event' })
  expect(save).toBeDisabled()
  await waitFor(() => expect(save).toBeEnabled(), { timeout: 3000 })
  await add()
  await waitFor(() => expect(screen.getAllByRole('checkbox')).toHaveLength(3))
  expect(screen.getAllByRole('checkbox')[2]).not.toBeChecked()
  fireEvent.click(save)
  await screen.findByText(/Check the group/)
  expect(writes).toEqual([
    expect.objectContaining({
      title: 'Tea',
      total: '200',
      participants: [expect.anything(), expect.anything()],
    }),
  ])
}, 10000)
it('cancels without writing an unfinished event', async () => {
  const { writes } = open()
  fireEvent.change(await screen.findByLabelText('Event name'), { target: { value: 'Tea' } })
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  await screen.findByText('Home')
  expect(writes).toHaveLength(0)
})

it('preserves edits and requires review when the saved event changes', async () => {
  const { renameSaved, writes } = open('edit')
  const title = await screen.findByLabelText('Event name')
  fireEvent.change(title, { target: { value: 'My local edit' } })
  const save = screen.getByRole('button', { name: 'Save event' })
  await waitFor(() => expect(save).toBeEnabled())
  await renameSaved()
  expect(await screen.findByText(/The saved event changed/)).toBeVisible()
  expect(title).toHaveValue('My local edit')
  expect(save).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Continue with my edits' }))
  await waitFor(() => expect(save).toBeEnabled())
  expect(writes).toHaveLength(0)
})
