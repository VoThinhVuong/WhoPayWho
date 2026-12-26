import { afterEach, expect, it, vi } from 'vitest'
import { pauseServerWrites, resumeServerWrites, sessionEvents } from '@/shared/api'
import { beginGoogle, post, signOut } from './authApi'

afterEach(() => {
  resumeServerWrites()
  vi.unstubAllGlobals()
})

it.each([
  ['login', () => post('login', { username: 'test_user', password: 'example password' })],
  ['Google redirect', () => beginGoogle(false, '/account')],
])('stops %s if the connection was reverified while waiting for CSRF', async (_, operation) => {
  const fetch = vi.fn(async () => {
    pauseServerWrites()
    resumeServerWrites()
    return Response.json({ token: 'csrf' })
  })
  vi.stubGlobal('fetch', fetch)

  await expect(operation()).rejects.toMatchObject({ uncertain: false })
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('reports an uncertain sign-out response without retrying the write', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ token: 'csrf' }))
    .mockRejectedValueOnce(new TypeError('connection lost'))
  vi.stubGlobal('fetch', fetch)
  const failed = vi.fn()
  sessionEvents.addEventListener('network-failed', failed, { once: true })

  await expect(signOut()).rejects.toMatchObject({ uncertain: true })
  expect(failed).toHaveBeenCalledOnce()
  expect(fetch).toHaveBeenNthCalledWith(
    2,
    '/api/auth/logout',
    expect.objectContaining({ method: 'POST', cache: 'no-store' }),
  )
  expect(fetch).toHaveBeenCalledTimes(2)
})
