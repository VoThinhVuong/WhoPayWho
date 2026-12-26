import type { components } from './contracts'

type Schema = components['schemas']
type Mode = NonNullable<Schema['SettlementMode']>

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly problem: (Schema['ProblemDetails'] & { code?: string; indices?: number[] }) | null,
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
  const headers = new Headers()
  if (method !== 'GET') {
    const { token } = await call<Schema['CsrfResponse']>('/api/auth/csrf', 'GET', undefined, signal)
    headers.set('X-CSRF-TOKEN', token)
    if (body) headers.set('Content-Type', 'application/json')
  }
  const response = await fetch(path, {
    method,
    signal,
    cache: 'no-store',
    headers,
    body: body && JSON.stringify(body),
  })
  if (!response.ok) {
    if (
      response.status === 401 &&
      (path.startsWith('/groups') || path === '/api/dashboard') &&
      !signal?.aborted
    )
      sessionEvents.dispatchEvent(new Event('expired'))
    const problem = await response.json().catch(() => null)
    throw new ApiError(response.status, problem)
  }
  return response.status === 204 ? undefined : await response.json()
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
    event: (event: number) =>
      call<Schema['EventDetailResponse']>(events + '/' + event, 'GET', undefined, signal),
    events: () => call<Schema['EventResponse'][]>(events, 'GET', undefined, signal),
    preview: (body: Schema['CreateEventRequest']) =>
      call<Schema['EventPreviewResponse']>(events + '/preview', 'POST', body, signal),
    save: (body: Schema['CreateEventRequest'], event?: number) =>
      event === undefined
        ? call<Schema['EventResponse']>(events, 'POST', body)
        : call<Schema['EventResponse']>(events + '/' + event, 'PUT', body),
    remove: (event: number) => call(events + '/' + event, 'DELETE'),
    account: (event: number | string, isAccountedFor: boolean) =>
      call<Schema['EventResponse']>(events + '/' + event + '/accounting', 'PATCH', {
        isAccountedFor,
      }),
    balances: () => call<Schema['BalanceResponse'][]>(root + '/balances', 'GET', undefined, signal),
    explanation: (member: number, mode: Mode) =>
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
