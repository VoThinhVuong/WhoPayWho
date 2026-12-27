import { afterEach, expect, it, vi } from 'vitest'
import { render, renderHook, waitFor } from '@testing-library/react'
import { QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { call } from './api'
import { setSession, evictGroup, queryClient, useLatestSettlement, useSettlement } from './queries'
import { Money } from './ui'

afterEach(() => {
  queryClient.clear()
  vi.unstubAllGlobals()
})
it('evicts private queries on account changes and expired writes', async () => {
  const key = ['groups', '1', '2', 'events']
  setSession({ id: '1', kind: 'Guest', name: 'An' })
  queryClient.setQueryData(key, ['private'])
  queryClient.setQueryData(['groups', '1', '3', 'detail'], {})
  evictGroup('3')
  expect(queryClient.getQueryData(key)).toEqual(['private'])
  expect(queryClient.getQueryData(['groups', '1', '3', 'detail'])).toBeUndefined()
  setSession({ id: '2', kind: 'Registered', name: 'An' })
  expect(queryClient.getQueryData(key)).toBeUndefined()
  queryClient.setQueryData(['groups', '2', 'dashboard'], {})
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ token: 'csrf' }))
      .mockResolvedValueOnce(new Response(null, { status: 401 })),
  )
  await expect(call('/groups', 'POST', { name: 'New' })).rejects.toMatchObject({ status: 401 })
  expect(queryClient.getQueryData(['session'])).toBeNull()
  expect(queryClient.getQueriesData({ queryKey: ['groups'] })).toHaveLength(0)
})
it('preserves monetary precision independent of language', () => {
  const ui = render(<Money amount={1500000} currency="VND" />)
  expect(ui.container).toHaveTextContent('1.500.000 ₫')
  ui.rerender(<Money amount="1500" currency="USD" />)
  expect(ui.container).toHaveTextContent('$1,500.00')
})

function privateQueries({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}

it('aborts a superseded preview and keys results by account, group and mode', async () => {
  setSession({ id: '1', kind: 'Guest', name: 'An' })
  let directSignal: AbortSignal | undefined
  vi.stubGlobal('fetch', (path: string, options: RequestInit) => {
    if (path === '/groups/2/settlements?mode=Direct') {
      directSignal = options.signal ?? undefined
      return new Promise<never>((_, reject) => {
        directSignal?.addEventListener('abort', () => reject(directSignal?.reason), { once: true })
      })
    }
    expect(path).toBe('/groups/2/settlements?mode=Simplified')
    return Promise.resolve(Response.json({ mode: 'Simplified' }))
  })
  const { result, rerender } = renderHook(
    ({ mode }: { mode: 'Direct' | 'Simplified' }) => useSettlement('2', mode),
    { wrapper: privateQueries, initialProps: { mode: 'Direct' } },
  )
  await waitFor(() => expect(directSignal?.aborted).toBe(false))
  rerender({ mode: 'Simplified' })
  await waitFor(() => expect(result.current.data?.mode).toBe('Simplified'))
  expect(directSignal?.aborted).toBe(true)
  expect(
    queryClient.getQueryData(['groups', '1', '2', 'settlements', 'preview', 'Simplified']),
  ).toEqual({
    mode: 'Simplified',
  })
  expect(
    queryClient.getQueryData(['groups', '1', '2', 'settlements', 'preview', 'Direct']),
  ).toBeUndefined()
})

it('normalizes a missing saved settlement and preserves latest read failures', async () => {
  setSession({ id: '1', kind: 'Guest', name: 'An' })
  vi.stubGlobal('fetch', (path: string, options: RequestInit) => {
    expect(options.signal).toBeInstanceOf(AbortSignal)
    return Promise.resolve(
      path === '/groups/2/settlements/latest'
        ? new Response(null, { status: 204 })
        : new Response(null, { status: 503 }),
    )
  })
  const { result, rerender } = renderHook(({ id }) => useLatestSettlement(id), {
    wrapper: privateQueries,
    initialProps: { id: '2' },
  })
  await waitFor(() => expect(result.current.data).toBeNull())
  rerender({ id: '3' })
  await waitFor(() => expect(result.current.error).toMatchObject({ status: 503 }))
  expect(result.current.data).toBeUndefined()
})
