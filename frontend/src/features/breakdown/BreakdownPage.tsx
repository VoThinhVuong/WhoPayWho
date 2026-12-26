import { ArrowRight, ChevronRight } from 'lucide-react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, NavLink, useLocation, useNavigate, useParams } from 'react-router'
import { ApiError } from '@/shared/api'
import { useRetryPrivateRead } from '@/shared/connection'
import type { components } from '@/shared/contracts'
import LanguageSwitcher from '@/shared/LanguageSwitcher'
import {
  useCurrentExplanation,
  useGroup,
  useLatestSettlement,
  useSettlement,
} from '@/shared/queries'
import {
  AmountCard,
  Button,
  EmptyState,
  formatMoney,
  Money,
  PageHeader,
  Skeleton,
} from '@/shared/ui'
import '../settlements/settlementTranslations'
import { PaymentEvidence, type PaymentEvidenceContext } from '../settlements/PaymentEvidence'
import './breakdownTranslations'
import './breakdown.css'
import {
  currentBreakdownPath,
  isMode,
  isRouteId,
  savedBreakdownPath,
  savedExplanation,
  snapshotIdentity,
  snapshotReplaced,
  type Mode,
} from './model'
import {
  rememberBreakdownOrigin,
  useBreakdownScrollRestore,
  useBreakdownScrollStart,
} from './navigation'

type Schema = components['schemas']
type Group = Schema['GroupResponse']
type Member = Schema['Member']
type Source = 'current' | 'latest'

function ReadError({ error, source, retry }: { error: Error; source: Source; retry: () => void }) {
  const { t } = useTranslation(['breakdown', 'settlements', 'shell'])
  const retryRead = useRetryPrivateRead()
  const missing = source === 'current' && error instanceof ApiError && error.status === 404
  const forbidden = error instanceof ApiError && error.status === 403
  return (
    <>
      <p role="alert">
        {t(
          missing
            ? 'missingMember'
            : forbidden
              ? 'settlements:gone'
              : source === 'current'
                ? 'settlements:currentError'
                : 'settlements:latestError',
        )}
      </p>
      {!missing && !forbidden && (
        <Button onClick={() => retryRead(retry)}>{t('shell:retry')}</Button>
      )}
    </>
  )
}

function SignedMoney({ amount, currency }: { amount: number | string; currency: string }) {
  const { t } = useTranslation('breakdown')
  const value = Number(amount)
  if (value === 0) return <Money amount={0} currency={currency} />
  const formatted = formatMoney(Math.abs(value), currency)
  return (
    <span className="bd-signed" data-sign={value > 0 ? 'positive' : 'negative'}>
      <span aria-hidden="true">
        {value > 0 ? '+' : '−'}
        <Money amount={Math.abs(value)} currency={currency} />
      </span>
      <span className="sr-only">{t(value > 0 ? 'plus' : 'minus', { amount: formatted })}</span>
    </span>
  )
}

function Details({
  explanation,
  members,
  mode,
  currency,
  viewer,
  rowLink,
  evidence,
  saved,
}: {
  explanation: Schema['ExplanationResponse']
  members: Member[]
  mode: Mode
  currency: string
  viewer: Group['myMembershipId']
  rowLink: (eventId: string) => { to: string; state: object } | undefined
  evidence: Pick<PaymentEvidenceContext, 'source' | 'events' | 'eventLink'>
  saved?: boolean
}) {
  const { t, i18n } = useTranslation(['breakdown', 'settlements', 'paymentEvidence'])
  const { key } = useLocation()
  useBreakdownScrollRestore(true)
  const { member, balance, events, transfers } = explanation
  const own = String(member.id) === String(viewer)
  const ownLabel = Number(balance) < 0 ? 'ownOwe' : Number(balance) > 0 ? 'ownOwed' : 'ownZero'
  const namedLabel = Number(balance) < 0 ? 'owe' : Number(balance) > 0 ? 'owed' : 'zero'
  const names = new Map(members.map(({ id, name }) => [String(id), name]))
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeZone: 'UTC' })
  const evidenceContext = { ...evidence, currency, viewer, members }
  return (
    <div className="bd-layout">
      <section className="bd-member">
        <h2>{own ? t('settlements:ownName', { name: member.name }) : member.name}</h2>
        <AmountCard label={t(own ? ownLabel : namedLabel, { name: member.name })}>
          <Money amount={Math.abs(Number(balance))} currency={currency} />
        </AmountCard>
        <section className="bd-card">
          <h3>{t('settlements:transfers')}</h3>
          {transfers.length ? (
            <ul className="bd-list">
              {transfers.map(({ transfer, note, transferId }) => {
                const { fromId, toId, amount } = transfer
                const outgoing = String(fromId) === String(member.id)
                const other = outgoing ? toId : fromId
                const name = names.get(String(other)) ?? t('settlements:unknown', { id: other })
                const direction = outgoing ? 'outgoing' : 'incoming'
                const redirect = outgoing ? 'redirectedPayer' : 'redirectedRecipient'
                return (
                  <li key={`${fromId}:${toId}`}>
                    <div className="bd-transfer">
                      <span>
                        {t(own ? direction : `${direction}Named`, { member: member.name, name })}
                      </span>
                      <Money amount={amount} currency={currency} />
                    </div>
                    {transferId != null && (
                      <PaymentEvidence
                        key={key}
                        context={evidenceContext}
                        transferId={transferId}
                      />
                    )}
                    {mode === 'Simplified' && note && !evidence.source.evidence && (
                      <small>
                        {t(own ? redirect : `${redirect}Named`, { member: member.name })}
                      </small>
                    )}
                  </li>
                )
              })}
            </ul>
          ) : (
            <p>{t('settlements:emptyTransfers')}</p>
          )}
          <PaymentEvidence key={key} context={evidenceContext} memberId={member.id} />
          {saved && !evidence.source.evidence && <p>{t('paymentEvidence:unavailable')}</p>}
        </section>
      </section>
      <section className="bd-card">
        <h2>{t('timeline')}</h2>
        <p>{t('arithmetic')}</p>
        {events.length === 0 ? (
          <EmptyState>{t('empty')}</EmptyState>
        ) : (
          <>
            {Number(balance) === 0 && <p>{t('offset')}</p>}
            <ol className="bd-list">
              {events.map((event) => {
                const link = rowLink(String(event.eventId))
                const content = (
                  <>
                    <div className="bd-event-name">
                      <time dateTime={event.date}>
                        {date.format(new Date(event.date + 'T00:00:00Z'))}
                      </time>
                      <strong>{event.title}</strong>
                    </div>
                    <SignedMoney amount={event.net} currency={currency} />
                    <span className="bd-running-label">{t('running')}</span>
                    <SignedMoney amount={event.runningBalance} currency={currency} />
                  </>
                )
                return (
                  <li key={event.eventId}>
                    {link ? (
                      <Link
                        {...link}
                        className="bd-event"
                        onClick={(event) => rememberBreakdownOrigin(event, key)}
                      >
                        {content}
                        <ChevronRight className="bd-chevron" size={18} aria-hidden />
                      </Link>
                    ) : (
                      <div className="bd-event">{content}</div>
                    )}
                  </li>
                )
              })}
            </ol>
          </>
        )}
      </section>
    </div>
  )
}

function MemberPicker({
  members,
  memberId,
  viewer,
  onChange,
}: {
  members: Member[]
  memberId: string
  viewer: Group['myMembershipId']
  onChange: (id: string) => void
}) {
  const { t } = useTranslation(['breakdown', 'settlements'])
  const found = members.some(({ id }) => String(id) === memberId)
  return (
    <label className="bd-picker">
      {t('member')}
      <select value={found ? memberId : ''} onChange={(event) => onChange(event.target.value)}>
        {!found && (
          <option value="" disabled>
            {t('member')}
          </option>
        )}
        {members.map(({ id, name }) => (
          <option key={id} value={String(id)}>
            {String(id) === String(viewer) ? t('settlements:ownName', { name }) : name}
          </option>
        ))}
      </select>
    </label>
  )
}

function Current({
  group,
  groupId,
  mode,
  memberId,
}: {
  group: Group
  groupId: string
  mode: Mode
  memberId: string
}) {
  const { t } = useTranslation(['breakdown', 'settlements', 'shell'])
  const { state, pathname } = useLocation()
  const navigate = useNavigate()
  const preview = useSettlement(groupId, mode)
  const explanation = useCurrentExplanation(groupId, mode, memberId)
  const error = preview.error || explanation.error
  const retryRead = useRetryPrivateRead()
  const refresh = () => {
    retryRead(() => Promise.all([preview.refetch(), explanation.refetch()]))
  }
  if (!preview.data && !preview.error) return <Skeleton />
  if (preview.error || !preview.data)
    return <ReadError source="current" error={preview.error!} retry={refresh} />
  const current = preview.data
  const missing = !current.members.some(({ id }) => String(id) === memberId)
  const stale =
    explanation.data &&
    (!current.groupRevision ||
      current.groupRevision !== explanation.data.groupRevision ||
      String(explanation.data.member.id) !== memberId)
  const move = (nextMode: Mode, id: string) =>
    navigate(currentBreakdownPath(groupId, nextMode, id), {
      state: { ...state, mode: nextMode },
      replace: true,
    })
  return (
    <>
      <div className="bd-controls">
        <label className="bd-picker">
          {t('settlements:mode')}
          <select
            value={mode}
            onChange={(event) => {
              if (isMode(event.target.value)) move(event.target.value, memberId)
            }}
          >
            <option value="Simplified">{t('settlements:Simplified')}</option>
            <option value="Direct">{t('settlements:Direct')}</option>
          </select>
        </label>
        <MemberPicker
          members={current.members}
          memberId={memberId}
          viewer={group.myMembershipId}
          onChange={(id) => move(mode, id)}
        />
      </div>
      {error ? (
        <ReadError source="current" error={error} retry={refresh} />
      ) : missing && !explanation.data ? (
        <EmptyState>{t('missingMember')}</EmptyState>
      ) : !explanation.data || (stale && (preview.isFetching || explanation.isFetching)) ? (
        <Skeleton />
      ) : stale || missing ? (
        <>
          <p role="alert">{t('stale')}</p>
          <Button onClick={refresh}>{t('shell:refresh')}</Button>
        </>
      ) : (
        <Details
          explanation={explanation.data}
          members={current.members}
          mode={mode}
          currency={current.currency}
          viewer={group.myMembershipId}
          evidence={{
            source: explanation.data,
            events: current.includedEvents,
            eventLink: (eventId, contextMemberId) => ({
              to: `/g/${groupId}/events/${eventId}`,
              state: {
                eventBreakdown: {
                  groupId,
                  eventId,
                  groupRevision: current.groupRevision,
                  memberId: contextMemberId,
                  mode,
                  evidenceOrigin: pathname,
                },
              },
            }),
          }}
          rowLink={(eventId) => ({
            to: `/g/${groupId}/events/${eventId}`,
            state: {
              eventBreakdown: {
                groupId,
                eventId,
                groupRevision: current.groupRevision,
                memberId,
                mode,
              },
            },
          })}
        />
      )}
    </>
  )
}

function Latest({ group, groupId, memberId }: { group: Group; groupId: string; memberId: string }) {
  const { t, i18n } = useTranslation(['breakdown', 'settlements'])
  const { state, pathname } = useLocation()
  const navigate = useNavigate()
  const latest = useLatestSettlement(groupId)
  const snapshot = latest.data
  useEffect(() => {
    if (snapshot && !latest.isFetching && !latest.error && !state?.snapshot) {
      navigate(savedBreakdownPath(groupId, memberId), {
        replace: true,
        state: { ...state, snapshot: snapshotIdentity(snapshot) },
      })
    }
  }, [groupId, latest.error, latest.isFetching, memberId, navigate, snapshot, state])
  if (latest.error)
    return <ReadError source="latest" error={latest.error} retry={() => void latest.refetch()} />
  if (latest.data === undefined || (latest.isFetching && !latest.isFetchedAfterMount))
    return <Skeleton />
  if (!snapshot) return <EmptyState>{t('settlements:emptyLatest')}</EmptyState>
  const identity = snapshotIdentity(snapshot)
  if (snapshotReplaced(snapshot, state?.snapshot))
    return (
      <>
        <p role="status">{t('replaced')}</p>
        <Link
          replace
          to={savedBreakdownPath(groupId, memberId)}
          state={{ ...state, snapshot: identity }}
        >
          {t('showLatest')}
        </Link>
      </>
    )
  const mode = snapshot.preview.mode
  if (!isMode(mode)) return <p role="alert">{t('settlements:latestError')}</p>
  const selected = savedExplanation(snapshot, memberId)
  const members = snapshot.explanations.map(({ member }) => member)
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeStyle: 'short' })
  return (
    <>
      <div className="bd-controls">
        <p>
          <time dateTime={identity.settledAt}>
            {t('settlements:savedAt', { date: date.format(new Date(identity.settledAt)) })}
          </time>
          {' · '}
          {t(`settlements:${mode}`)}
        </p>
        <MemberPicker
          members={members}
          memberId={memberId}
          viewer={group.myMembershipId}
          onChange={(id) =>
            navigate(savedBreakdownPath(groupId, id), {
              replace: true,
              state: { ...state, snapshot: identity },
            })
          }
        />
      </div>
      {selected ? (
        <Details
          explanation={selected.explanation}
          members={members}
          mode={mode}
          currency={snapshot.preview.currency}
          viewer={group.myMembershipId}
          saved
          evidence={{
            source: snapshot,
            events: snapshot.events,
            eventLink: (eventId, contextMemberId) => ({
              to: `${savedBreakdownPath(groupId, contextMemberId)}/events/${eventId}`,
              state: { snapshot: identity, fromOverview: true, evidenceOrigin: pathname },
            }),
          }}
          rowLink={(eventId) =>
            selected.events.has(eventId)
              ? {
                  to: `${savedBreakdownPath(groupId, memberId)}/events/${eventId}`,
                  state: { snapshot: identity, fromOverview: true },
                }
              : undefined
          }
        />
      ) : (
        <EmptyState>{t('absent')}</EmptyState>
      )}
    </>
  )
}

export default function BreakdownPage({ source }: { source: Source }) {
  const { groupId = '', memberId = '', mode } = useParams()
  const { state } = useLocation()
  const navigate = useNavigate()
  const { t } = useTranslation(['breakdown', 'settlements'])
  const group = useGroup(groupId)
  useBreakdownScrollStart()
  const groupPath = `/g/${groupId}`
  if (!isRouteId(memberId) || (source === 'current' && !isMode(mode))) {
    return <Navigate replace to={groupPath} />
  }
  if (!group.data) return <Skeleton />
  const currentMode = isMode(mode)
    ? mode
    : isMode(state?.mode)
      ? state.mode
      : group.data.mode === 'Direct'
        ? 'Direct'
        : 'Simplified'
  const currentTransfers = `${groupPath}/settle/current/${currentMode}`
  const savedTransfers = `${groupPath}/settle/latest`
  const transfers = source === 'current' ? currentTransfers : savedTransfers
  const origin = state?.breakdownOrigin
  const hasOrigin =
    origin === groupPath ||
    origin === savedTransfers ||
    origin === `${groupPath}/settle/current/Direct` ||
    origin === `${groupPath}/settle/current/Simplified`
  return (
    <div className="bd-page">
      <PageHeader
        title={t('title')}
        back={hasOrigin ? origin : transfers}
        onBack={hasOrigin ? () => navigate(-1) : undefined}
      >
        <LanguageSwitcher />
      </PageHeader>
      <p className="bd-group">{group.data.name}</p>
      <nav className="bd-controls" aria-label={t('views')}>
        <NavLink
          replace
          className="gp-btn gp-secondary"
          to={currentBreakdownPath(groupId, currentMode, memberId)}
          state={{ ...state, mode: currentMode }}
        >
          {t('settlements:current')}
        </NavLink>
        <NavLink
          replace
          className="gp-btn gp-secondary"
          to={savedBreakdownPath(groupId, memberId)}
          state={{ ...state, mode: currentMode }}
        >
          {t('settlements:latest')}
        </NavLink>
      </nav>
      {source === 'current' ? (
        <Current group={group.data} groupId={groupId} mode={currentMode} memberId={memberId} />
      ) : (
        <Latest group={group.data} groupId={groupId} memberId={memberId} />
      )}
      <Link className="gp-btn gp-secondary" to={transfers} state={{ mode: currentMode }}>
        {t('seeTransfers')} <ArrowRight size={16} aria-hidden />
      </Link>
    </div>
  )
}
