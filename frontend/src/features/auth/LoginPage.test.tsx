import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, it, vi } from 'vitest'
import App from '../../app/App'
import { clearSession, queryClient } from '@/shared/queries'
import i18n, { preferredLanguage } from '@/shared/i18n'

afterEach(() => {
  vi.unstubAllGlobals()
  clearSession()
  void i18n.changeLanguage('en')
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
  expect(await screen.findByLabelText('Username')).toHaveAttribute('readonly')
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
    .mockResolvedValueOnce(
      Response.json({
        id: '00000000-0000-4000-8000-000000000004',
        name: 'Minh',
        kind: 'Registered',
      }),
    )
    .mockResolvedValueOnce(Response.json({ groups: [], totals: [], groupsPendingReview: [] }))
    .mockResolvedValueOnce(Response.json({ enabled: false }))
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
  await user.type(await screen.findByLabelText('Username'), 'Minh')
  await user.type(screen.getByLabelText('Password'), password)
  await user.click(await screen.findByRole('button', { name: 'Sign in' }))
  await user.click(await screen.findByRole('link', { name: 'Account' }))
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
  expect(
    queryClient.getQueryData(['groups', '00000000-0000-4000-8000-000000000004', 'dashboard']),
  ).toBeUndefined()
  expect(fetch).toHaveBeenCalledWith(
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
        ? Response.json({ id: '00000000-0000-4000-8000-000000000008', name: 'Sam', kind: 'Guest' })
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
    expect(fields.get('returnUrl')).toBe(guest ? '/account' : '/claim')
  })
  try {
    render(
      <MemoryRouter initialEntries={[guest ? '/account' : '/?returnTo=/claim']}>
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

it('switches languages before login while preserving typed values and selection', async () => {
  vi.stubGlobal('fetch', async (path: string) =>
    path === '/api/auth/me'
      ? new Response(null, { status: 401 })
      : Response.json({ enabled: false }),
  )
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <App />
    </MemoryRouter>,
  )
  await user.type(await screen.findByLabelText('Username'), 'Minh')
  await user.selectOptions(screen.getByRole('combobox', { name: 'Language' }), 'vi')
  expect(screen.getByLabelText('Tên đăng nhập')).toHaveValue('Minh')
  expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeVisible()
  expect(document.documentElement.lang).toBe('vi')
  expect(preferredLanguage()).toBe('vi')
})

it('requests a reset code and submits a new password with fresh CSRF tokens', async () => {
  const fetch = vi.fn(async (path: string) => {
    if (path === '/api/auth/me') return new Response(null, { status: 401 })
    if (path === '/api/auth/google') return Response.json({ enabled: false })
    if (path === '/api/auth/csrf') return Response.json({ token: 'csrf' })
    return new Response(null, { status: 204 })
  })
  vi.stubGlobal('fetch', fetch)
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <App />
    </MemoryRouter>,
  )
  await user.click(await screen.findByText('Forgot password?'))
  await user.type(screen.getByLabelText('Email'), 'reset@example.org')
  await user.click(screen.getByRole('button', { name: 'Send code' }))
  expect(await screen.findByText(/reset code will arrive/)).toBeVisible()
  await user.type(screen.getByLabelText('Email code'), 'example-code')
  await user.type(screen.getByLabelText('New password'), 'new secure test phrase')
  await user.click(screen.getByRole('button', { name: 'Reset password' }))
  expect(await screen.findByText(/Password updated/)).toBeVisible()
  expect(fetch).toHaveBeenCalledWith(
    '/api/auth/reset-password',
    expect.objectContaining({
      body: JSON.stringify({
        email: 'reset@example.org',
        code: 'example-code',
        password: 'new secure test phrase',
      }),
    }),
  )
  expect(fetch.mock.calls.filter(([url]) => url.endsWith('/csrf'))).toHaveLength(2)
})
