import { useTranslation } from 'react-i18next'
import type { EditorProps } from '../eventSchema'
import { SplitMethodPicker } from './SplitMethodPicker'
import { ParticipantPicker } from './ParticipantPicker'
import { ItemizedEditor } from './ItemizedEditor'
import { CoverageEditor } from './CoverageEditor'
import './split.css'

export { splitName } from './splitTranslations'

export function SplitEditor(props: EditorProps) {
  const { t } = useTranslation('split')
  const members = props.members.map((member) =>
    member.id === props.me ? { ...member, name: t('you') } : member,
  )
  const fields = { ...props, members }
  return (
    <section className="ev-split">
      <SplitMethodPicker {...fields} />
      {props.values.split === 'Itemized' && <ItemizedEditor {...fields} />}
      <ParticipantPicker {...fields} />
      {!!props.values.selected.length && <CoverageEditor {...fields} />}
    </section>
  )
}
