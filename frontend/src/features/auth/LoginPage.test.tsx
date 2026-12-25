import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../../app/App'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('keeps sample login and navigation independent of the account API', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  const user = userEvent.setup()
  render(
    <MemoryRouter initialEntries={['/preview/social']}>
      <App />
    </MemoryRouter>,
  )
  expect(screen.getByLabelText('Username')).toHaveAttribute('readonly')
  await user.click(screen.getByRole('button', { name: 'Sign in' }))
  expect(screen.getByLabelText('Sample screen')).toHaveValue('groups')
  expect(fetch).not.toHaveBeenCalled()
})

it('uses fresh antiforgery tokens for live sign-in and sign-out', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ enabled: false }))
    .mockResolvedValueOnce(Response.json({ token: 'before' }))
    .mockResolvedValueOnce(Response.json({ id: 4, name: 'Minh' }))
    .mockResolvedValueOnce(Response.json({ token: 'after' }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
  vi.stubGlobal('fetch', fetch)
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <App />
    </MemoryRouter>,
  )
  const password = 'my test passphrase'
  await user.type(screen.getByLabelText('Username'), 'Minh')
  await user.type(screen.getByLabelText('Password'), password)
  await user.click(await screen.findByRole('button', { name: 'Sign in' }))
  expect(await screen.findByText('Signed in as Minh')).toBeInTheDocument()
  expect(fetch).toHaveBeenCalledWith(
    '/api/auth/login',
    expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({ username: 'Minh', password }),
      headers: expect.objectContaining({ 'X-CSRF-TOKEN': 'before' }),
    }),
  )
  await user.click(screen.getByRole('button', { name: 'Sign out' }))
  await waitFor(() => expect(screen.getByLabelText('Username')).toBeEnabled())
  expect(fetch).toHaveBeenLastCalledWith(
    '/api/auth/logout',
    expect.objectContaining({
      method: 'POST',
      headers: { 'X-CSRF-TOKEN': 'after' },
    }),
  )
})

it.each([false, true])('starts the correct Google flow for a guest session = %s', async (guest) => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(
      guest
        ? Response.json({ id: 8, name: 'Sam', kind: 'Guest' })
        : new Response(null, { status: 401 }),
    )
    .mockResolvedValueOnce(Response.json({ enabled: true }))
    .mockResolvedValueOnce(Response.json({ token: 'fresh' }))
  vi.stubGlobal('fetch', fetch)
  const submit = vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(function (
    this: HTMLFormElement,
  ) {
    expect(this.method).toBe('post')
    expect(this.getAttribute('action')).toBe(guest ? '/api/auth/google/link' : '/api/auth/google')
    const fields = new FormData(this)
    expect(fields.get('__RequestVerificationToken')).toBe('fresh')
    expect(fields.get('returnUrl')).toBe(guest ? '/' : '/claim')
  })
  try {
    render(
      <MemoryRouter initialEntries={[guest ? '/' : '/?returnTo=/claim']}>
        <App />
      </MemoryRouter>,
    )
    await userEvent.click(
      await screen.findByRole('button', {
        name: guest ? 'Connect Google' : 'Continue with Google',
      }),
    )
    await waitFor(() => expect(submit).toHaveBeenCalledOnce())
    expect(screen.queryByRole('alert')).toBeNull()
  } finally {
    submit.mockRestore()
  }
})
