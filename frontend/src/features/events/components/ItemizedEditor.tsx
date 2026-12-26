import { useTranslation } from 'react-i18next'
import { useFieldArray } from 'react-hook-form'
import { Plus, Trash2 } from 'lucide-react'
import { MoneyInput, parseMinor, minorText } from '@/shared/MoneyInput'
import { Button, Money } from '@/shared/ui'
import type { EditorProps } from '../eventSchema'

export function ItemizedEditor({ values, members, form, currency, me }: EditorProps) {
  const { t } = useTranslation('split')
  const { fields, append, remove } = useFieldArray({ name: 'items', control: form.control })
  return (
    <>
      <label>
        {t('subtotal')}
        <MoneyInput
          value={values.subtotal}
          onChange={(v) => form.setValue('subtotal', v)}
          currency={currency}
        />
      </label>
      <p>{t('itemHelp')}</p>
      <h3>{t('items')}</h3>
      {fields.map((field, index) => {
        const { memberIds, amount } = values.items[index] ?? field
        const all = members.map((m) => m.id)
        const selected = new Set(memberIds)
        const choose = (ids: number[]) => form.setValue(`items.${index}.memberIds`, ids)
        const price = parseMinor(amount, currency)
        const total = (price ?? 0) * memberIds.length
        return (
          <fieldset className="ev-item" key={field.id}>
            <legend>{t('item', { index: index + 1 })}</legend>
            <label>
              {t('label')}
              <input {...form.register(`items.${index}.label`)} />
            </label>
            <label>
              {t('price')}
              <MoneyInput
                value={amount}
                onChange={(v) => form.setValue(`items.${index}.amount`, v)}
                currency={currency}
              />
            </label>
            <Button
              variant="ghost"
              aria-label={t('remove', { index: index + 1 })}
              onClick={() => remove(index)}
            >
              <Trash2 aria-hidden size={18} />
            </Button>
            <fieldset className="ev-item-people">
              <legend>{t('owner')}</legend>
              <div>
                <Button variant="ghost" onClick={() => choose(all)}>
                  {t('select')}
                </Button>
                <Button variant="ghost" onClick={() => choose([])}>
                  {t('clear')}
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => choose(all.filter((id) => !selected.has(id)))}
                >
                  {t('invert')}
                </Button>
              </div>
              <div>
                {members.map(({ id, name }) => (
                  <label key={id}>
                    <input
                      type="checkbox"
                      checked={selected.has(id)}
                      onChange={() =>
                        choose(
                          selected.has(id)
                            ? memberIds.filter((other) => other !== id)
                            : [...memberIds, id],
                        )
                      }
                    />
                    {name}
                  </label>
                ))}
              </div>
            </fieldset>
            {price !== null && Number.isSafeInteger(total) && (
              <strong aria-live="polite">
                {memberIds.length} ×{' '}
                <Money currency={currency} amount={minorText(price, currency)} /> ={' '}
                <Money currency={currency} amount={minorText(total, currency)} />
              </strong>
            )}
          </fieldset>
        )
      })}
      <Button
        variant="secondary"
        onClick={() => append({ memberIds: [me], amount: '', label: '' })}
      >
        <Plus aria-hidden size={18} />
        {t('add')}
      </Button>
    </>
  )
}
