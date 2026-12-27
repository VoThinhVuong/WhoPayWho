import { useEffect, useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import {
  Link,
  Navigate,
  NavLink,
  useLocation,
  useMatch,
  useNavigate,
  useParams,
} from 'react-router'
import { Trans, useTranslation } from 'react-i18next'
import { ApiError, groupApi, isUncertainWrite } from '@/shared/api'
import { useConnection, useRetryPrivateRead, useServerActionsAllowed } from '@/shared/connection'
import { useUpdateBlocker } from '@/app/pwa/updateBlockers'
import type { components } from '@/shared/contracts'
import { Dialog } from '@/shared/dialog'
import LanguageSwitcher from '@/shared/LanguageSwitcher'
import {
  refreshGroups,
  setLatestSettlement,
  useAccount,
  useGroup,
  useLatestSettlement,
  useSettlement,
} from '@/shared/queries'
import { Button, EmptyState, Money, PageHeader, Skeleton } from '@/shared/ui'
import { currentBreakdownPath, savedBreakdownPath, snapshotIdentity } from '../breakdown/model'
import { rememberBreakdownOrigin, useBreakdownScrollRestore } from '../breakdown/navigation'
import { PaymentEvidence, type PaymentEvidenceSource } from './PaymentEvidence'
import '../breakdown/breakdownTranslations'
import './settlementTranslations'
import './settlements.css'

type Schema = components['schemas']
type Mode = NonNullable<Schema['SettlementMode']>
type View = Schema['SettlementResponse']
type EventSummary = Pick<Schema['Event'], 'id' | 'date' | 'title' | 'total'>
type Group = Schema['GroupResponse']
type Review = {
  mode: Mode
  previewVersion: string
  eventCount: number
  transferCount: number
  revision?: number
}
type WriteNotice = 'changed' | 'forbidden' | 'reconciliation' | 'gone' | 'saveError' | 'uncertain'

const isMode = (mode: unknown): mode is Mode => mode === 'Simplified' || mode === 'Direct'

function Result({
  preview,
  members,
  events,
  viewer,
  breakdown,
  manage,
  includedEventsOpen,
  onIncludedEventsToggle,
  evidenceSource,
}: {
  preview: View
  members: Schema['Member'][]
  events: EventSummary[]
  viewer: Group['myMembershipId']
  breakdown: {
    groupId: string
    mode: Mode
    snapshot?: ReturnType<typeof snapshotIdentity>
    groupRevision?: string
  }
  manage?: { path: string; currentPath: string }
  includedEventsOpen?: boolean
  onIncludedEventsToggle?: (open: boolean) => void
  evidenceSource: PaymentEvidenceSource
}) {
  const { t, i18n } = useTranslation(['settlements', 'breakdown', 'paymentEvidence'])
  const { key, pathname } = useLocation()
  useBreakdownScrollRestore(true)
  const memberPath = (id: number | string) =>
    breakdown.snapshot
      ? savedBreakdownPath(breakdown.groupId, id)
      : currentBreakdownPath(breakdown.groupId, breakdown.mode, id)
  const memberState = {
    breakdownOrigin: pathname,
    mode: breakdown.mode,
    snapshot: breakdown.snapshot,
  }
  const memberLink = (id: number | string) => (
    <Link
      to={memberPath(id)}
      state={memberState}
      onClick={(event) => rememberBreakdownOrigin(event, key)}
    >
      {name(id)}
    </Link>
  )
  const names = new Map(members.map((member) => [String(member.id), member.name]))
  const name = (id: number | string) => {
    const label = names.get(String(id)) ?? t('unknown', { id })
    return String(id) === String(viewer) ? t('ownName', { name: label }) : label
  }
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeZone: 'UTC' })
  // A transfer leg closes the cycle in the reverse direction of the payment.
  const transferIds = new Map<string, string>()
  for (const cycle of evidenceSource.evidence ?? []) {
    for (const leg of cycle.legs) {
      if (leg.transferId) transferIds.set(`${leg.toId}:${leg.fromId}`, leg.transferId)
    }
  }
  const evidenceContext = {
    source: evidenceSource,
    currency: preview.currency,
    viewer,
    members,
    events,
    eventLink: (eventId: string, memberId: string) =>
      breakdown.snapshot
        ? {
            to: `${savedBreakdownPath(breakdown.groupId, memberId)}/events/${eventId}`,
            state: { snapshot: breakdown.snapshot, fromOverview: true, evidenceOrigin: pathname },
          }
        : {
            to: `/g/${breakdown.groupId}/events/${eventId}`,
            state: {
              eventBreakdown: {
                groupId: breakdown.groupId,
                eventId,
                groupRevision: breakdown.groupRevision,
                memberId,
                mode: breakdown.mode,
                evidenceOrigin: pathname,
              },
            },
          },
  }
  return (
    <>
      <div className="st-layout">
        <section className="st-card">
          <h2>{t('transfers')}</h2>
          {preview.transfers.length ? (
            <ol>
              {preview.transfers.map(({ fromId, toId, amount }) => (
                <li key={`${fromId}:${toId}`}>
                  <span>
                    <Trans
                      t={t}
                      i18nKey="directionLinks"
                      components={{ sender: memberLink(fromId), recipient: memberLink(toId) }}
                    />
                  </span>
                  <Money amount={amount} currency={preview.currency} />
                  {transferIds.has(`${fromId}:${toId}`) && (
                    <PaymentEvidence
                      key={key}
                      context={evidenceContext}
                      transferId={transferIds.get(`${fromId}:${toId}`)}
                    />
                  )}
                </li>
              ))}
            </ol>
          ) : (
            <EmptyState>{t(events.length ? 'emptyTransfers' : 'emptyCurrent')}</EmptyState>
          )}
          <PaymentEvidence key={key} context={evidenceContext} />
          {breakdown.snapshot && !evidenceSource.evidence && (
            <p>{t('paymentEvidence:unavailable')}</p>
          )}
          {preview.mode === 'Direct' && preview.note && <p>{t('directNote')}</p>}
          <Link
            to={memberPath(viewer)}
            state={memberState}
            onClick={(event) => rememberBreakdownOrigin(event, key)}
          >
            {t('breakdown:mine')}
          </Link>
        </section>
        <details
          className="st-card"
          open={includedEventsOpen}
          onToggle={(event) => onIncludedEventsToggle?.(event.currentTarget.open)}
        >
          <summary>{t('included', { count: events.length })}</summary>
          <ul>
            {events.map((event) => (
              <li key={event.id}>
                <div>
                  <strong>{event.title}</strong>
                  <time dateTime={event.date}>{date.format(new Date(event.date))}</time>
                </div>
                <Money amount={event.total} currency={preview.currency} />
              </li>
            ))}
          </ul>
          {manage && (
            <>
              <p>{t('manageHelp')}</p>
              <Link
                className="gp-btn gp-secondary"
                to={manage.path}
                state={{ settlementReturn: manage.currentPath }}
              >
                {t('manage')}
              </Link>
            </>
          )}
        </details>
      </div>
      <p className="st-suggestions">{t('suggestions')}</p>
    </>
  )
}

function ReadError({
  error,
  latest = false,
  retry,
}: {
  error: Error
  latest?: boolean
  retry: () => void
}) {
  const { t } = useTranslation(['settlements', 'shell'])
  const retryRead = useRetryPrivateRead()
  const status = error instanceof ApiError ? error.status : null
  const reconciliation = error instanceof ApiError && error.code === 'reconciliation_required'
  useEffect(() => {
    if (status === 404 || status === 403 || reconciliation) void refreshGroups()
  }, [status, reconciliation])
  const message =
    status === 404
      ? 'gone'
      : reconciliation
        ? 'reconciliation'
        : latest
          ? 'latestError'
          : 'currentError'
  return (
    <>
      <p role="alert">{t(message)}</p>
      {status !== 404 && (
        <Button variant="secondary" onClick={() => retryRead(retry)}>
          {t('shell:retry')}
        </Button>
      )}
    </>
  )
}

function BareLatest({ groupId, currentPath }: { groupId: string; currentPath: string }) {
  const latest = useLatestSettlement(groupId)
  if (latest.isFetching) return <Skeleton />
  if (latest.error)
    return <ReadError error={latest.error} latest retry={() => void latest.refetch()} />
  if (latest.data === undefined) return <Skeleton />
  return <Navigate replace to={latest.data ? `/g/${groupId}/settle/latest` : currentPath} />
}

function BareEntry({ groupId, mode }: { groupId: string; mode: Mode }) {
  const preview = useSettlement(groupId, mode)
  if (preview.isFetching) return <Skeleton />
  if (preview.error) return <ReadError error={preview.error} retry={() => void preview.refetch()} />
  if (!preview.data) return <Skeleton />
  const currentPath = `/g/${groupId}/settle/current/${mode}`
  return preview.data.includedEventIds.length ? (
    <Navigate replace to={currentPath} />
  ) : (
    <BareLatest groupId={groupId} currentPath={currentPath} />
  )
}

function SavedResult({
  groupId,
  currentMode,
  snapshot,
  viewer,
}: {
  groupId: string
  currentMode: Mode
  snapshot: Schema['SettlementSnapshot']
  viewer: Group['myMembershipId']
}) {
  const { t, i18n } = useTranslation('settlements')
  const { preview } = snapshot
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <>
      <p className="st-metadata">
        <time dateTime={snapshot.settledAt}>
          {t('savedAt', { date: date.format(new Date(snapshot.settledAt)) })}
        </time>
        <span>{t('events', { count: snapshot.events.length })}</span>
        <span>{preview.currency}</span>
        <span>
          {t('reviewedMode', { mode: isMode(preview.mode) ? t(preview.mode) : preview.mode })}
        </span>
      </p>
      <Result
        preview={preview}
        evidenceSource={snapshot}
        breakdown={{ groupId, mode: currentMode, snapshot: snapshotIdentity(snapshot) }}
        viewer={viewer}
        members={snapshot.explanations.map((explanation) => explanation.member)}
        events={snapshot.events}
      />
    </>
  )
}

function ReviewFlow({
  groupId,
  group,
  mode,
  showingLatest,
}: {
  groupId: string
  group: Group
  mode: Mode
  showingLatest: boolean
}) {
  const { t } = useTranslation(['settlements', 'shell'])
  const navigate = useNavigate()
  const { data: account } = useAccount()
  const [review, setReview] = useState<Review>()
  const [notice, setNotice] = useState<WriteNotice>()
  const [includedEventsOpen, setIncludedEventsOpen] = useState(false)
  const writeLock = useRef(false)
  const online = useServerActionsAllowed()
  const revision = useConnection()?.revision
  useUpdateBlocker(!!review)
  const preview = useSettlement(groupId, mode, !showingLatest)
  const latest = useLatestSettlement(groupId, showingLatest || notice === 'uncertain')
  const basePath = `/g/${groupId}/settle`
  const currentPath = `${basePath}/current/${mode}`
  const latestPath = `${basePath}/latest`
  const data = preview.data
  const eventCount = data?.includedEventIds.length ?? 0
  const reviewMatches =
    !!review &&
    !!data &&
    review.mode === mode &&
    review.previewVersion === data.previewVersion &&
    review.revision === revision

  const write = useMutation({
    mutationFn: ({ reviewed }: { reviewed: Review; accountId: string }) =>
      groupApi(groupId).finalise({ mode: reviewed.mode, previewVersion: reviewed.previewVersion }),
    retry: false,
    onSuccess: (snapshot, { accountId }) => {
      if (setLatestSettlement(groupId, snapshot, accountId)) {
        setNotice(undefined)
        navigate(latestPath, { state: { mode: review?.mode } })
      }
    },
    onError: (error) => {
      if (isUncertainWrite(error)) setNotice('uncertain')
      else if (!(error instanceof ApiError)) setNotice('saveError')
      else if (error.status === 404) setNotice('gone')
      else if (error.status === 403) setNotice('forbidden')
      else if (error.code === 'reconciliation_required') setNotice('reconciliation')
      else if (error.status === 409) setNotice('changed')
      else setNotice('saveError')
    },
    onSettled: async () => {
      setReview(undefined)
      try {
        await refreshGroups()
      } finally {
        writeLock.current = false
      }
    },
  })

  // Invalidate the frozen review if an incoming read changes the reviewed calculation.
  if (
    review &&
    !write.isPending &&
    (showingLatest || !group.isCreator || !reviewMatches || preview.isError || !online)
  ) {
    setReview(undefined)
    if (!showingLatest && !reviewMatches) setNotice('changed')
  }

  const blocked =
    notice === 'uncertain' ||
    notice === 'forbidden' ||
    notice === 'reconciliation' ||
    notice === 'gone'
  const canReview =
    !!account &&
    group.isCreator &&
    online &&
    !!eventCount &&
    !preview.isFetching &&
    !preview.isError &&
    !blocked
  const submit = () => {
    if (
      !account ||
      !review ||
      !reviewMatches ||
      !canReview ||
      writeLock.current ||
      !navigator.onLine
    )
      return
    writeLock.current = true
    write.mutate({ reviewed: review, accountId: account.id })
  }

  return (
    <>
      <nav className="st-nav" aria-label={t('views')}>
        <NavLink className="gp-btn gp-secondary" to={currentPath}>
          {t('current')}
        </NavLink>
        <NavLink className="gp-btn gp-secondary" to={latestPath} state={{ mode }}>
          {t('latest')}
        </NavLink>
      </nav>
      {notice && <p role="alert">{t(notice)}</p>}
      {notice === 'gone' || notice === 'reconciliation' ? null : showingLatest ? (
        latest.error ? (
          <ReadError error={latest.error} latest retry={() => void latest.refetch()} />
        ) : latest.data !== undefined ? (
          <>
            {latest.data ? (
              <SavedResult
                groupId={groupId}
                currentMode={mode}
                snapshot={latest.data}
                viewer={group.myMembershipId}
              />
            ) : latest.isFetching ? (
              <Skeleton />
            ) : (
              <EmptyState>{t('emptyLatest')}</EmptyState>
            )}
            {notice === 'uncertain' && !latest.isFetching && (
              <Button variant="secondary" onClick={() => setNotice(undefined)}>
                {t('reviewedLatest')}
              </Button>
            )}
          </>
        ) : (
          <Skeleton />
        )
      ) : (
        <>
          <div className="st-controls">
            <p className="st-metadata">
              <strong>{t('preview')}</strong>
              {data && !preview.error && (
                <>
                  <span>{t('events', { count: eventCount })}</span>
                  <span>{data.currency}</span>
                </>
              )}
            </p>
            <label className="st-mode">
              {t('mode')}
              <select
                value={mode}
                onChange={(event) => navigate(`${basePath}/current/${event.target.value}`)}
                disabled={write.isPending}
              >
                <option value="Simplified">{t('Simplified')}</option>
                <option value="Direct">{t('Direct')}</option>
              </select>
            </label>
            <p className="st-mode-help">
              {t(mode === 'Direct' ? 'directHelp' : 'simplifiedHelp')} {t('sameBalance')}
            </p>
          </div>
          {preview.error ? (
            <ReadError error={preview.error} retry={() => void preview.refetch()} />
          ) : data ? (
            <>
              <Result
                evidenceSource={data}
                preview={data}
                breakdown={{ groupId, mode, groupRevision: data.groupRevision }}
                members={data.members}
                events={data.includedEvents}
                viewer={group.myMembershipId}
                manage={group.isCreator ? { path: `/g/${groupId}`, currentPath } : undefined}
                includedEventsOpen={includedEventsOpen}
                onIncludedEventsToggle={setIncludedEventsOpen}
              />
              {group.isCreator && (
                <div className="st-actions">
                  {!online && <p role="status">{t('offline')}</p>}
                  {eventCount > 0 && !data.transfers.length && <p>{t('zeroFinalise')}</p>}
                  <Button
                    busy={write.isPending}
                    disabled={!canReview}
                    onClick={() => {
                      setNotice(undefined)
                      setReview({
                        revision,
                        mode,
                        previewVersion: data.previewVersion,
                        eventCount,
                        transferCount: data.transfers.length,
                      })
                    }}
                  >
                    {t('finalise')}
                  </Button>
                </div>
              )}
            </>
          ) : (
            <Skeleton />
          )}
        </>
      )}
      <Dialog
        open={!!review && !showingLatest && group.isCreator && (reviewMatches || write.isPending)}
        title={t('confirmTitle')}
        busy={write.isPending}
        onClose={() => setReview(undefined)}
      >
        {review && (
          <>
            <p className="st-metadata">
              <span>{t('reviewedMode', { mode: t(review.mode) })}</span>
              <span>{t('events', { count: review.eventCount })}</span>
              <span>{t('transferCount', { count: review.transferCount })}</span>
            </p>
            <p>{t('replacement')}</p>
            <p>{t('finaliseEffect')}</p>
            {!online && <p role="status">{t('offline')}</p>}
            <div className="st-confirm-actions">
              <Button
                variant="secondary"
                disabled={write.isPending}
                onClick={() => setReview(undefined)}
              >
                {t('shell:cancel')}
              </Button>
              <Button
                busy={write.isPending}
                disabled={!canReview || !reviewMatches}
                onClick={submit}
              >
                {t('confirm')}
              </Button>
            </div>
          </>
        )}
      </Dialog>
    </>
  )
}

export default function SettlementPage() {
  const { groupId = '' } = useParams()
  const { t } = useTranslation('settlements')
  const group = useGroup(groupId)
  const current = useMatch('/g/:groupId/settle/current/:mode')
  const latest = useMatch('/g/:groupId/settle/latest')
  const { state } = useLocation()
  const mode = current ? current.params.mode : state?.mode

  if (!group.data) return <Skeleton />
  const defaultMode: Mode = group.data.mode === 'Direct' ? 'Direct' : 'Simplified'
  if (current && !isMode(mode)) return <Navigate replace to={`/g/${groupId}/settle`} />

  return (
    <div className="st-page">
      <PageHeader title={t('title')} back={`/g/${groupId}`}>
        <LanguageSwitcher />
      </PageHeader>
      <p className="st-group">{group.data.name}</p>
      {current || latest ? (
        <ReviewFlow
          groupId={groupId}
          group={group.data}
          mode={isMode(mode) ? mode : defaultMode}
          showingLatest={!!latest}
        />
      ) : (
        <BareEntry groupId={groupId} mode={defaultMode} />
      )}
    </div>
  )
}
