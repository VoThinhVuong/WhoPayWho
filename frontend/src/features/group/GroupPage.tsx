import { Dialog } from '@/shared/dialog'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { ArrowRight, ChevronRight, Plus, Settings, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { groupApi } from '@/shared/api'
import { errorMessage } from '@/shared/i18n'
import { refreshGroups, useGroup, useMembers, useEvents, useBalances } from '@/shared/queries'
import { AmountCard, Avatar, Button, EmptyState, Money, PageHeader, Skeleton } from '@/shared/ui'
import type { components } from '@/shared/contracts'
import './group.css'

type EventRow = components['schemas']['EventResponse']
export default function GroupPage() {
  const { groupId = '' } = useParams()
  const { t, i18n } = useTranslation('shell')
  const detail = useGroup(groupId),
    people = useMembers(groupId),
    events = useEvents(groupId),
    balances = useBalances(groupId)
  const [reopen, setReopen] = useState<EventRow>()
  const accounting = useMutation({
    mutationFn: (event: EventRow) => groupApi(groupId).account(event.id, !event.isAccountedFor),
    onSuccess: async () => {
      setReopen(undefined)
      await refreshGroups()
      toast.success(t('updated'), { id: 'balances' })
    },
    onError: async (err) => {
      setReopen(undefined)
      toast.error(errorMessage(err))
      await refreshGroups()
    },
  })
  const error = detail.error || people.error || events.error || balances.error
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
        : totals.every((b) => Number(b.balance) === 0)
          ? 'all'
          : 'settled'
  const names = new Map(
    members.map((m) => [
      String(m.id),
      String(m.id) === String(group.myMembershipId) ? t('you') : m.name,
    ]),
  )
  const soon = (action: string) => toast(t('soon', { action: t(action) }))
  const dateFormat = new Intl.DateTimeFormat(i18n.language === 'vi' ? 'vi-VN' : 'en-US', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  })
  const memberUrl = '/g/' + groupId + '/members'
  return (
    <>
      <PageHeader title={group.name} back="/">
        {group.isCreator && (
          <Link to={'/g/' + groupId + '/settings'} aria-label={t('settings')}>
            <Settings />
          </Link>
        )}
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
              <Button variant="ghost" onClick={() => soon('breakdown')}>
                {t('breakdown')}
                <ArrowRight size={16} />
              </Button>
            </div>
          </AmountCard>
          <div className="event-actions">
            <Button onClick={() => soon('event')}>
              <Plus size={18} />
              {t('event')}
            </Button>
            <Button variant="secondary" onClick={() => soon('settle')}>
              {t('settle')}
            </Button>
          </div>
        </section>
        <section className="event-list">
          <h2>{t('events')}</h2>
          {!rows.length && <EmptyState>{t('none')}</EmptyState>}
          {[...rows]
            .sort((a, b) => b.date.localeCompare(a.date) || Number(b.id) - Number(a.id))
            .map((row) => {
              const payers = row.payments
                .map((p) => names.get(String(p.memberId)) ?? t('unknown', { id: p.memberId }))
                .join(', ')
              const status = t(row.isAccountedFor ? 'accounted' : 'active')
              return (
                <article key={row.id} className="event-row" data-checked={row.isAccountedFor}>
                  {group.isCreator && (
                    <label>
                      <input
                        aria-label={row.title}
                        type="checkbox"
                        checked={row.isAccountedFor}
                        disabled={accounting.isPending}
                        onChange={() =>
                          row.isAccountedFor ? setReopen(row) : accounting.mutate(row)
                        }
                      />
                    </label>
                  )}
                  <div>
                    <strong>{row.title}</strong>
                    <small>
                      {t('paid', { names: payers })} ·{' '}
                      <time dateTime={row.date}>{dateFormat.format(new Date(row.date))}</time>
                    </small>
                    <small>{status}</small>
                  </div>
                  <Money amount={row.total} currency={group.currency!} />
                </article>
              )
            })}
        </section>
      </div>
      <Dialog
        open={!!reopen}
        title={t('reopen')}
        onClose={() => setReopen(undefined)}
        busy={accounting.isPending}
      >
        <p>{t('warning', { title: reopen?.title })}</p>
        <div className="event-actions">
          <Button
            variant="secondary"
            disabled={accounting.isPending}
            onClick={() => setReopen(undefined)}
          >
            {t('cancel')}
          </Button>
          <Button busy={accounting.isPending} onClick={() => reopen && accounting.mutate(reopen)}>
            {t('confirm')}
          </Button>
        </div>
      </Dialog>
    </>
  )
}
