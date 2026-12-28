import type { components } from './contracts'
import { startUpdateBlocker } from '@/app/pwa/updateBlockers'

type Schema = components['schemas']
type Mode = NonNullable<Schema['SettlementMode']>

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly problem: (Schema['ProblemDetails'] & { code?: string; indices?: number[] }) | null,
    readonly write = false,
  ) {
    super(
      problem?.detail ||
        (status === 429
          ? 'Too many requests. Wait a minute before trying again.'
          : 'This request is unavailable for your account.'),
    )
  }
  get code() {
    return this.problem?.code
  }
  get indices() {
    return this.problem?.indices ?? []
  }
}

export const sessionEvents = new EventTarget()
let connectionRevision = 0
let serverWritesAllowed = true
let sessionRevision = 0

export function pauseServerWrites() {
  serverWritesAllowed = false
  connectionRevision++
}

export function resumeServerWrites() {
  serverWritesAllowed = true
}

export function canRefreshServerData() {
  return navigator.onLine && serverWritesAllowed
}

export function assertServerWritesAllowed(revision = connectionRevision) {
  if (!canRefreshServerData() || revision !== connectionRevision) throw new NetworkError()
  return connectionRevision
}

export function invalidateSessionRequests() {
  sessionRevision++
  connectionRevision++
}

export class NetworkError extends Error {
  constructor(readonly uncertain = false) {
    super('Could not complete the request')
  }
}

export function isUncertainWrite(error: unknown) {
  return (
    (error instanceof NetworkError && error.uncertain) ||
    error instanceof TypeError ||
    (error instanceof ApiError && (error.status === 408 || error.status >= 500))
  )
}

export function call<T = void>(
  path: string,
  method?: string,
  body?: object,
  signal?: AbortSignal,
): Promise<T>
export async function call(
  path: string,
  method = 'GET',
  body?: object,
  signal?: AbortSignal,
): Promise<unknown> {
  if (!navigator.onLine) throw new NetworkError()
  const write = method !== 'GET' && !path.endsWith('/preview')
  const release = write ? startUpdateBlocker() : undefined
  try {
    return await request(path, method, body, signal, write)
  } finally {
    release?.()
  }
}

async function request(
  path: string,
  method: string,
  body: object | undefined,
  signal: AbortSignal | undefined,
  write: boolean,
) {
  const headers = new Headers()
  const session = sessionRevision
  if (method !== 'GET') {
    const revision = assertServerWritesAllowed()
    const { token } = await call<Schema['CsrfResponse']>('/api/auth/csrf', 'GET', undefined, signal)
    assertServerWritesAllowed(revision)
    headers.set('X-CSRF-TOKEN', token)
    if (body) headers.set('Content-Type', 'application/json')
  }
  if (!navigator.onLine) throw new NetworkError()
  let response: Response
  try {
    response = await fetch(path, {
      method,
      signal,
      cache: 'no-store',
      headers,
      body: body && JSON.stringify(body),
    })
  } catch (error) {
    if (signal?.aborted) throw error
    sessionEvents.dispatchEvent(new Event('network-failed'))
    throw new NetworkError(write)
  }
  if (!response.ok) {
    if (
      response.status === 401 &&
      (path.startsWith('/groups') || path === '/api/dashboard') &&
      session === sessionRevision &&
      !signal?.aborted
    )
      sessionEvents.dispatchEvent(new Event('expired'))
    const problem = await response.json().catch(() => null)
    throw new ApiError(response.status, problem, write)
  }
  try {
    return response.status === 204 ? undefined : await response.json()
  } catch (error) {
    if (signal?.aborted || (!write && !(error instanceof TypeError))) throw error
    sessionEvents.dispatchEvent(new Event('network-failed'))
    throw new NetworkError(write)
  }
}

export const dashboard = (signal?: AbortSignal) =>
  call<Schema['DashboardResponse']>('/api/dashboard', 'GET', undefined, signal)
export const groups = (signal?: AbortSignal) =>
  call<Schema['GroupResponse'][]>('/groups', 'GET', undefined, signal)
export const createGroup = (body: Schema['CreateGroupRequest']) =>
  call<Schema['GroupResponse']>('/groups', 'POST', body)

export function groupApi(id: number | string, signal?: AbortSignal) {
  const root = '/groups/' + encodeURIComponent(id)
  const events = root + '/events'
  return {
    changeRate: (code: string, body: Schema['RateChange']) =>
      call(root + '/currencies/' + encodeURIComponent(code), 'PUT', body),
    detail: () => call<Schema['GroupResponse']>(root, 'GET', undefined, signal),
    update: (body: Schema['UpdateGroupRequest']) =>
      call<Schema['GroupResponse']>(root, 'PATCH', body),
    addMembers: (names: string[]) =>
      call<Schema['MemberResponse'][]>(root + '/members/batch', 'POST', { names }),
    renameMember: (id: number | string, name: string) =>
      call<Schema['MemberResponse']>(root + '/members/' + id, 'PATCH', { name }),
    deletionPreview: () =>
      call<Schema['DeletionPreview']>(root + '/deletion-preview', 'GET', undefined, signal),
    deleteGroup: (confirmationName: string, reviewVersion: string) =>
      call(root, 'DELETE', { confirmationName, reviewVersion }),
    removeMember: (member: number | string) => call(root + '/members/' + member, 'DELETE'),
    members: () => call<Schema['MemberResponse'][]>(root + '/members', 'GET', undefined, signal),
    event: (event: string) =>
      call<Schema['EventDetailResponse']>(events + '/' + event, 'GET', undefined, signal),
    events: () => call<Schema['EventResponse'][]>(events, 'GET', undefined, signal),
    preview: (body: Schema['CreateEventRequest']) =>
      call<Schema['EventPreviewResponse']>(events + '/preview', 'POST', body, signal),
    save: (body: Schema['CreateEventRequest'], event?: string) =>
      event === undefined
        ? call<Schema['EventResponse']>(events, 'POST', body)
        : call<Schema['EventResponse']>(events + '/' + event, 'PUT', body),
    remove: (event: string) => call(events + '/' + event, 'DELETE'),
    account: (event: number | string, isAccountedFor: boolean) =>
      call<Schema['EventResponse']>(events + '/' + event + '/accounting', 'PATCH', {
        isAccountedFor,
      }),
    balances: () => call<Schema['BalanceResponse'][]>(root + '/balances', 'GET', undefined, signal),
    explanation: (member: string, mode: Mode) =>
      call<Schema['LiveExplanationResponse']>(
        root + '/members/' + member + '/explanation?mode=' + mode,
        'GET',
        undefined,
        signal,
      ),
    transfers: (mode: Mode) =>
      call<Schema['LiveSettlementResponse']>(
        root + '/settlements?mode=' + mode,
        'GET',
        undefined,
        signal,
      ),
    finalise: (body: Schema['FinaliseRequest']) =>
      call<Schema['SettlementSnapshot']>(root + '/settlements/finalise', 'POST', body),
    latest: () =>
      call<Schema['SettlementSnapshot'] | undefined>(
        root + '/settlements/latest',
        'GET',
        undefined,
        signal,
      ),
  }
}
