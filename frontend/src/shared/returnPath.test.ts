import { describe, expect, it } from 'vitest'
import { returnPath, shellNavigations } from './returnPath'

const servesShell = (url: string) => shellNavigations.some((route) => route.test(url))

describe('public shell navigation', () => {
  it.each([
    '/',
    '/?googleError=cancelled',
    '/account',
    '/claim?token=example',
    '/my-groups',
    '/invites/00000000-0000-4000-8000-000000000042',
    '/g/00000000-0000-4000-8000-000000000042/events/new',
    '/g/00000000-0000-4000-8000-000000000042/events/00000000-0000-4000-8000-000000000007/edit',
    '/g/00000000-0000-4000-8000-000000000042/settle/current/Direct',
    '/g/00000000-0000-4000-8000-000000000042/breakdown/latest/00000000-0000-4000-8000-000000000007/events/00000000-0000-4000-8000-000000000003',
  ])('serves the shell at %s', (url) => {
    expect(servesShell(url)).toBe(true)
  })

  it.each([
    '/api',
    '/api/auth/google/callback?code=example',
    '/groups',
    '/groups/00000000-0000-4000-8000-000000000042',
    '/health',
    '/g/',
    '/g/00000000-0000-4000-8000-000000000042/fake',
    '/g/00000000-0000-4000-8000-000000000042/settle/current/direct',
    '/assets/missing.js',
    '/manifest.webmanifest',
    '/review.html',
    '//othersite.invalid/g/00000000-0000-4000-8000-000000000042',
  ])('leaves %s to the network', (url) => {
    expect(servesShell(url)).toBe(false)
  })

  it('keeps the sign-in redirect validation independent of document navigation', () => {
    expect(returnPath('/g/00000000-0000-4000-8000-000000000042/events/00000000-0000-4000-8000-000000000007/edit')).toBe('/g/00000000-0000-4000-8000-000000000042/events/00000000-0000-4000-8000-000000000007/edit')
    expect(returnPath('/claim?token=example')).toBe('/')
    expect(returnPath('/g/2147483648')).toBe('/')
    expect(returnPath('//othersite.invalid/account')).toBe('/')
  })
})
