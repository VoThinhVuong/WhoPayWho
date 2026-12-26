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
    '/invites/42',
    '/g/42/events/new',
    '/g/42/events/7/edit',
    '/g/42/settle/current/Direct',
    '/g/42/breakdown/latest/7/events/3',
  ])('serves the shell at %s', (url) => {
    expect(servesShell(url)).toBe(true)
  })

  it.each([
    '/api',
    '/api/auth/google/callback?code=example',
    '/groups',
    '/groups/42',
    '/health',
    '/g/',
    '/g/42/fake',
    '/g/42/settle/current/direct',
    '/assets/missing.js',
    '/manifest.webmanifest',
    '/review.html',
    '//othersite.invalid/g/42',
  ])('leaves %s to the network', (url) => {
    expect(servesShell(url)).toBe(false)
  })

  it('keeps the sign-in redirect validation independent of document navigation', () => {
    expect(returnPath('/g/42/events/7/edit')).toBe('/g/42/events/7/edit')
    expect(returnPath('/claim?token=example')).toBe('/')
    expect(returnPath('/g/2147483648')).toBe('/')
    expect(returnPath('//othersite.invalid/account')).toBe('/')
  })
})
