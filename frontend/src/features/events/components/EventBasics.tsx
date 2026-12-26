import { useTranslation } from 'react-i18next'
import { MoneyInput } from '@/shared/MoneyInput'
import type { EditorProps } from '../eventSchema'
import '../editorTranslations'
import '../editor.css'

export function EventBasics({ form, values, currency }: EditorProps) {
  const { t } = useTranslation('editor')
  return (
    <section className="event-card ev-basics">
      <fieldset className="ev-kind">
        <legend className="sr-only">{t('kind')}</legend>
        {[false, true].map((refund) => (
          <label key={String(refund)}>
            <input
              type="radio"
              name="kind"
              checked={values.refund === refund}
              onChange={() => {
                if (refund && values.split === 'Itemized') form.setValue('split', 'Equal')
                form.setValue('refund', refund)
              }}
            />
            {t(refund ? 'refund' : 'cost')}
          </label>
        ))}
      </fieldset>
      <label>
        {t('title')}
        <input autoComplete="off" {...form.register('title')} required />
      </label>
      <label>
        {t('total')} · {currency}
        <MoneyInput
          currency={currency}
          value={values.total}
          required
          onChange={(value) => form.setValue('total', value)}
        />
      </label>
      <label>
        {t('date')}
        <input type="date" {...form.register('date')} required max="9999-12-31" />
      </label>
    </section>
  )
}
