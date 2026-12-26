import { Dialog, Sheet } from '@/shared/dialog'
import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useParams, useSearchParams } from 'react-router'
import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { call, groupApi, isUncertainWrite } from '@/shared/api'
import { usePrivateReadsAllowed, useServerActionsAllowed } from '@/shared/connection'
import { useUpdateBlocker } from '@/app/pwa/updateBlockers'
import type { components } from '@/shared/contracts'
import { errorMessage } from '@/shared/i18n'
import { refreshGroups, useAccount, useBalances, useGroup, useMembers } from '@/shared/queries'
import { Avatar, Button, EmptyState, Money, PageHeader, Skeleton } from '@/shared/ui'
import { groupMemberLimit, MemberNames, useMemberNames } from './MemberNames'
import Invitation from './Invitation'

type Member = components['schemas']['MemberResponse']
type Claim = { id: Member['id']; active: boolean }
type MemberAction = { groupId: string; member: Member; close: () => void }

function AddMembers({
  groupId,
  members,
  close,
}: {
  groupId: string
  members: Member[]
  close: () => void
}) {
  const { t } = useTranslation('groups')
  const editor = useMemberNames(members.map((m) => m.name))
  const allowed = useServerActionsAllowed()
  useUpdateBlocker(true)
  const add = useMutation({
    mutationFn: groupApi(groupId).addMembers,
    onSuccess: async () => {
      await refreshGroups()
      close()
    },
    onError: (error) => {
      editor.reject(error)
      void refreshGroups()
    },
  })
  return (
    <Sheet open title={t('add')} onClose={close} busy={add.isPending}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!allowed || !navigator.onLine || add.isPending || isUncertainWrite(add.error)) return
          const names = editor.validate()
          if (names) add.mutate(names)
        }}
      >
        <fieldset className="gm-form" disabled={add.isPending}>
          <MemberNames editor={editor} />
          {add.error && !editor.conflicts.length && <p role="alert">{errorMessage(add.error)}</p>}
          <Button
            type="submit"
            busy={add.isPending}
            disabled={
              !allowed ||
              isUncertainWrite(add.error) ||
              editor.capacity === 0 ||
              editor.remaining < 0
            }
          >
            {t('add')}
          </Button>
        </fieldset>
      </form>
    </Sheet>
  )
}

const renameSchema = z.object({ name: z.string().trim().min(1) })
function Rename({ groupId, member, close }: MemberAction) {
  const { t } = useTranslation('groups')
  const allowed = useServerActionsAllowed()
  useUpdateBlocker(true)
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm({
    defaultValues: { name: member.name },
    resolver: zodResolver(renameSchema),
  })
  const rename = useMutation({
    mutationFn: (name: string) => groupApi(groupId).renameMember(member.id, name),
    onSuccess: async () => {
      await refreshGroups()
      close()
    },
    onError: () => {
      void refreshGroups()
    },
  })
  return (
    <Sheet open title={t('rename')} onClose={close} busy={rename.isPending}>
      <form
        className="gm-form"
        onSubmit={handleSubmit(({ name }) => {
          if (allowed && navigator.onLine && !rename.isPending && !isUncertainWrite(rename.error))
            rename.mutate(name)
        })}
      >
        <label>
          {t('displayName')}
          <input
            {...register('name')}
            disabled={rename.isPending}
            aria-invalid={Boolean(errors.name)}
          />
        </label>
        <p>{t('renameHint')}</p>
        {errors.name && <p role="alert">{t('required')}</p>}
        {rename.error && <p role="alert">{errorMessage(rename.error)}</p>}
        <Button
          type="submit"
          busy={rename.isPending}
          disabled={!allowed || isUncertainWrite(rename.error)}
        >
          {t('save')}
        </Button>
      </form>
    </Sheet>
  )
}

function Remove({ groupId, member, close }: MemberAction) {
  const { t } = useTranslation('groups')
  const allowed = useServerActionsAllowed()
  useUpdateBlocker(true)
  const remove = useMutation({
    mutationFn: () => groupApi(groupId).removeMember(member.id),
    onSuccess: async () => {
      await refreshGroups()
      close()
    },
    onError: () => {
      void refreshGroups()
    },
  })
  return (
    <Dialog
      open
      title={t('removeQuestion', { name: member.name })}
      onClose={close}
      busy={remove.isPending}
    >
      <div className="gm-form">
        <p>{t('removeHint')}</p>
        {remove.error && <p role="alert">{errorMessage(remove.error)}</p>}
        <Button
          variant="danger"
          busy={remove.isPending}
          disabled={!allowed || isUncertainWrite(remove.error)}
          onClick={() => {
            if (allowed && navigator.onLine && !remove.isPending && !isUncertainWrite(remove.error))
              remove.mutate()
          }}
        >
          {t('remove')}
        </Button>
      </div>
    </Dialog>
  )
}

export default function MembersPage() {
  const { groupId = '' } = useParams()
  return <Members key={groupId} groupId={groupId} />
}

function Members({ groupId }: { groupId: string }) {
  const { t } = useTranslation('groups')
  const [params, setParams] = useSearchParams()
  const [action, setAction] = useState<{ id: Member['id']; kind: 'rename' | 'remove' }>()
  const { data: account } = useAccount()
  const group = useGroup(groupId)
  const members = useMembers(groupId)
  const balances = useBalances(groupId)
  const creator = group.data?.isCreator
  const reads = usePrivateReadsAllowed()
  const allowed = useServerActionsAllowed()
  const claims = useQuery({
    queryKey: ['groups', account?.id, groupId, 'claims'],
    enabled: reads && !!account && !!creator,
    queryFn: ({ signal }) =>
      call<Claim[]>('/groups/' + encodeURIComponent(groupId) + '/claims', 'GET', undefined, signal),
  })
  const header = (
    <PageHeader title={t('members')} back={'/g/' + groupId}>
      <Button
        disabled={
          !allowed || (members.data !== undefined && members.data.length >= groupMemberLimit)
        }
        onClick={() => setParams({ add: '1' }, { replace: true })}
      >
        <Plus size={18} aria-hidden />
        {t('add')}
      </Button>
    </PageHeader>
  )
  const error = group.error || members.error || balances.error || (creator && claims.error)
  if (error && (!group.data || !members.data || !balances.data || (creator && !claims.data)))
    return (
      <>
        <PageHeader title={t('members')} back="/" />
        <EmptyState>
          <p role="alert">{errorMessage(error)}</p>
          <Button onClick={() => void refreshGroups()}>{t('retry')}</Button>
        </EmptyState>
      </>
    )
  if (!group.data || !members.data || !balances.data || (creator && !claims.data))
    return <Skeleton />
  const { currency, myMembershipId, name } = group.data
  const byMember = new Map(balances.data.map((row) => [row.memberId, Number(row.balance)]))
  const active = new Map(claims.data?.map((row) => [row.id, row.active]))
  const selected = members.data.find((m) => m.id === action?.id)
  const close = () => setAction(undefined)
  return (
    <>
      {header}
      <h2 className="gm-title">{name}</h2>
      {members.data.length >= groupMemberLimit && <p>{t('places', { count: 0 })}</p>}
      <ul className="gm-list">
        {members.data.map((member) => {
          const balance = byMember.get(member.id)
          const self = member.id === myMembershipId
          return (
            <li key={member.id} className="gm-person">
              <div className="gm-summary">
                <Avatar name={member.name} />
                <div>
                  <strong>{member.name}</strong>
                  <p>
                    {[
                      self && t('me'),
                      member.isCreator && t('creator'),
                      member.isPlaceholder && t('placeholder'),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                {currency && balance !== undefined && (
                  <div className="gm-total">
                    <p>{t(balance === 0 ? 'even' : balance > 0 ? 'receives' : 'pays')}</p>
                    <Money amount={Math.abs(balance)} currency={currency} />
                  </div>
                )}
              </div>
              {(member.canRename || member.canRemove || (creator && member.isPlaceholder)) && (
                <div className="gm-actions">
                  {member.canRename && (
                    <Button
                      variant="secondary"
                      onClick={() => setAction({ id: member.id, kind: 'rename' })}
                    >
                      {t('rename')}
                    </Button>
                  )}
                  {creator && member.isPlaceholder && active.has(member.id) && (
                    <Invitation
                      path={`/groups/${encodeURIComponent(groupId)}/claims/${member.id}`}
                      name={member.name}
                      active={!!active.get(member.id)}
                    />
                  )}
                  {member.canRemove && (
                    <Button
                      variant="ghost"
                      onClick={() => setAction({ id: member.id, kind: 'remove' })}
                    >
                      {t('remove')}
                    </Button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {params.get('add') === '1' && (
        <AddMembers
          groupId={groupId}
          members={members.data}
          close={() => setParams({}, { replace: true })}
        />
      )}
      {selected?.canRename && action?.kind === 'rename' && (
        <Rename groupId={groupId} member={selected} close={close} />
      )}
      {selected?.canRemove && action?.kind === 'remove' && (
        <Remove groupId={groupId} member={selected} close={close} />
      )}
    </>
  )
}
