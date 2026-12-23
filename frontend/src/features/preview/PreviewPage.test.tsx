import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { expect, it, vi } from 'vitest'
import PreviewPage, { LoginView } from './PreviewPage'

it('keeps demo credentials out of the submit callback, even when visible', async () => {
  const submit = vi.fn()
  const user = userEvent.setup()
  render(<LoginView sample busy={false} error="" onSubmit={submit} />)
  await user.click(screen.getByRole('button', { name: 'Show password' }))
  expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'text')
  await user.click(screen.getByRole('button', { name: 'Create account' }))
  expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password')
  expect(screen.getByLabelText('Username')).toHaveAttribute('readonly')
  await user.click(screen.getByRole('button', { name: 'Create account' }))
  expect(submit).toHaveBeenCalledWith('', '', true)
})

it('shows the event history and suggested transfers', async () => {
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={['/preview/social?screen=breakdown']}>
      <Routes>
        <Route path="/preview/social" element={<PreviewPage />} />
      </Routes>
    </MemoryRouter>,
  )
  expect(screen.getByText('500.000 ₫')).toBeVisible()
  await user.click(screen.getByRole('link', { name: 'See transfers' }))
  expect(screen.getByText('Lan pays you')).toBeVisible()
  expect(screen.getByText('An pays you')).toBeVisible()
  expect(screen.getByText('220.000 ₫')).toBeVisible()
  expect(screen.getByText('280.000 ₫')).toBeVisible()
})
