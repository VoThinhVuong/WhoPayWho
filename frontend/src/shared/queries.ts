import { QueryClient, useQuery } from '@tanstack/react-query'
import {
  ApiError,
  call,
  canRefreshServerData,
  dashboard,
  groupApi,
  groups,
  invalidateSessionRequests,
  sessionEvents,
} from './api'
import type { components } from './contracts'
import { usePrivateReadsAllowed } from './connection'

export type Session = { id: number; name: string; kind: 'Guest' | 'Registered' }
type Id = number | string
const sessionKey = ['session'] as const

sessionEvents.addEventListener('expired', () => setSession(null))

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      staleTime: 15000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      networkMode: 'always',
    },
    mutations: { retry: false, networkMode: 'always' },
  },
})

export function clearSession() {
  queryClient.clear()
}
export function setSession(account: Session | null) {
  void queryClient.cancelQueries()
  clearPrivateData()
  queryClient.setQueryData(sessionKey, account)
}

function privateQuery(query: { queryKey: readonly unknown[] }) {
  return query.queryKey[0] === 'groups' || query.queryKey[0] === 'event-preview'
}

function clearPrivateData() {
  invalidateSessionRequests()
  queryClient.removeQueries({ predicate: privateQuery })
  queryClient.getMutationCache().clear()
}

function accountOptions() {
  return {
    queryKey: sessionKey,
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      let account: Session | null
      try {
        account = await call<Session>('/api/auth/me', 'GET', undefined, signal)
      } catch (error) {
        if (!(error instanceof ApiError && error.status === 401)) throw error
        account = null
      }
      const previous = queryClient.getQueryData<Session | null>(sessionKey)
      if (!signal.aborted && previous?.id !== account?.id) {
        await queryClient.cancelQueries({ predicate: privateQuery })
        if (!signal.aborted) clearPrivateData()
      }
      return account
    },
  }
}

export function useAccount() {
  const enabled = usePrivateReadsAllowed()
  return useQuery({ ...accountOptions(), enabled, refetchOnMount: false, staleTime: Infinity })
}

export function verifyAccount() {
  return queryClient.fetchQuery({ ...accountOptions(), staleTime: 0 })
}

export async function verifyGroup(account: Session, groupId: string) {
  await queryClient.fetchQuery({
    queryKey: ['groups', account.id, groupId, 'detail'],
    queryFn: ({ signal }) => groupApi(groupId, signal).detail(),
    staleTime: 0,
  })
}

export async function refreshGroups() {
  await queryClient.invalidateQueries({
    queryKey: ['groups'],
    refetchType: canRefreshServerData() ? 'active' : 'none',
  })
}

export function evictGroup(id: Id) {
  const filters = {
    predicate: (q) => privateQuery(q) && q.queryKey[2] === String(id),
  } satisfies Parameters<typeof queryClient.removeQueries>[0]
  void queryClient.cancelQueries(filters)
  queryClient.removeQueries(filters)
}

function usePrivate<T>(
  key: string[],
  load: (signal: AbortSignal) => Promise<T>,
  enabled = true,
  fresh = false,
  staleTime?: number,
) {
  const { data: account } = useAccount()
  const allowed = usePrivateReadsAllowed()
  return useQuery({
    queryKey: ['groups', account?.id, ...key],
    enabled: !!account && enabled && allowed,
    refetchOnMount: fresh ? 'always' : true,
    ...(staleTime !== undefined && { staleTime }),
    queryFn: ({ signal }) => load(signal),
  })
}
export function useGroups(enabled = true) {
  return usePrivate(['list'], groups, enabled)
}
export function useDashboard() {
  return usePrivate(['dashboard'], dashboard)
}
export function useGroup(id: Id, enabled = true) {
  return usePrivate([String(id), 'detail'], (s) => groupApi(id, s).detail(), enabled)
}
export function useMembers(id: Id, fresh = false) {
  return usePrivate([String(id), 'members'], (s) => groupApi(id, s).members(), true, fresh)
}
export function useBalances(id: Id) {
  return usePrivate([String(id), 'balances'], (s) => groupApi(id, s).balances())
}
export function useEvents(id: Id) {
  return usePrivate([String(id), 'events'], (s) => groupApi(id, s).events())
}
export function useEvent(id: string, eventId: string) {
  return usePrivate(
    [id, 'events', eventId],
    (s) => groupApi(id, s).event(Number(eventId)),
    !!eventId,
    true,
  )
}

export function useSettlement(groupId: string, mode: 'Direct' | 'Simplified', enabled = true) {
  return usePrivate(
    [groupId, 'settlements', 'preview', mode],
    (signal) => groupApi(groupId, signal).transfers(mode),
    enabled,
    true,
    0,
  )
}

export function useCurrentExplanation(
  groupId: string,
  mode: 'Direct' | 'Simplified',
  memberId: string,
  enabled = true,
) {
  return usePrivate(
    [groupId, 'breakdown', 'current', mode, memberId],
    (signal) => groupApi(groupId, signal).explanation(Number(memberId), mode),
    enabled,
    true,
    0,
  )
}

function latestSettlementKey(groupId: string) {
  return [groupId, 'settlements', 'latest']
}

export function useLatestSettlement(groupId: string, enabled = true) {
  return usePrivate(
    latestSettlementKey(groupId),
    async (signal) => (await groupApi(groupId, signal).latest()) ?? null,
    enabled,
    true,
    0,
  )
}

export function setLatestSettlement(
  groupId: string,
  snapshot: components['schemas']['SettlementSnapshot'],
  accountId: number,
) {
  const account = queryClient.getQueryData<Session | null>(sessionKey)
  if (account?.id !== accountId) return false
  queryClient.setQueryData(['groups', accountId, ...latestSettlementKey(groupId)], snapshot)
  return true
}
