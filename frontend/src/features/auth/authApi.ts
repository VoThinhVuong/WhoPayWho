import { assertServerWritesAllowed, NetworkError, sessionEvents } from '@/shared/api'

export type Account = { id: string; name: string; kind: 'Guest' | 'Registered'; needsEmail?: boolean }

export class AccountError extends Error {}

function connectionFailure(write: boolean) {
  sessionEvents.dispatchEvent(new Event('network-failed'))
  return new NetworkError(write)
}

async function request(action: string, options: RequestInit = {}) {
  const write = options.method === 'POST'
  if (!navigator.onLine) throw new NetworkError()
  let response: Response
  try {
    response = await fetch('/api/auth/' + action, {
      cache: 'no-store',
      ...options,
    })
  } catch (error) {
    if (options.signal?.aborted) throw error
    throw connectionFailure(write)
  }
  if (action === 'me' && response.status === 401) return null
  if (!response.ok) {
    if (write && (response.status === 408 || response.status >= 500)) {
      throw connectionFailure(true)
    }
    if (action === 'login' && response.status === 401) throw new AccountError('credentials')
    if (['register', 'upgrade'].includes(action) && response.status === 409)
      throw new AccountError('taken')
    if (response.status === 400)
      throw new AccountError(action === 'guest' ? 'invalidGuest' : 'invalid')
    throw new AccountError('failure')
  }
  try {
    return response.status === 204 ? null : await response.json()
  } catch (error) {
    if (options.signal?.aborted || (!write && !(error instanceof TypeError))) throw error
    throw connectionFailure(write)
  }
}

export function currentAccount(signal: AbortSignal): Promise<Account | null> {
  return request('me', { signal })
}

// A new cookie identity can invalidate a previous token. Fetch just before each POST.
export async function post(
  action: string,
  credentials?: Record<string, string>,
) {
  const revision = assertServerWritesAllowed()
  const { token } = await request('csrf')
  assertServerWritesAllowed(revision)
  const result = await request(action, {
    method: 'POST',
    headers: {
      'X-CSRF-TOKEN': token,
      ...(credentials && { 'Content-Type': 'application/json' }),
    },
    body: JSON.stringify(credentials),
  })
  try {
    assertServerWritesAllowed(revision)
  } catch {
    throw connectionFailure(true)
  }
  return result
}

export function authenticate(
  username: string,
  password: string,
  register: boolean,
  verification?: { email: string; code: string },
): Promise<Account> {
  return post(register ? 'register' : 'login', { username, password, ...verification })
}

export async function signOut() {
  await post('logout')
}

export function googleStatus(signal: AbortSignal): Promise<{ enabled: boolean }> {
  return request('google', { signal })
}

export async function beginGoogle(link: boolean, returnUrl: string) {
  const revision = assertServerWritesAllowed()
  const { token } = await request('csrf')
  assertServerWritesAllowed(revision)
  const form = document.createElement('form')
  form.method = 'post'
  form.action = link ? '/api/auth/google/link' : '/api/auth/google'
  for (const [name, value] of Object.entries({
    __RequestVerificationToken: String(token),
    returnUrl,
  })) {
    const input = document.createElement('input')
    input.type = 'hidden'
    input.name = name
    input.value = value
    form.append(input)
  }
  document.body.append(form)
  form.submit()
  form.remove()
}
