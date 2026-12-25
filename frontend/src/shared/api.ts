import type { components } from './contracts'

type Schema = components['schemas']
type Mode = NonNullable<Schema['SettlementMode']>

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly problem: Schema['ProblemDetails'] | null,
  ) {
    super(
      problem?.detail ||
        (status === 429
          ? 'Too many requests. Wait a minute before trying again.'
          : 'This request is unavailable for your account.'),
    )
  }
}
const changes = new EventTarget()

// A mounted view can subscribe to fresh server data without caching private responses.
export function observe<T>(
  load: () => Promise<T>,
  receive: (value: T) => void,
  fail: (error: unknown) => void,
) {
  let generation = 0
  async function refresh() {
    const request = ++generation
    try {
      const result = await load()
      if (request === generation) receive(result)
    } catch (error) {
      if (request === generation) fail(error)
    }
  }
  changes.addEventListener('change', refresh)
  void refresh()
  return () => {
    generation++
    changes.removeEventListener('change', refresh)
  }
}

export function call<T = void>(path: string, method?: string, body?: object): Promise<T>
export async function call(path: string, method = 'GET', body?: object): Promise<unknown> {
  const headers = new Headers()
  if (method !== 'GET') {
    const { token } = await call<Schema['CsrfResponse']>('/api/auth/csrf')
    headers.set('X-CSRF-TOKEN', token)
    if (body) headers.set('Content-Type', 'application/json')
  }
  const response = await fetch(path, {
    method,
    cache: 'no-store',
    headers,
    body: body && JSON.stringify(body),
  })
  if (!response.ok) {
    const problem = await response.json().catch(() => null)
    throw new ApiError(response.status, problem)
  }
  if (method !== 'GET' && !path.endsWith('/events/preview'))
    changes.dispatchEvent(new Event('change'))
  return response.status === 204 ? undefined : await response.json()
}

export function message(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.'
}

export const dashboard = () => call<Schema['DashboardResponse']>('/api/dashboard')
export const groups = () => call<Schema['GroupResponse'][]>('/groups')
export const createGroup = (body: Schema['CreateGroupRequest']) =>
  call<Schema['GroupResponse']>('/groups', 'POST', body)

export function groupApi(id: number | string) {
  const root = '/groups/' + encodeURIComponent(id)
  const events = root + '/events'
  return {
    detail: () => call<Schema['GroupResponse']>(root),
    update: (body: Schema['UpdateGroupRequest']) =>
      call<Schema['GroupResponse']>(root, 'PATCH', body),
    removeMember: (member: number) => call(root + '/members/' + member, 'DELETE'),
    members: () => call<Schema['MemberResponse'][]>(root + '/members'),
    event: (event: number) => call<Schema['EventResponse']>(events + '/' + event),
    events: () => call<Schema['EventResponse'][]>(events),
    preview: (body: Schema['CreateEventRequest']) =>
      call<Schema['EventPreviewResponse']>(events + '/preview', 'POST', body),
    save: (body: Schema['CreateEventRequest'], event?: number) =>
      event === undefined
        ? call<Schema['EventResponse']>(events, 'POST', body)
        : call<Schema['EventResponse']>(events + '/' + event, 'PUT', body),
    remove: (event: number) => call(events + '/' + event, 'DELETE'),
    account: (event: number, isAccountedFor: boolean) =>
      call<Schema['EventResponse']>(events + '/' + event + '/accounting', 'PATCH', {
        isAccountedFor,
      }),
    balances: () => call<Schema['BalanceResponse'][]>(root + '/balances'),
    explanation: (member: number, mode: Mode) =>
      call<Schema['ExplanationResponse']>(
        root + '/members/' + member + '/explanation?mode=' + mode,
      ),
    transfers: (mode: Mode) =>
      call<Schema['SettlementResponse']>(root + '/settlements?mode=' + mode),
    finalise: (body: Schema['FinaliseRequest']) =>
      call<Schema['SettlementSnapshot']>(root + '/settlements/finalise', 'POST', body),
    latest: () => call<Schema['SettlementSnapshot'] | undefined>(root + '/settlements/latest'),
  }
}
