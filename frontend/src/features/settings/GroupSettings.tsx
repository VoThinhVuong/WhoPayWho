import { Dialog } from '@/shared/dialog'
import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { LockKeyhole, Trash2 } from 'lucide-react'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { ApiError, groupApi, isUncertainWrite } from '@/shared/api'
import { useConnection, useServerActionsAllowed } from '@/shared/connection'
import { useUpdateBlocker } from '@/app/pwa/updateBlockers'
import { errorMessage } from '@/shared/i18n'
import { evictGroup, refreshGroups, useGroup } from '@/shared/queries'
import { Button, PageHeader, Skeleton } from '@/shared/ui'

const editSchema = z.object({
  name: z.string().trim().min(1),
  currency: z.enum(['USD', 'VND']),
})

function Details({
  id,
  name,
  currency,
  locked,
}: {
  id: string
  name: string
  currency: string
  locked: boolean
}) {
  const { t } = useTranslation('settings')
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<z.infer<typeof editSchema>>({
    resolver: zodResolver(editSchema),
    values: { name, currency: currency === 'USD' ? 'USD' : 'VND' },
    resetOptions: { keepDirtyValues: true },
  })
  const allowed = useServerActionsAllowed()
  useUpdateBlocker(isDirty)
  const save = useMutation({
    mutationFn: (form: z.infer<typeof editSchema>) =>
      groupApi(id).update({
        name: form.name,
        ...(!locked && { currency: form.currency }),
      }),
    onSuccess: async (group) => {
      reset({ name: group.name, currency: group.currency === 'USD' ? 'USD' : 'VND' })
      await refreshGroups()
      toast.success(t('saved'))
    },
    onError: (error) => {
      if (error instanceof ApiError && error.code === 'currency_locked') void refreshGroups()
    },
  })

  return (
    <form
      className="grid gap-4"
      noValidate
      onSubmit={handleSubmit((form) => {
        if (allowed && navigator.onLine && !save.isPending && !isUncertainWrite(save.error))
          save.mutate(form)
      })}
    >
      <label className="grid gap-1 font-bold">
        {t('name')}
        <input
          className="min-h-11 w-full rounded-xl border-2 bg-white px-3 font-normal"
          autoComplete="off"
          {...register('name')}
          disabled={save.isPending}
          aria-invalid={!!errors.name}
        />
      </label>
      {errors.name && <p role="alert">{t('nameRequired')}</p>}
      <label className="grid gap-1 font-bold">
        {t('currency')}
        <select
          className="min-h-11 rounded-xl border-2 bg-white px-3 disabled:bg-slate-100"
          {...register('currency')}
          disabled={locked || save.isPending}
          aria-describedby="currency-hint"
        >
          <option>VND</option>
          <option>USD</option>
        </select>
      </label>
      <p id="currency-hint" className="flex items-start gap-2 text-sm">
        {locked && <LockKeyhole size={18} className="shrink-0" aria-hidden />}
        {t(locked ? 'locked' : 'unlocked')}
      </p>
      {save.isError && <p role="alert">{errorMessage(save.error)}</p>}
      <Button
        type="submit"
        busy={save.isPending}
        disabled={!allowed || !isDirty || isUncertainWrite(save.error)}
      >
        {t('common:save')}
      </Button>
    </form>
  )
}

function DeleteGroup({ id }: { id: string }) {
  const navigate = useNavigate()
  const { t } = useTranslation('settings')
  const [open, setOpen] = useState(false)
  const [confirmation, setConfirmation] = useState('')
  const allowed = useServerActionsAllowed()
  const revision = useConnection()?.revision
  const [reviewRevision, setReviewRevision] = useState(revision)
  useUpdateBlocker(open)
  // Explicitly review on each opening. Background refreshes must never silently
  // replace a version or carry a typed name into a new confirmation.
  const preview = useMutation({ mutationFn: () => groupApi(id).deletionPreview() })
  const remove = useMutation({
    mutationFn: (version: string) => groupApi(id).deleteGroup(confirmation, version),
    onSuccess: () => {
      setOpen(false)
      evictGroup(id)
      void navigate('/', { replace: true })
      void refreshGroups()
      toast.success(t('deleted'))
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 404) void refreshGroups()
    },
  })
  const review = preview.data
  const stale =
    revision !== reviewRevision ||
    isUncertainWrite(remove.error) ||
    (remove.error instanceof ApiError && remove.error.status === 409)
  function begin() {
    if (!allowed || !navigator.onLine) return
    setReviewRevision(revision)
    setConfirmation('')
    remove.reset()
    setOpen(true)
    preview.mutate()
  }
  return (
    <section className="mt-7 grid gap-3 border-t-2 pt-5">
      <h2>{t('delete')}</h2>
      <p>{t('irreversible')}</p>
      <Button variant="danger" disabled={!allowed} onClick={begin}>
        <Trash2 size={18} aria-hidden />
        {t('delete')}
      </Button>
      <Dialog
        title={t('review')}
        open={open}
        onClose={() => setOpen(false)}
        busy={remove.isPending}
      >
        <div className="grid gap-4">
          {preview.isPending && <Skeleton />}
          {preview.error && <p role="alert">{errorMessage(preview.error)}</p>}
          {review && !stale && (
            <>
              <strong>{t('group', { name: review.name, id: review.groupId })}</strong>
              <ul className="list-disc pl-5">
                <li>{t('memberCount', { count: Number(review.memberCount) })}</li>
                <li>{t('eventCount', { count: Number(review.eventCount) })}</li>
                <li>{t('invitationCount', { count: Number(review.invitationCount) })}</li>
                {review.hasSnapshot && <li>{t('snapshot')}</li>}
                {Number(review.legacyRepaymentCount) > 0 && (
                  <li>{t('legacyCount', { count: Number(review.legacyRepaymentCount) })}</li>
                )}
              </ul>
              <p>{t('irreversible')}</p>
              <label className="grid gap-2">
                {t('confirmation')}
                <strong className="whitespace-pre-wrap">{review.name}</strong>
                <input
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  value={confirmation}
                  disabled={remove.isPending}
                  onChange={(e) => setConfirmation(e.currentTarget.value)}
                />
              </label>
            </>
          )}
          {remove.error && <p role="alert">{errorMessage(remove.error)}</p>}
          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="secondary" disabled={remove.isPending} onClick={() => setOpen(false)}>
              {t('common:cancel')}
            </Button>
            {stale || preview.isError ? (
              <Button disabled={!allowed} onClick={begin}>
                {t('refresh')}
              </Button>
            ) : (
              review && (
                <Button
                  variant="danger"
                  disabled={!allowed || confirmation !== review.name || preview.isPending}
                  busy={remove.isPending}
                  onClick={() => {
                    if (
                      allowed &&
                      navigator.onLine &&
                      !stale &&
                      !remove.isPending &&
                      !preview.isPending
                    )
                      remove.mutate(review.reviewVersion)
                  }}
                >
                  {t('delete')}
                </Button>
              )
            )}
          </div>
        </div>
      </Dialog>
    </section>
  )
}

export default function GroupSettings() {
  const { groupId = '' } = useParams()
  const { t } = useTranslation('settings')
  const { data: group } = useGroup(groupId)
  if (!group) return <Skeleton />
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title={t('title')} back={group.requiresReconciliation ? '/' : '/g/' + groupId} />
      <article className="rounded-3xl border-2 bg-[var(--panel)] p-5 shadow-[var(--shadow)]">
        <h2 className="mb-5">{t('group', { name: group.name, id: group.id })}</h2>
        {group.requiresReconciliation || !group.currency ? (
          <p>{t('pending')}</p>
        ) : (
          <Details
            id={groupId}
            key={groupId}
            name={group.name}
            currency={group.currency}
            locked={group.currencyLocked}
          />
        )}
        <DeleteGroup id={groupId} />
      </article>
    </div>
  )
}
