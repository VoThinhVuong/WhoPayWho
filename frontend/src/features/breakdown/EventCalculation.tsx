import { useTranslation } from 'react-i18next'
import { Money } from '@/shared/ui'
import type { Schema } from '../events/eventSchema'
import './eventBreakdownTranslations'

export function EventCalculation({
  member,
  line,
  currency,
  refund,
}: {
  member: string
  line: Schema['ExplanationLine']
  currency: string
  refund: boolean
}) {
  const { t } = useTranslation('eventBreakdown')
  return (
    <section className="event-card event-preview">
      <h2>{t('calculation', { member })}</h2>
      <p>{t(refund ? 'refundMath' : 'costMath')}</p>
      <dl>
        <div>
          <dt>{t(refund ? 'received' : 'paid')}</dt>
          <dd>
            <Money currency={currency} amount={line.paid} />
          </dd>
        </div>
        <div>
          <dt>{t('share')}</dt>
          <dd>
            <Money currency={currency} amount={line.share} />
          </dd>
        </div>
        <div>
          <dt>{t('change')}</dt>
          <dd>
            {Number(line.net) > 0 && '+'}
            <Money currency={currency} amount={line.net} />
          </dd>
        </div>
        <div>
          <dt>{t('balance')}</dt>
          <dd>
            {Number(line.runningBalance) > 0 && '+'}
            <Money currency={currency} amount={line.runningBalance} />
          </dd>
        </div>
      </dl>
    </section>
  )
}
