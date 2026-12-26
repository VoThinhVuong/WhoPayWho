import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import LanguageSwitcher from '@/shared/LanguageSwitcher'
import { useRetryPrivateRead } from '@/shared/connection'
import { useLatestSettlement } from '@/shared/queries'
import { Button, PageHeader, Skeleton } from '@/shared/ui'
import { EventDetailContent } from '../events/components/EventDetailContent'
import '../settlements/settlementTranslations'
import { EventCalculation } from './EventCalculation'
import { isRouteId, savedBreakdownPath, savedExplanation, snapshotReplaced } from './model'

export default function SavedEventDetailPage() {
  const { groupId = '', memberId = '', eventId = '' } = useParams()
  const { state } = useLocation()
  const navigate = useNavigate()
  const { t, i18n } = useTranslation('eventBreakdown')
  const retryRead = useRetryPrivateRead()
  const valid = isRouteId(groupId) && isRouteId(memberId) && isRouteId(eventId)
  const latest = useLatestSettlement(groupId, valid)
  const overview = state?.evidenceOrigin ?? savedBreakdownPath(groupId, memberId)
  const snapshot = latest.data

  if (!valid) return <p role="alert">{t('missingEvent')}</p>
  if (latest.error)
    return (
      <>
        <p role="alert">{t('settlements:latestError')}</p>
        <Link className="gp-btn gp-secondary" to={overview}>
          {t('shell:back')}
        </Link>
        <Button variant="ghost" onClick={() => retryRead(latest.refetch)}>
          {t('shell:retry')}
        </Button>
      </>
    )
  if (snapshot === undefined || (latest.isFetching && !latest.isFetchedAfterMount))
    return <Skeleton />

  const replaced = snapshot != null && snapshotReplaced(snapshot, state?.snapshot)
  const saved = snapshot && !replaced ? savedExplanation(snapshot, memberId) : undefined
  const event = saved?.events.get(eventId)
  const line = saved?.lines.get(eventId)
  if (snapshot == null || replaced || !saved || !event || !line) {
    const message =
      snapshot == null
        ? 'settlements:emptyLatest'
        : replaced
          ? 'replaced'
          : !saved
            ? 'absent'
            : 'missingEvent'
    return (
      <>
        <p role="alert">{t(message)}</p>
        <Link className="gp-btn gp-secondary" to={overview} replace>
          {t(replaced ? 'openLatest' : 'shell:back')}
        </Link>
      </>
    )
  }

  const members = snapshot.explanations.map(({ member }) => ({
    id: Number(member.id),
    name: member.name,
  }))
  const rows = snapshot.explanations.flatMap(({ member }) => {
    const row = savedExplanation(snapshot, member.id)?.lines.get(eventId)
    return row ? [{ ...row, memberId: member.id }] : []
  })
  const { currency, mode } = snapshot.preview
  const date = new Intl.DateTimeFormat(i18n.language === 'vi' ? 'vi-VN' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(snapshot.settledAt))
  return (
    <div className="event-page">
      <PageHeader
        title={event.title}
        back={overview}
        onBack={state?.fromOverview === true && state.snapshot ? () => navigate(-1) : undefined}
      >
        <LanguageSwitcher />
      </PageHeader>
      <EventDetailContent
        event={event}
        rows={rows}
        members={members}
        currency={currency}
        status={
          <>
            {t('settlements:latest')} ·{' '}
            <time dateTime={snapshot.settledAt}>{t('settlements:savedAt', { date })}</time> ·{' '}
            {t('settlements:' + mode)}
          </>
        }
        calculation={
          <EventCalculation
            member={saved.explanation.member.name}
            line={line}
            currency={currency}
            refund={Number(event.total) < 0}
          />
        }
      />
    </div>
  )
}
