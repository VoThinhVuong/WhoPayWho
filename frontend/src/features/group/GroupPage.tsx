import { Link, useLocation, useParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import { ArrowRight, ChevronRight, Plus, Settings, UserPlus } from 'lucide-react'
import { errorMessage } from '@/shared/i18n'
import { refreshGroups, useGroup, useMembers, useEvents, useBalances } from '@/shared/queries'
import { AmountCard, Avatar, Button, EmptyState, Money, PageHeader, Skeleton } from '@/shared/ui'
import { useAccounting } from '../events/useAccounting'
import { currentBreakdownPath, isMode } from '../breakdown/model'
import { rememberBreakdownOrigin, useBreakdownScrollRestore } from '../breakdown/navigation'
import '../events/editorTranslations'
import './group.css'

export default function GroupPage() {
  const { groupId = '' } = useParams()
  const { key, state } = useLocation()
  const { t, i18n } = useTranslation('shell')
  const detail = useGroup(groupId),
    people = useMembers(groupId),
    events = useEvents(groupId),
    balances = useBalances(groupId)
  const accounting = useAccounting(groupId)
  const error = detail.error || people.error || events.error || balances.error
  useBreakdownScrollRestore(
    !!detail.data && !!people.data && !!events.data && !!balances.data && !error,
  )
  if (error)
    return (
      <>
        <p role="alert">{errorMessage(error)}</p>
        <Button onClick={() => void refreshGroups()}>{t('retry')}</Button>
      </>
    )
  const group = detail.data,
    members = people.data,
    rows = events.data,
    totals = balances.data
  if (!group || !group.currency || !members || !rows || !totals) return <Skeleton />
  const mine = totals.find((m) => String(m.memberId) === String(group.myMembershipId))
  if (!mine) return <p role="alert">{t('missing')}</p>
  const balance = Number(mine.balance)
  const label =
    balance > 0
      ? 'owed'
      : balance < 0
        ? 'owe'
        : rows.some((event) => !event.isAccountedFor)
          ? 'zero'
          : totals.every((b) => Number(b.balance) === 0)
            ? 'all'
            : 'settled'
  const names = new Map(
    members.map((m) => [
      String(m.id),
      String(m.id) === String(group.myMembershipId) ? t('you') : m.name,
    ]),
  )
  const dateFormat = new Intl.DateTimeFormat(i18n.language === 'vi' ? 'vi-VN' : 'en-US', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  })
  const groupUrl = '/g/' + groupId
  const memberUrl = groupUrl + '/members'
  const settlementUrl = groupUrl + '/settle'
  const returnToSettlement = state?.settlementReturn
  const settlementDestination =
    returnToSettlement === settlementUrl + '/current/Direct' ||
    returnToSettlement === settlementUrl + '/current/Simplified'
      ? returnToSettlement
      : settlementUrl
  return (
    <>
      <PageHeader title={group.name} back="/">
        <Link to={'/g/' + groupId + '/settings'} aria-label={t('settings')}>
          <Settings />
        </Link>
      </PageHeader>
      <div className="event-layout">
        <section>
          <div className="event-people">
            <Link to={memberUrl}>
              <span>
                {members.slice(0, 4).map((m) => (
                  <Avatar key={m.id} name={m.name} />
                ))}
              </span>
              {t('members', { count: members.length })}
              <ChevronRight size={16} />
            </Link>
            <Link to={memberUrl + '?add=1'} title={t('add')} aria-label={t('add')}>
              <UserPlus />
            </Link>
          </div>
          <AmountCard label={t(label)}>
            {balance !== 0 && <Money amount={Math.abs(balance)} currency={group.currency} />}
            <div>
              <Link
                className="gp-btn gp-ghost"
                to={currentBreakdownPath(
                  groupId,
                  isMode(group.mode) ? group.mode : 'Simplified',
                  group.myMembershipId,
                )}
                state={{ breakdownOrigin: groupUrl }}
                onClick={(event) => rememberBreakdownOrigin(event, key)}
              >
                {t('breakdown')}
                <ArrowRight size={16} />
              </Link>
            </div>
          </AmountCard>
          <div className="event-actions">
            <Link className="gp-btn gp-primary" to={`/g/${groupId}/events/new`}>
              <Plus size={18} />
              {t('event')}
            </Link>
            <Link className="gp-btn gp-secondary" to={settlementDestination}>
              {t('settle')}
            </Link>
          </div>
        </section>
        <section className="event-list">
          <h2>{t('events')}</h2>
          {!rows.length && <EmptyState>{t('none')}</EmptyState>}
          {[...rows]
            .sort(
              (a, b) => b.date.localeCompare(a.date) || String(b.id).localeCompare(String(a.id)),
            )
            .map((row) => {
              const payers = row.payments
                .map((p) => names.get(String(p.memberId)) ?? t('unknown', { id: p.memberId }))
                .join(', ')
              const status = t(row.isAccountedFor ? 'accounted' : 'active')
              const refund = Number(row.total) < 0
              return (
                <article key={row.id} className="event-row" data-checked={row.isAccountedFor}>
                  {group.isCreator && (
                    <label>
                      <input
                        aria-label={row.title}
                        type="checkbox"
                        checked={row.isAccountedFor}
                        disabled={accounting.isPending || !accounting.allowed}
                        onChange={() => accounting.change(row)}
                      />
                    </label>
                  )}
                  <Link to={`/g/${groupId}/events/${row.id}`}>
                    <div>
                      <strong>{row.title}</strong>
                      <small>
                        {t(refund ? 'editor:receivedNames' : 'paid', { names: payers })} ·{' '}
                        <time dateTime={row.date}>{dateFormat.format(new Date(row.date))}</time>
                      </small>
                      <small>
                        {refund && <b>{t('editor:refund')} · </b>}
                        {status}
                      </small>
                    </div>
                    <div className="text-right">
                      <Money amount={row.total} currency={group.currency!} />
                      {row.conversion && (
                        <small>
                          <Money amount={row.conversion.total} currency={row.conversion.rate} />
                        </small>
                      )}
                    </div>
                  </Link>
                </article>
              )
            })}
        </section>
      </div>
      {accounting.dialog}
    </>
  )
}
