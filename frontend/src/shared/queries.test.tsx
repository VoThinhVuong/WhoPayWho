import { afterEach, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { call } from './api'
import { setSession, evictGroup, queryClient } from './queries'
import { Money } from './ui'

afterEach(() => {
  queryClient.clear()
  vi.unstubAllGlobals()
})
it('evicts private queries on account changes and expired writes', async () => {
  const key = ['groups', 1, '2', 'events']
  setSession({ id: 1, kind: 'Guest', name: 'An' })
  queryClient.setQueryData(key, ['private'])
  queryClient.setQueryData(['groups', 1, '3', 'detail'], {})
  evictGroup('3')
  expect(queryClient.getQueryData(key)).toEqual(['private'])
  expect(queryClient.getQueryData(['groups', 1, '3', 'detail'])).toBeUndefined()
  setSession({ id: 2, kind: 'Registered', name: 'An' })
  expect(queryClient.getQueryData(key)).toBeUndefined()
  queryClient.setQueryData(['groups', 2, 'dashboard'], {})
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
