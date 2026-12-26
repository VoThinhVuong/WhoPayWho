import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Copy, Pencil, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { ApiError, groupApi } from '@/shared/api'
import { Dialog } from '@/shared/dialog'
import LanguageSwitcher from '@/shared/LanguageSwitcher'
import { errorMessage } from '@/shared/i18n'
import { refreshGroups, useEvent, useGroup, useMembers } from '@/shared/queries'
import { AmountCard, Avatar, Button, Money, PageHeader, Skeleton } from '@/shared/ui'
import { EventPreview } from './components/EventPreview'
import { splitName } from './components/SplitEditor'
import { useAccounting } from './useAccounting'
import './editorTranslations'
import './events.css'
import './editor.css'

export default function EventDetailPage() {
  const { groupId = '', eventId = '' } = useParams()
  const groupUrl = '/g/' + groupId
  const navigate = useNavigate()
  const { t, i18n } = useTranslation('editor')
  const detail = useGroup(groupId)
  const people = useMembers(groupId)
  const saved = useEvent(groupId, eventId)
  const accounting = useAccounting(groupId)
  const [confirm, setConfirm] = useState(false)
  const removal = useMutation({
    retry: false,
    mutationFn: () => groupApi(groupId).remove(Number(eventId)),
    onSuccess: () => {
      toast.success(t('deleted'))
      navigate(groupUrl, { replace: true })
    },
    onError: (error) => {
      setConfirm(false)
      toast.error(
        error instanceof ApiError && error.status < 500 && error.status !== 408
          ? errorMessage(error)
          : t('uncertain'),
      )
    },
    onSettled: () => refreshGroups(),
  })
  const error = detail.error || people.error || saved.error
  if (error)
    return (
      <>
        <p role="alert">
          {error instanceof ApiError && error.status === 404 ? t('gone') : errorMessage(error)}
        </p>
        <Link className="gp-btn gp-secondary" to={groupUrl}>
          {t('shell:back')}
        </Link>
        <Button variant="ghost" onClick={() => void refreshGroups()}>
          {t('shell:retry')}
        </Button>
      </>
    )
  const event = saved.data
  const group = detail.data
  const currency = group?.currency
  if (!event || !group || !currency || !people.data) return <Skeleton />
  const members = people.data.map((m) => ({
    id: Number(m.id),
    name: Number(m.id) === Number(group.myMembershipId) ? t('shell:you') : m.name,
  }))
  const names = new Map(members.map((m) => [m.id, m.name]))
  const name = (id: string | number) => names.get(Number(id)) ?? t('shell:unknown', { id })
  const refund = Number(event.total) < 0
  const checked = event.isAccountedFor
  const busy = accounting.isPending || removal.isPending
  const bill = event.itemization
  const date = new Intl.DateTimeFormat(i18n.language === 'vi' ? 'vi-VN' : 'en-US', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(event.date))
  return (
    <div className="event-page">
      <PageHeader title={event.title} back={groupUrl}>
        <LanguageSwitcher />
      </PageHeader>
      <div className="ev-detail">
        <div className="ev-summary">
          <AmountCard label={t(refund ? 'refund' : 'cost') + ' · ' + currency}>
            <Money amount={event.total} currency={currency} />
            <p>
              {group.name} · <time dateTime={event.date}>{date}</time>
            </p>
            <strong>{t(checked ? 'shell:accounted' : 'shell:active')}</strong>
          </AmountCard>
          <div className="ev-tools">
            {!checked && !busy && (
              <Link className="gp-btn gp-primary" to="edit">
                <Pencil size={17} />
                {t('edit')}
              </Link>
            )}
            {!busy && (
              <Link className="gp-btn gp-secondary" to="duplicate">
                <Copy size={17} />
                {t('duplicate')}
              </Link>
            )}
            {!checked && (
              <Button variant="ghost" disabled={busy} onClick={() => setConfirm(true)}>
                <Trash2 size={17} />
                {t('delete')}
              </Button>
            )}
          </div>
          {checked && <p>{t('locked')}</p>}
          {group.isCreator && (
            <Button
              variant="secondary"
              busy={accounting.isPending}
              disabled={busy}
              onClick={() => accounting.change(event)}
            >
              {t(checked ? 'uncheck' : 'check')}
            </Button>
          )}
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
            {bill && (
              <>
                <div className="ev-line">
                  {t('subtotal')}
                  <Money currency={currency} amount={bill.subtotal} />
                </div>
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
            {!!event.participants.length && <h3>{t(bill ? 'remainder' : 'participants')}</h3>}
            {event.participants.map((p) => (
              <div className="ev-line" key={p.memberId}>
                <span>{name(p.memberId)}</span>
                {event.split === 'Percentage' && <span>{p.value ?? 0}%</span>}
                {(event.split === 'Exact' || event.split === 'Proportional') && (
                  <Money currency={currency} amount={p.value ?? 0} />
                )}
              </div>
            ))}
          </section>
        </div>
        <EventPreview rows={event.members} event={event} members={members} currency={currency} />
      </div>
      {accounting.dialog}
      <Dialog
        open={confirm && !checked}
        onClose={() => setConfirm(false)}
        title={t('deleteTitle')}
        busy={removal.isPending}
      >
        <p>{t('warning', { name: event.title, group: group.name })}</p>
        <strong>
          <Money currency={currency} amount={event.total} />
        </strong>
        <div className="ev-confirm-actions">
          <Button variant="secondary" disabled={busy} onClick={() => setConfirm(false)}>
            {t('shell:cancel')}
          </Button>
          <Button
            variant="danger"
            busy={removal.isPending}
            disabled={busy}
            onClick={() => removal.mutate()}
          >
            {t('confirm')}
          </Button>
        </div>
      </Dialog>
    </div>
  )
}
