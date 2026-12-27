import { useTranslation } from 'react-i18next'
import { Avatar, Button } from '@/shared/ui'
import type { EditorProps } from '../eventSchema'
import { SplitValue, SplitSummary } from './SplitValues'

export function ParticipantPicker(props: EditorProps) {
  const { form, values, members } = props
  const { t } = useTranslation('split')
  const { selected, split } = values
  function choose(ids: string[]) {
    // Dropping a participant also releases their cover, so they may cover another member.
    const coverage = Object.fromEntries(ids.map((id) => [id, values.coverage[id] || '']))
    form.setValue('coverage', coverage)
    form.setValue('selected', ids)
  }
  return (
    <fieldset className="ev-participants">
      <legend>
        {t(split === 'Itemized' ? 'shared' : 'participants')}{' '}
        <span>{t('countLabel', { selected: selected.length, total: members.length })}</span>
      </legend>
      <div>
        <Button variant="ghost" onClick={() => choose(members.map((m) => m.id))}>
          {t('select')}
        </Button>
        <Button variant="ghost" onClick={() => choose([])}>
          {t('clear')}
        </Button>
      </div>
      {members.map(({ id, name }) => {
        const included = selected.includes(id)
        return (
          <div className="ev-participant" key={id}>
            <label>
              <input
                type="checkbox"
                checked={included}
                onChange={() =>
                  choose(included ? selected.filter((other) => other !== id) : [...selected, id])
                }
              />
              <Avatar name={name} />
              {name}
            </label>
            {included && <SplitValue {...props} id={id} name={name} />}
          </div>
        )
      })}
      <SplitSummary {...props} />
    </fieldset>
  )
}
