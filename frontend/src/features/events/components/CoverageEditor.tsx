import { useTranslation } from 'react-i18next'
import type { EditorProps } from '../eventSchema'

export function CoverageEditor({ values, members, form }: EditorProps) {
  const { t } = useTranslation('split')
  const { coverage, selected } = values
  const covering = new Set(selected.map((id) => coverage[id]))
  return (
    <details>
      <summary>{t('advanced')}</summary>
      <h3>{t('coverage')}</h3>
      <p>{t('coverageHelp')}</p>
      {members
        .filter((m) => selected.includes(m.id))
        .map(({ id, name }) => (
          <label key={id} className="ev-coverage">
            {name}
            <select
              aria-label={name}
              value={coverage[id] || ''}
              disabled={covering.has(id)}
              onChange={(e) =>
                form.setValue('coverage', { ...coverage, [id]: String(e.target.value) })
              }
            >
              <option value="">{t('own')}</option>
              {members
                .filter((m) => m.id !== id && !coverage[m.id])
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {t('covered', { name: m.name })}
                  </option>
                ))}
            </select>
          </label>
        ))}
    </details>
  )
}
