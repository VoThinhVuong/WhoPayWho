import { expect, it } from 'vitest'
import '../app/resources'
import i18n, { errorMessage, preferredLanguage } from './i18n'

function shape(value: unknown): unknown {
  if (typeof value === 'string') return value.match(/{{\w+}}/g)?.sort() ?? []
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, v]) => [key, shape(v)]),
  )
}

it('keeps translation keys and interpolation placeholders aligned across all namespaces', () => {
  expect(shape(i18n.getDataByLanguage('vi'))).toEqual(shape(i18n.getDataByLanguage('en')))
})

it('defaults to English and never echoes arbitrary server messages', () => {
  localStorage.clear()
  expect(preferredLanguage()).toBe('en')
  expect(errorMessage(new Error('Sensitive information'))).toBe(
    'Something went wrong. Please try again.',
  )
  expect(errorMessage({ status: 409, code: 'duplicate_member' })).toMatch(/name is already/)
})
