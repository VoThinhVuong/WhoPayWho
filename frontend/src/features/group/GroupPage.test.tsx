import { afterEach, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Routes, Route } from 'react-router'
import '@/app/resources'
import i18n from '@/shared/i18n'
import { queryClient, setSession } from '@/shared/queries'
import GroupPage from './GroupPage'

afterEach(() => {
  queryClient.clear()
  vi.unstubAllGlobals()
})

function mount(creator: boolean, allSettled = false, settlementReturn?: string) {
  setSession({ id: '80', kind: 'Guest', name: 'An' })
  const key = ['groups', '80', '7']
  queryClient.setQueryData([...key, 'detail'], {
    name: 'Trip',
    currency: 'VND',
    isCreator: creator,
    myMembershipId: '3',
  })
  queryClient.setQueryData(
    [...key, 'members'],
    [
      { id: '3', name: 'An' },
      { id: '4', name: 'Chi' },
      { id: '5', name: 'Minh' },
    ],
  )
  queryClient.setQueryData(
    [...key, 'balances'],
    [
      { memberId: '3', balance: 0 },
      { memberId: '4', balance: allSettled ? 0 : 10 },
      { memberId: '5', balance: allSettled ? 0 : -10 },
    ],
  )
  const fields = {
    date: '2026-12-25',
    payments: [{ memberId: '3' }, { memberId: '4' }],
    total: 100000,
  }
  queryClient.setQueryData(
    [...key, 'events'],
    [
      { ...fields, id: '1', title: 'Dinner', isAccountedFor: false },
      { ...fields, id: '2', title: 'Taxi', isAccountedFor: true },
      {
        ...fields,
        date: '2026-12-24',
        id: '3',
        title: 'Refund',
        total: -10000,
        isAccountedFor: false,
      },
    ],
  )
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[{ pathname: '/g/7', state: { settlementReturn } }]}>
        <Routes>
          <Route path="/g/:groupId" element={<GroupPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}
it('mixes checked and unchecked events by date and ID and distinguishes a personal zero', async () => {
  await i18n.changeLanguage('en')
  mount(false)
  expect(screen.getByText('Your net balance is zero')).toBeVisible()
  expect(screen.getByRole('link', { name: 'See breakdown' })).toHaveAttribute(
    'href',
    '/g/7/breakdown/current/Simplified/3',
  )
  expect(screen.getByRole('link', { name: 'Settle up' })).toHaveAttribute('href', '/g/7/settle')
  expect(screen.queryByRole('checkbox')).toBeNull()
  expect(screen.getByRole('link', { name: 'Group settings' })).toBeVisible()
  expect(
    screen
      .getAllByRole('article')
      .slice(1)
      .map((node) => node.querySelector('strong')?.textContent),
  ).toEqual(['Taxi', 'Dinner', 'Refund'])
  expect(screen.getAllByText(/Paid by You, Chi/)).toHaveLength(2)
  expect(screen.getByText(/Received by You, Chi/)).toBeVisible()
  expect(screen.getByRole('link', { name: 'Add event' })).toHaveAttribute('href', '/g/7/events/new')
  expect(screen.getByRole('link', { name: /Taxi/ })).toHaveAttribute('href', '/g/7/events/2')
  expect(screen.getByText(/-10\.000/)).toBeVisible()
})
it('requires explicit confirmation before reopening and restores focus after cancel', async () => {
  const user = userEvent.setup()
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  mount(true, true, '/g/7/settle/current/Direct')
  expect(screen.getByText('Your net balance is zero')).toBeVisible()
  expect(screen.getByRole('link', { name: 'Settle up' })).toHaveAttribute(
    'href',
    '/g/7/settle/current/Direct',
  )
  const taxi = screen.getByRole('checkbox', { name: 'Taxi' })
  await user.click(taxi)
  expect(screen.getByRole('dialog')).toHaveTextContent(/outside the app/)
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  await waitFor(() => expect(taxi).toHaveFocus())
  expect(taxi).toBeChecked()
  expect(fetch).not.toHaveBeenCalled()
})
