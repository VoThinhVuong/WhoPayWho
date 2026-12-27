import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, it, expect, vi } from 'vitest'
import App from '../../app/App'
import { clearSession } from '@/shared/queries'

afterEach(() => {
  vi.unstubAllGlobals()
  clearSession()
})

const group = { name: 'Hà Nội', id: '00000000-0000-4000-8000-000000000009', isCreator: true, currency: 'VND', currencyLocked: true }
function renderSettings() {
  const fetch = vi.fn(async (path: string, init?: RequestInit) => {
    if (path === '/api/auth/me') return Response.json({ id: '1', name: 'Mai', kind: 'Guest' })
    if (path === '/api/auth/csrf') return Response.json({ token: 'test-token' })
    if (path === '/groups/00000000-0000-4000-8000-000000000009/deletion-preview')
      return Response.json({
        groupId: '00000000-0000-4000-8000-000000000009',
        name: group.name,
        memberCount: 4,
        eventCount: 1,
        invitationCount: 3,
        hasSnapshot: true,
        legacyRepaymentCount: 2,
        reviewVersion: '9-3',
      })
    if (path === '/groups/00000000-0000-4000-8000-000000000009' && init?.method === 'DELETE')
      return Response.json({ code: 'stale_review' }, { status: 409 })
    if (path === '/groups/00000000-0000-4000-8000-000000000009') return Response.json(group)
    throw Error('Unexpected request ' + path)
  })
  vi.stubGlobal('fetch', fetch)
  render(
    <MemoryRouter initialEntries={['/g/00000000-0000-4000-8000-000000000009/settings']}>
      <App />
    </MemoryRouter>,
  )
  return fetch
}

it('requires the exact group name, shows the impact and resets the name on stale reviews', async () => {
  const user = userEvent.setup()
  const fetch = renderSettings()
  expect(await screen.findByLabelText('Currency')).toBeDisabled()
  await user.click(await screen.findByRole('button', { name: 'Delete group' }))
  const dialog = within(await screen.findByRole('dialog'))
  const confirm = await dialog.findByRole('button', { name: 'Delete group' })
  expect(dialog.getByText('4 memberships')).toBeVisible()
  expect(dialog.getByText('1 event')).toBeVisible()
  expect(dialog.getByText('2 past repayments')).toBeVisible()
  expect(dialog.getByText('Latest settlement')).toBeVisible()
  expect(confirm).toBeDisabled()
  const name = dialog.getByRole('textbox')
  await user.type(name, 'Ha Noi')
  expect(confirm).toBeDisabled()
  await user.clear(name)
  await user.type(name, group.name)
  await user.click(confirm)
  expect(fetch).toHaveBeenCalledWith(
    '/groups/00000000-0000-4000-8000-000000000009',
    expect.objectContaining({
      method: 'DELETE',
      body: JSON.stringify({ confirmationName: group.name, reviewVersion: '9-3' }),
    }),
  )
  expect(await dialog.findByRole('alert')).toHaveTextContent('The group changed')
  await user.click(dialog.getByRole('button', { name: 'Review again' }))
  expect(await dialog.findByRole('textbox')).toHaveValue('')
  expect(dialog.getByRole('button', { name: 'Delete group' })).toBeDisabled()
})
