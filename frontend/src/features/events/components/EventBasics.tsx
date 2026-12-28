import { useTranslation } from 'react-i18next'
import { Adjustment } from './Adjustment'
import { MoneyInput } from '@/shared/MoneyInput'
import type { EditorProps } from '../eventSchema'
import '../editorTranslations'
import '../editor.css'

export function EventBasics({ form, values, currency }: EditorProps) {
  const { t } = useTranslation('editor')
  const adjusted = !values.refund && (values.adjusted || values.split === 'Itemized')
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
      <div className="ev-money">
        <label htmlFor="event-total">
          {t(adjusted ? 'final' : 'total')} ·{' '}
          {typeof currency === 'string' ? currency : currency.code}
        </label>
        <MoneyInput
          id="event-total"
          currency={currency}
          value={values.total}
          required
          onChange={(value) => form.setValue('total', value)}
        />
      </div>
      {!values.refund && values.split !== 'Itemized' && (
        <label className="ev-adjust">
          <input type="checkbox" {...form.register('adjusted')} />
          {t('adjusted')}
        </label>
      )}
      {adjusted && (
        <div className="ev-money">
          <label htmlFor="event-original">{t('subtotal')}</label>
          <MoneyInput
            id="event-original"
            currency={currency}
            required
            value={values.subtotal}
            onChange={(value) => form.setValue('subtotal', value)}
          />
          <Adjustment original={values.subtotal} total={values.total} currency={currency} />
        </div>
      )}
      <label>
        {t('date')}
        <input type="date" {...form.register('date')} required max="9999-12-31" />
      </label>
    </section>
  )
}
