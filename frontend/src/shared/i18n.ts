import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { en as enGroups, vi as viGroups } from './groupsTranslations'
import { en, vi } from './accountTranslations'
import { en as enSettings, vi as viSettings } from './settingsTranslations'
import { enPwa, viPwa } from '@/app/pwa/pwaTranslations'
import { ApiError, isUncertainWrite, NetworkError } from './api'

const preference = 'whopaywho.language'
export function preferredLanguage() {
  try {
    return localStorage.getItem(preference) === 'vi' ? 'vi' : 'en'
  } catch {
    return 'en'
  }
}

export const resources = {
  en: { ...en, groups: enGroups, settings: enSettings, pwa: enPwa },
  vi: { ...vi, groups: viGroups, settings: viSettings, pwa: viPwa },
}

const initial = preferredLanguage()
i18n.on('languageChanged', (language) => {
  document.documentElement.lang = language
  try {
    localStorage.setItem(preference, language)
  } catch {
    // Storage is optional, so a blocked write only affects the next visit.
  }
})
void i18n.use(initReactI18next).init({
  resources,
  lng: initial,
  fallbackLng: 'en',
  supportedLngs: ['en', 'vi'],
  defaultNS: 'common',
  interpolation: { escapeValue: false },
})

export default i18n

// Only show messages keyed by a known code, never raw server or network text.
export function errorMessage(error: unknown): string {
  if (
    (error instanceof NetworkError || (error instanceof ApiError && error.write)) &&
    isUncertainWrite(error)
  )
    return i18n.t('errors.uncertain', { ns: 'common' })
  const { code, status } = (error ?? {}) as { code?: string; status?: number }
  if (code && Object.hasOwn(en.common.errors, code))
    return i18n.t('errors.' + code, { ns: 'common' })
  const fallback =
    status === 401
      ? 'signed_out'
      : status === 403
        ? 'forbidden'
        : status === 404
          ? 'gone'
          : status === 409
            ? 'conflict'
            : status === 429
              ? 'rate'
              : error instanceof TypeError || error instanceof NetworkError
                ? 'network'
                : 'unknown'
  return i18n.t('errors.' + fallback, { ns: 'common' })
}
