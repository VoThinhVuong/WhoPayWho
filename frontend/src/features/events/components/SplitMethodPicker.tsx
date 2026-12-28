import { useTranslation } from 'react-i18next'
import type { EditorProps, EventForm } from '../eventSchema'
import { splitName } from './splitTranslations'

const methods: EventForm['split'][] = ['Equal', 'Exact', 'Percentage', 'Proportional', 'Itemized']

export function SplitMethodPicker({ form, values }: EditorProps) {
  const { t } = useTranslation('split')
  return (
    <>
      <label>
        {t('method')}
        <select
          value={values.split}
          onChange={(event) => {
            form.setValue('amounts', {})
            form.setValue('split', event.target.value as EventForm['split'])
          }}
        >
          {methods.map((method) => (
            <option key={method} value={method} disabled={values.refund && method === 'Itemized'}>
              {splitName(method)}
            </option>
          ))}
        </select>
      </label>
      {values.adjusted && !values.refund && values.split === 'Exact' && (
        <button
          type="button"
          className="gp-btn gp-secondary"
          onClick={() => form.setValue('split', 'Proportional')}
        >
          {t('switchSplit')}
        </button>
      )}
      {values.refund && <p>{t('refund')}</p>}
      {values.split === 'Proportional' && <p>{t('weightsHelp')}</p>}
    </>
  )
}
