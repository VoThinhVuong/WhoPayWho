import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { components } from '@/shared/contracts'
import { groupApi } from '@/shared/api'
import { Dialog } from '@/shared/dialog'
import { Button } from '@/shared/ui'
import { errorMessage } from '@/shared/i18n'
import { refreshGroups } from '@/shared/queries'
import { useServerActionsAllowed } from '@/shared/connection'
import { useUpdateBlocker } from '@/app/pwa/updateBlockers'
import './editor.css'

type EventRow = components['schemas']['EventResponse']

export function useAccounting(groupId: string) {
  const { t } = useTranslation('shell')
  const [reopen, setReopen] = useState<EventRow>()
  const allowed = useServerActionsAllowed()
  useUpdateBlocker(!!reopen)
  const { mutate, isPending } = useMutation({
    mutationFn: (event: EventRow) => groupApi(groupId).account(event.id, !event.isAccountedFor),
    onSuccess: () => {
      toast.success(t('updated'), { id: 'balances' })
    },
    onError: (err) => {
      toast.error(errorMessage(err))
    },
    onSettled: async () => {
      setReopen(undefined)
      await refreshGroups()
    },
  })
  return {
    isPending,
    allowed,
    change: (row: EventRow) => {
      if (!allowed || !navigator.onLine || isPending) return
      if (row.isAccountedFor) setReopen(row)
      else mutate(row)
    },
    dialog: (
      <Dialog
        open={!!reopen}
        title={t('reopen')}
        onClose={() => setReopen(undefined)}
        busy={isPending}
      >
        <p>{t('warning', { title: reopen?.title })}</p>
        <div className="ev-confirm-actions">
          <Button variant="secondary" disabled={isPending} onClick={() => setReopen(undefined)}>
            {t('cancel')}
          </Button>
          <Button
            busy={isPending}
            disabled={!allowed}
            onClick={() => {
              if (allowed && navigator.onLine && !isPending && reopen) mutate(reopen)
            }}
          >
            {t('confirm')}
          </Button>
        </div>
      </Dialog>
    ),
  }
}
