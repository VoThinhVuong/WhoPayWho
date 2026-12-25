import { afterEach, expect, it, vi } from 'vitest'
import { groupApi, observe } from './api'

afterEach(() => {
  vi.unstubAllGlobals()
})

it('refreshes watched data after a write and ignores the older request', async () => {
  let complete!: (value: number) => void
  const first = new Promise<number>((resolve) => {
    complete = resolve
  })
  const load = vi.fn().mockReturnValueOnce(first).mockResolvedValue(2)
  const receive = vi.fn()
  const fail = vi.fn()
  const stop = observe(load, receive, fail)
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ token: 'csrf' }))
    .mockResolvedValueOnce(Response.json({ id: 7, isAccountedFor: true }))
  vi.stubGlobal('fetch', fetch)
  try {
    await groupApi(3).account(7, true)
    complete(1)
    await first
    expect(fetch.mock.calls[0][0]).toBe('/api/auth/csrf')
    const [url, options] = fetch.mock.calls[1]
    expect(url).toBe('/groups/3/events/7/accounting')
    expect(options.headers.get('X-CSRF-TOKEN')).toBe('csrf')
    expect(options.method).toBe('PATCH')
    expect(receive.mock.calls).toEqual([[2]])
    expect(fail).not.toHaveBeenCalled()
  } finally {
    stop()
  }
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
