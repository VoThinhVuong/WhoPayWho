import { useRef } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { useMutation } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import { ApiError, groupApi } from '@/shared/api'
import { errorMessage } from '@/shared/i18n'
import { refreshGroups, useEvent, useMembers, useGroup } from '@/shared/queries'
import { Button, PageHeader, Skeleton } from '@/shared/ui'
import LanguageSwitcher from '@/shared/LanguageSwitcher'
import { EventBasics } from './components/EventBasics'
import { PayerEditor } from './components/PayerEditor'
import { SplitEditor } from './components/SplitEditor'
import { EventPreview } from './components/EventPreview'
import { eventSchema, type Member, type Schema, type EventForm } from './eventSchema'
import { initialForm, eventRequest } from './eventMapper'
import { useEventPreview } from './useEventPreview'
import './eventTranslations'
import './events.css'

type Mode = 'new' | 'edit' | 'duplicate'
export default function EventEditorPage({ mode }: { mode: Mode }) {
  const { groupId = '', eventId = '' } = useParams()
  const group = useGroup(groupId)
  const people = useMembers(groupId, true)
  const source = useEvent(groupId, eventId)
  const { t } = useTranslation('events')
  const back = '/g/' + groupId
  const error = group.error || people.error || source.error
  if (error && (!people.data || !group.data || (eventId && !source.data)))
    return (
      <>
        <p role="alert">{errorMessage(error)}</p>
        <Link to={back}>{t('shell:back')}</Link>
      </>
    )
  // Seed defaults from current membership and saved inputs only once per route.
  if (
    !group.data?.currency ||
    !people.data ||
    !people.isFetchedAfterMount ||
    (eventId && (!source.data || !source.isFetchedAfterMount))
  )
    return <Skeleton />
  const locked = mode === 'edit' && source.data?.isAccountedFor
  return (
    <div className="event-page">
      <PageHeader title={t(mode)} back={back}>
        <LanguageSwitcher />
      </PageHeader>
      <h2 className="event-group">{group.data.name}</h2>
      {error && <p role="alert">{errorMessage(error)}</p>}
      {locked && <p role="alert">{t('locked')}</p>}
      <Editor
        key={mode + eventId}
        group={groupId}
        mode={mode}
        source={source.data}
        blocked={!!locked || !!error}
        members={people.data.map((m) => ({ id: Number(m.id), name: m.name }))}
        me={Number(group.data.myMembershipId)}
        currency={group.data.currency}
      />
    </div>
  )
}

type Props = {
  group: string
  mode: Mode
  source?: Schema['EventResponse']
  blocked: boolean
  members: Member[]
  me: number
  currency: string
}
function Editor({ group, mode, source, blocked, members, me, currency }: Props) {
  const { t } = useTranslation('events')
  const navigate = useNavigate()
  const back = '/g/' + group
  const form = useForm<EventForm>({
    defaultValues: initialForm(
      me,
      members.map((m) => m.id),
      source,
      mode === 'duplicate',
    ),
  })
  const values = useWatch({ control: form.control }) as EventForm
  const props = { form, values, members, me, currency }
  const parsed = eventSchema(currency, members).safeParse(values)
  const body = parsed.success && !blocked ? eventRequest(parsed.data, currency) : undefined
  const preview = useEventPreview(group, body)
  const submitting = useRef(false)
  const save = useMutation({
    retry: false,
    mutationFn: (request: Schema['CreateEventRequest']) =>
      groupApi(group).save(request, mode === 'edit' ? Number(source?.id) : undefined),
    onSuccess: () => navigate(back, { replace: true }),
    onSettled: async () => {
      await refreshGroups()
      submitting.current = false
    },
  })
  const ready = !!body && preview.isSuccess && preview.fetchStatus === 'idle' && !save.isPending
  const currentSave = JSON.stringify(save.variables) === JSON.stringify(body)
  const uncertain =
    save.error &&
    (!(save.error instanceof ApiError) || save.error.status >= 500 || save.error.status === 408)
  const error = preview.error || (currentSave ? save.error : null)
  const issues =
    error instanceof ApiError
      ? (error.problem as Partial<Schema['EventValidationProblem']> | null)?.issues
      : null
  const name = (id: unknown) => members.find((m) => m.id === Number(id))?.name
  function message(code: string, who?: string) {
    return (
      (who ? who + ' · ' : '') +
      t(code, { currency, places: currency === 'VND' ? 0 : 2, defaultValue: errorMessage(error) })
    )
  }
  const errors =
    parsed.error?.issues.map(({ message: code, path: [field, i] }) => {
      const who =
        field === 'items'
          ? t('item', { n: Number(i) + 1 })
          : field === 'payments'
            ? name(values.payments[Number(i)]?.memberId)
            : name(i)
      return message(code, who)
    }) ??
    issues?.map((issue) =>
      message(
        issue.code === 'required' && ['title', 'date', 'participants'].includes(issue.field)
          ? issue.field
          : issue.code,
        issue.itemIndex != null
          ? t('item', {
              n: values.items.flatMap((item, index) => item.memberIds.map(() => index + 1))[
                Number(issue.itemIndex)
              ],
            })
          : name(issue.memberId),
      ),
    ) ??
    (error && !uncertain ? [errorMessage(error)] : [])
  return (
    <form
      noValidate
      className="event-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (!ready || !body || submitting.current || !navigator.onLine) return
        submitting.current = true
        save.mutate(body)
      }}
    >
      <fieldset className="event-fields" disabled={save.isPending}>
        <EventBasics {...props} />
        <PayerEditor {...props} />
        <div className="event-card">
          <SplitEditor {...props} />
        </div>
      </fieldset>
      <aside aria-live="polite">
        {errors.length > 0 && (
          <div role="alert">
            {[...new Set(errors)].map((e) => (
              <p key={e}>{e}</p>
            ))}
          </div>
        )}
        {uncertain && (
          <p role="alert">
            {t('uncertain')} <Link to={back}>{t('shell:back')}</Link>
          </p>
        )}
        {preview.isError && (
          <Button variant="secondary" onClick={() => void preview.refetch()}>
            {t('shell:retry')}
          </Button>
        )}
        {body && preview.isPending && <p role="status">{t('pending')}</p>}
        {body && preview.isSuccess && !preview.isFetching && (
          <EventPreview
            event={body}
            rows={preview.data.members}
            members={members.map((m) => (m.id === me ? { ...m, name: t('shell:you') } : m))}
            currency={currency}
          />
        )}
      </aside>
      <div className="event-submit">
        <Button
          variant="ghost"
          disabled={save.isPending}
          onClick={() => navigate(back, { replace: true })}
        >
          {t('cancel')}
        </Button>
        <Button type="submit" busy={save.isPending} disabled={!ready || !navigator.onLine}>
          {t('save')}
        </Button>
      </div>
    </form>
  )
}
