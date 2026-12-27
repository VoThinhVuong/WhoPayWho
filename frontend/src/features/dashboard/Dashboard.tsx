import { Sheet } from '@/shared/dialog'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link, useNavigate } from 'react-router'
import { useTranslation } from 'react-i18next'
import { ArrowDownLeft, ArrowUpRight, ChevronRight, Plus, UsersRound } from 'lucide-react'
import { createGroup, isUncertainWrite } from '@/shared/api'
import { useServerActionsAllowed } from '@/shared/connection'
import { useUpdateBlocker } from '@/app/pwa/updateBlockers'
import { errorMessage } from '@/shared/i18n'
import { refreshGroups, useAccount, useDashboard, useGroups } from '@/shared/queries'
import { AmountCard, Avatar, Button, EmptyState, Money, PageHeader, Skeleton } from '@/shared/ui'
import { MemberNames, useMemberNames } from '../members/MemberNames'
import './dashboard.css'

const formSchema = z.object({
  name: z.string().trim().min(1),
  currency: z.enum(['VND', 'USD']),
})

function CreateGroup({ creator, close }: { creator: string; close: () => void }) {
  const { t } = useTranslation('groups')
  const navigate = useNavigate()
  const editor = useMemberNames([creator], true)
  const [error, setError] = useState<unknown>()
  const allowed = useServerActionsAllowed() && !isUncertainWrite(error)
  useUpdateBlocker(true)
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: { name: '', currency: 'VND' },
  })

  const submit = handleSubmit(async (values) => {
    if (!allowed || !navigator.onLine) return
    setError(undefined)
    const memberNames = editor.validate()
    if (!memberNames) return
    try {
      const group = await createGroup({ ...values, memberNames })
      void refreshGroups()
      navigate('/g/' + group.id)
    } catch (err) {
      editor.reject(err)
      setError(err)
    }
  })

  return (
    <Sheet open onClose={close} title={t('create')} busy={isSubmitting}>
      <form onSubmit={submit}>
        <fieldset className="gm-form" disabled={isSubmitting}>
          <label>
            {t('groupName')}
            <input
              {...register('name')}
              autoComplete="off"
              placeholder={t('example')}
              aria-invalid={Boolean(errors.name)}
            />
          </label>
          {errors.name && <p role="alert">{t('required')}</p>}
          <label>
            {t('currency')}
            <select {...register('currency')}>
              <option value="VND">VND (₫)</option>
              <option value="USD">USD ($)</option>
            </select>
          </label>
          <MemberNames editor={editor} />
          {!!error && !editor.conflicts.length && <p role="alert">{errorMessage(error)}</p>}
          <Button busy={isSubmitting} type="submit" disabled={!allowed || editor.remaining < 0}>
            {t('create')}
          </Button>
        </fieldset>
      </form>
    </Sheet>
  )
}

export default function Dashboard() {
  const { t } = useTranslation('groups')
  const [creating, setCreating] = useState(false)
  const allowed = useServerActionsAllowed()
  const { data: account } = useAccount()
  const dashboard = useDashboard()
  const pending = dashboard.data?.groupsPendingReview ?? []
  const metadata = useGroups(pending.length > 0)
  const error = dashboard.error || (pending.length > 0 && metadata.error)
  if (error && !dashboard.data)
    return (
      <EmptyState>
        <p role="alert">{errorMessage(error)}</p>
        <Button onClick={() => void refreshGroups()}>{t('retry')}</Button>
      </EmptyState>
    )
  if (!account || !dashboard.data || (pending.length && !metadata.data)) return <Skeleton />

  const { groups, totals } = dashboard.data
  const rows = [...groups, ...(metadata.data ?? []).filter((g) => pending.includes(g.id))].sort(
    (a, b) => String(b.id).localeCompare(String(a.id)),
  )
  const names = new Set<string>()
  const repeated = new Set<string>()
  for (const row of rows) {
    if (names.has(row.name)) repeated.add(row.name)
    names.add(row.name)
  }

  return (
    <>
      <PageHeader title="WhoPayWho">
        <Link to="/account" aria-label={t('account')}>
          <Avatar name={account.name} />
        </Link>
      </PageHeader>
      {totals.length > 0 && (
        <section className="gd-summary" aria-label={t('dashboard')}>
          <AmountCard label={t('owed')}>
            <ArrowDownLeft aria-hidden size={20} />
            {totals.map((row) => (
              <div key={row.currency}>
                <Money amount={row.owedToMe} currency={row.currency} />
              </div>
            ))}
          </AmountCard>
          <AmountCard label={t('owe')}>
            <ArrowUpRight aria-hidden size={20} />
            {totals.map((row) => (
              <div key={row.currency}>
                <Money amount={row.iOwe} currency={row.currency} />
              </div>
            ))}
          </AmountCard>
        </section>
      )}
      <div className="gd-heading">
        <h2>{t('title')}</h2>
        <Button disabled={!allowed} onClick={() => setCreating(true)}>
          <Plus size={18} aria-hidden />
          {t('create')}
        </Button>
      </div>
      {rows.length === 0 ? (
        <EmptyState>
          <UsersRound aria-hidden size={38} />
          <h3>{t('empty')}</h3>
          <p>{t('intro')}</p>
        </EmptyState>
      ) : (
        <ul className="gd-groups">
          {rows.map((row) => {
            const name = (
              <strong>
                {row.name}
                {repeated.has(row.name) && ' #' + row.id}
              </strong>
            )
            if (!('balance' in row))
              return (
                <li className="gd-row" key={row.id}>
                  <div>
                    {name}
                    <p>{t('pending')}</p>
                  </div>
                  {row.isCreator && <Link to={`/g/${row.id}/settings`}>{t('manage')}</Link>}
                </li>
              )
            const balance = Number(row.balance)
            const balanceLabel =
              balance > 0
                ? 'owed'
                : balance < 0
                  ? 'owe'
                  : Number(row.uncheckedEventCount) > 0
                    ? 'zero'
                    : 'settled'
            return (
              <li key={row.id}>
                <Link className="gd-row" to={'/g/' + row.id}>
                  <Avatar name={row.name} />
                  <div className="gd-name">
                    {name}
                    <p>
                      {row.currency}
                      {row.isCreator && ' · ' + t('creator')}
                    </p>
                    <p>
                      {t('count', { count: Number(row.memberCount) })} ·{' '}
                      {t('event', { count: Number(row.uncheckedEventCount) })}
                    </p>
                  </div>
                  <div className="gd-balance">
                    <span>{t(balanceLabel)}</span>
                    {balance !== 0 && (
                      <strong>
                        <Money amount={Math.abs(balance)} currency={row.currency} />
                      </strong>
                    )}
                  </div>
                  <ChevronRight aria-hidden size={18} />
                </Link>
              </li>
            )
          })}
        </ul>
      )}
      {creating && <CreateGroup creator={account.name} close={() => setCreating(false)} />}
    </>
  )
}
