import { useState } from 'react'
import { useUpdateBlocker } from '@/app/pwa/updateBlockers'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Copy, Pencil, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { ApiError, groupApi } from '@/shared/api'
import { Dialog } from '@/shared/dialog'
import LanguageSwitcher from '@/shared/LanguageSwitcher'
import { errorMessage } from '@/shared/i18n'
import {
  refreshGroups,
  useCurrentExplanation,
  useEvent,
  useGroup,
  useMembers,
} from '@/shared/queries'
import { Button, Money, PageHeader, Skeleton } from '@/shared/ui'
import { EventCalculation } from '../breakdown/EventCalculation'
import { currentBreakdownPath, isRouteId } from '../breakdown/model'
import { EventDetailContent } from './components/EventDetailContent'
import { useAccounting } from './useAccounting'
import './editorTranslations'
import './events.css'
import './editor.css'

export default function EventDetailPage() {
  const { groupId = '', eventId = '' } = useParams()
  const groupUrl = '/g/' + groupId
  const navigate = useNavigate()
  const { state } = useLocation()
  const { t } = useTranslation('editor')
  const context = state?.eventBreakdown
  const mode =
    context?.mode === 'Direct' || context?.mode === 'Simplified' ? context.mode : undefined
  const memberId =
    typeof context?.memberId === 'string' && isRouteId(context.memberId)
      ? context.memberId
      : undefined
  const revision =
    context?.groupId === groupId &&
    context?.eventId === eventId &&
    typeof context?.groupRevision === 'string'
      ? context.groupRevision
      : undefined
  const explanation = useCurrentExplanation(
    groupId,
    mode ?? 'Direct',
    memberId ?? '',
    !!(revision && mode && memberId),
  )
  const breakdownUrl =
    revision && mode && memberId ? currentBreakdownPath(groupId, mode, memberId) : undefined
  const back = context?.evidenceOrigin ?? breakdownUrl ?? groupUrl
  const detail = useGroup(groupId)
  const people = useMembers(groupId)
  const saved = useEvent(groupId, eventId)
  const accounting = useAccounting(groupId)
  const [confirm, setConfirm] = useState(false)
  const allowed = accounting.allowed
  useUpdateBlocker(confirm)
  const removal = useMutation({
    retry: false,
    mutationFn: () => groupApi(groupId).remove(String(eventId)),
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
  const event = saved.data
  const member = explanation.data?.member
  const line = explanation.data?.events.find((item) => String(item.eventId) === eventId)
  const missing = (error: unknown) => error instanceof ApiError && error.status === 404
  if (
    breakdownUrl &&
    (missing(saved.error) ||
      missing(explanation.error) ||
      (saved.isFetchedAfterMount &&
        event &&
        (String(event.id) !== eventId ||
          event.isAccountedFor ||
          event.groupRevision !== revision)) ||
      (explanation.isFetchedAfterMount &&
        explanation.data &&
        (explanation.data.groupRevision !== revision || !line || String(member?.id) !== memberId)))
  ) {
    return (
      <>
        <p role="alert">{t('eventBreakdown:stale')}</p>
        <Link className="gp-btn gp-secondary" to={back} replace>
          {t('eventBreakdown:refresh')}
        </Link>
      </>
    )
  }
  const error = detail.error || people.error || saved.error || (breakdownUrl && explanation.error)
  if (error)
    return (
      <>
        <p role="alert">
          {error instanceof ApiError && error.status === 404 ? t('gone') : errorMessage(error)}
        </p>
        <Link className="gp-btn gp-secondary" to={back}>
          {t('shell:back')}
        </Link>
        <Button variant="ghost" onClick={() => void refreshGroups()}>
          {t('shell:retry')}
        </Button>
      </>
    )
  const group = detail.data
  const currency = group?.currency
  if (
    !event ||
    !group ||
    !currency ||
    !people.data ||
    (breakdownUrl && (!line || !saved.isFetchedAfterMount || !explanation.isFetchedAfterMount))
  )
    return <Skeleton />
  const members = people.data.map((m) => ({
    id: String(m.id),
    name: !breakdownUrl && String(m.id) === String(group.myMembershipId) ? t('shell:you') : m.name,
  }))
  const checked = event.isAccountedFor
  const busy = accounting.isPending || removal.isPending
  return (
    <div className="event-page">
      <PageHeader
        title={event.title}
        back={back}
        onBack={breakdownUrl ? () => navigate(-1) : undefined}
      >
        <LanguageSwitcher />
      </PageHeader>
      <EventDetailContent
        event={event}
        rows={event.members}
        members={members}
        currency={currency}
        groupName={group.name}
        status={t(checked ? 'shell:accounted' : 'shell:active')}
        calculation={
          breakdownUrl &&
          line &&
          member && (
            <EventCalculation
              member={member.name}
              line={line}
              currency={currency}
              refund={Number(event.total) < 0}
            />
          )
        }
        controls={
          <>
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
                <Button
                  variant="ghost"
                  disabled={busy || !allowed}
                  onClick={() => setConfirm(true)}
                >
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
                disabled={busy || !allowed}
                onClick={() => accounting.change(event)}
              >
                {t(checked ? 'uncheck' : 'check')}
              </Button>
            )}
          </>
        }
      />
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
            disabled={busy || !allowed}
            onClick={() => {
              if (allowed && navigator.onLine && !busy) removal.mutate()
            }}
          >
            {t('confirm')}
          </Button>
        </div>
      </Dialog>
    </div>
  )
}
