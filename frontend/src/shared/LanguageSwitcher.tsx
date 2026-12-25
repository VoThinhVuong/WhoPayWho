import { Languages } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import i18n from './i18n'

export default function LanguageSwitcher() {
  const { t } = useTranslation('common', { i18n })
  return (
    <label className="inline-flex min-h-11 items-center gap-2 font-semibold">
      <Languages size={19} aria-hidden="true" />
      <select
        className="min-h-11 rounded-xl border-2 px-2"
        aria-label={t('language')}
        value={i18n.language}
        onChange={(event) => void i18n.changeLanguage(event.currentTarget.value)}
      >
        <option lang="en" value="en">
          English
        </option>
        <option lang="vi" value="vi">
          Tiếng Việt
        </option>
      </select>
    </label>
  )
}
