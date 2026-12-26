import { useTranslation } from 'react-i18next'
import { Money } from '@/shared/ui'
import type { Member, Schema } from '../eventSchema'
import '../eventTranslations'
import '../events.css'

type Props = {
  event: Schema['CreateEventRequest']
  rows: Schema['EventPreviewMember'][]
  members: Member[]
  currency: string
}
export function EventPreview({ event, rows, members, currency }: Props) {
  const { t } = useTranslation('events')
  const names = new Map(members.map((m) => [m.id, m.name]))
  const relevant = new Set(
    [...event.payments, ...event.participants, ...(event.itemization?.items ?? [])].map((p) =>
      Number(p.memberId),
    ),
  )
  for (const p of event.participants) if (p.coveredBy) relevant.add(Number(p.coveredBy))
  return (
    <section className="event-card event-preview">
      <h2>{t('shares')}</h2>
      {rows
        .filter((r) => relevant.has(Number(r.memberId)))
        .map((row) => {
          const id = Number(row.memberId)
          const by = event.participants.find((p) => Number(p.memberId) === id)?.coveredBy
          const name = names.get(id)
          return (
            <article key={id}>
              <strong>{by ? t('cover', { name, by: names.get(Number(by)) }) : name}</strong>
              <dl>
                {(['paid', 'share', 'net'] as const).map((key) => (
                  <div key={key}>
                    <dt>{t(key === 'paid' && Number(event.total) < 0 ? 'received' : key)}</dt>
                    <dd>
                      {key === 'net' && Number(row.net) > 0 ? '+' : ''}
                      <Money currency={currency} amount={row[key]} />
                    </dd>
                  </div>
                ))}
              </dl>
            </article>
          )
        })}
    </section>
  )
}
