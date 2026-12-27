import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Routes, Route } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import { queryClient, setSession } from '@/shared/queries'
import { duplicateIndices, splitNames } from '../members/MemberNames'
import Dashboard from './Dashboard'

afterEach(() => {
  vi.unstubAllGlobals()
  queryClient.clear()
})

it('recognises duplicate display names without dropping accents or silently discarding rows', () => {
  const names = splitNames('  An, ,an, Ân\r\nChi\nA\u0302n  ')
  expect(names).toHaveLength(5)
  expect(duplicateIndices(names, ['CHI'])).toEqual([1, 3, 4])
})

function renderDashboard() {
  setSession({ id: '1', name: 'Alice', kind: 'Guest' })
  const post = vi.fn()
  vi.stubGlobal('fetch', async (path: string, options: RequestInit) => {
    if (path === '/api/dashboard')
      return Response.json({
        groups: [1, 2].map((id) => ({
          id,
          name: 'Lunch',
          balance: id === 1 ? 40 : -30,
          currency: 'USD',
          memberCount: 3,
          uncheckedEventCount: 2,
        })),
        groupsPendingReview: [],
        totals: [
          { currency: 'USD', owedToMe: 40, iOwe: 30 },
          { currency: 'VND', owedToMe: 500000, iOwe: 200000 },
        ],
      })
    if (path === '/api/auth/csrf') return Response.json({ token: 'csrf' })
    if (path === '/groups' && options.method === 'POST') {
      post(JSON.parse(String(options.body)))
      return Response.json({ id: '7' })
    }
    throw new Error('Unexpected request')
  })
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/g/7" element={<p>New group opened</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return post
}

it('disambiguates same-name groups and keeps both directions and currencies visible', async () => {
  renderDashboard()
  const links = await screen.findAllByRole('link', { name: /Lunch/ })
  expect(links.map((link) => link.getAttribute('href'))).toEqual(['/g/2', '/g/1'])
  expect(links[0]).toHaveTextContent('Lunch #2')
  const totals = screen.getByRole('region', { name: 'Dashboard' })
  for (const amount of ['$40.00', '$30.00', '500.000 ₫', '200.000 ₫']) {
    expect(within(totals).getByText(amount)).toBeVisible()
  }
})

it('keeps the whole list editable until conflicts are resolved, then submits once', async () => {
  const user = userEvent.setup()
  const post = renderDashboard()
  await user.click(await screen.findByRole('button', { name: 'Create group' }))
  const dialog = within(screen.getByRole('dialog'))
  await user.type(dialog.getByLabelText('Group name'), 'Beach')
  await user.click(dialog.getByLabelText('Add people (optional)'))
  await user.paste('Alice, Binh\nBINH')
  const submit = dialog.getByRole('button', { name: 'Create group' })
  await user.click(submit)
  expect(dialog.getByRole('alert')).toHaveTextContent('unique')
  expect(post).not.toHaveBeenCalled()
  await user.click(dialog.getByLabelText('Remove Alice from this list'))
  const second = dialog.getByLabelText('Name 2')
  await user.clear(second)
  await user.type(second, 'Chi')
  await user.type(dialog.getByLabelText('Add people (optional)'), 'An')
  await user.click(submit)
  expect(await screen.findByText('New group opened')).toBeVisible()
  expect(post).toHaveBeenCalledExactlyOnceWith({
    name: 'Beach',
    currency: 'VND',
    memberNames: ['Binh', 'Chi', 'An'],
  })
})

it('allows 19 additional nonblank names because the creator uses one place', async () => {
  const user = userEvent.setup()
  const post = renderDashboard()
  await user.click(await screen.findByRole('button', { name: 'Create group' }))
  const dialog = within(screen.getByRole('dialog'))
  const names = Array.from({ length: 19 }, (_, index) => 'Guest ' + (index + 1))
  await user.type(dialog.getByLabelText('Group name'), 'Beach')
  await user.click(dialog.getByLabelText('Add people (optional)'))
  await user.paste([...names, '  ', 'Extra'].join(','))
  const submit = dialog.getByRole('button', { name: 'Create group' })
  expect(submit).toBeDisabled()
  expect(dialog.getByText('Remove 1 name to fit the group.')).toBeVisible()
  await user.click(dialog.getByLabelText('Remove Extra from this list'))
  expect(submit).toBeEnabled()
  await user.click(submit)
  expect(await screen.findByText('New group opened')).toBeVisible()
  expect(post).toHaveBeenCalledExactlyOnceWith({
    name: 'Beach',
    currency: 'VND',
    memberNames: names,
  })
})
