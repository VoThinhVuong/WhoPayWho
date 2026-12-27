import { afterEach, expect, it, vi } from 'vitest'
import { groupApi, isUncertainWrite } from './api'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('sends a fresh CSRF token with accounting writes', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ token: 'csrf' }))
    .mockResolvedValueOnce(Response.json({ id: '7', isAccountedFor: true }))
  vi.stubGlobal('fetch', fetch)

  await groupApi(3).account(7, true)

  expect(fetch.mock.calls[0][0]).toBe('/api/auth/csrf')
  const [url, options] = fetch.mock.calls[1]
  expect(url).toBe('/groups/3/events/7/accounting')
  expect(options.headers.get('X-CSRF-TOKEN')).toBe('csrf')
  expect(options.method).toBe('PATCH')
})

it('exposes stale-preview conflicts and handles missing latest snapshots', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(Response.json({ token: 'csrf' }))
      .mockResolvedValueOnce(Response.json({ detail: 'Refresh preview' }, { status: 409 })),
  )
  const api = groupApi(1)
  expect(await api.latest()).toBeUndefined()
  await expect(api.finalise({ mode: 'Direct', previewVersion: 'old' })).rejects.toMatchObject({
    status: 409,
    message: 'Refresh preview',
  })
})

it('reports a lost write response as uncertain and does not repeat the write', async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ token: 'csrf' }))
    .mockRejectedValueOnce(new TypeError('Connection lost'))
  vi.stubGlobal('fetch', fetch)
  const error = await groupApi(3)
    .remove('7')
    .catch((reason) => reason)
  expect(isUncertainWrite(error)).toBe(true)
  expect(fetch.mock.calls.map(([path]) => path)).toEqual(['/api/auth/csrf', '/groups/3/events/7'])
})
