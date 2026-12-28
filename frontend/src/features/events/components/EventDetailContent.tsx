import { rateLabel } from '@/shared/currency'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { AmountCard, Avatar, Money } from '@/shared/ui'
import { Adjustment } from './Adjustment'
import { EventPreview } from './EventPreview'
import { splitName } from './SplitEditor'
import type { Member, Schema } from '../eventSchema'
import '../editorTranslations'
import '../events.css'
import '../editor.css'

type Props = {
  event: Schema['Event']
  rows: Schema['EventPreviewMember'][]
  members: Member[]
  currency: string
  groupName?: string
  status: ReactNode
  controls?: ReactNode
  calculation?: ReactNode
}

export function EventDetailContent({
  event,
  rows,
  members,
  currency,
  groupName,
  status,
  controls,
  calculation,
}: Props) {
  const { t, i18n } = useTranslation('editor')
  const names = new Map(members.map((member) => [member.id, member.name]))
  const name = (id: string | number) => names.get(String(id)) ?? t('shell:unknown', { id })
  const refund = Number(event.total) < 0
  const bill = event.itemization
  const original = event.originalTotal ?? bill?.subtotal
  const date = new Intl.DateTimeFormat(i18n.language === 'vi' ? 'vi-VN' : 'en-US', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(event.date))
  const coverage = event.participants.filter((participant) => participant.coveredBy != null)

  return (
    <div className="ev-detail">
      <div className="ev-summary">
        <AmountCard label={t(refund ? 'refund' : 'cost') + ' · ' + currency}>
          <Money amount={event.total} currency={currency} />
          <p>
            {groupName && groupName + ' · '}
            <time dateTime={event.date}>{date}</time>
          </p>
          <strong>{status}</strong>
        </AmountCard>
        {event.conversion && (
          <section className="event-card">
            <h2>
              <Money amount={event.conversion.total} currency={event.conversion.rate} />
            </h2>
            <p>{rateLabel(event.conversion.rate)}</p>
            {event.conversion.originalTotal != null && (
              <>
                <div className="ev-line">
                  {t('subtotal')}
                  <Money amount={event.conversion.originalTotal} currency={event.conversion.rate} />
                </div>
                <Adjustment
                  total={String(event.conversion.total)}
                  original={String(event.conversion.originalTotal)}
                  currency={event.conversion.rate}
                />
              </>
            )}
          </section>
        )}
        {controls}
        {calculation}
        <section className="event-card">
          <h2>{t(refund ? 'received' : 'paid')}</h2>
          {event.payments.map((p) => (
            <div className="ev-line" key={p.memberId}>
              <Avatar name={name(p.memberId)} />
              <span>{name(p.memberId)}</span>
              <Money currency={currency} amount={p.amount} />
            </div>
          ))}
        </section>
        <section className="event-card">
          <h2>{splitName(event.split)}</h2>
          {original != null && (
            <>
              <div className="ev-line">
                {t('subtotal')}
                <Money currency={currency} amount={original} />
              </div>
              <Adjustment
                original={String(original)}
                total={String(event.total)}
                currency={currency}
              />
            </>
          )}
          {bill && (
            <>
              {!!bill.items.length && <h3>{t('items')}</h3>}
              {bill.items.map((item, i) => (
                <div className="ev-line" key={i}>
                  <span>
                    {name(item.memberId)}
                    {item.label && ' · ' + item.label}
                  </span>
                  <Money currency={currency} amount={item.amount} />
                </div>
              ))}
            </>
          )}
          {(bill || !!event.participants.length) && (
            <h3>{t(bill ? 'remainder' : 'participants')}</h3>
          )}
          {event.participants.map((p) => (
            <div className="ev-line" key={p.memberId}>
              <span>{name(p.memberId)}</span>
              {event.split === 'Percentage' && <span>{p.value ?? 0}%</span>}
              {(event.split === 'Exact' || event.split === 'Proportional') && (
                <Money currency={currency} amount={p.value ?? 0} />
              )}
            </div>
          ))}
          {bill && !event.participants.length && <p>{t('noRemainder')}</p>}
        </section>
        {!!coverage.length && (
          <section className="event-card">
            <h2>{t('coverage')}</h2>
            <ul>
              {coverage.map((participant) => (
                <li key={participant.memberId}>
                  {t('covers', {
                    member: name(participant.memberId),
                    covering: name(participant.coveredBy ?? ''),
                  })}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <EventPreview rows={rows} event={event} members={members} currency={currency} />
    </div>
  )
}
