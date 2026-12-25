export type Account = { id: number; name: string; kind: 'Guest' | 'Registered' }

export class AccountError extends Error {}

async function request(action: string, options: RequestInit = {}) {
  const response = await fetch('/api/auth/' + action, {
    cache: 'no-store',
    ...options,
  })
  if (action === 'me' && response.status === 401) return null
  if (!response.ok) {
    if (action === 'login' && response.status === 401) throw new AccountError('credentials')
    if (['register', 'upgrade'].includes(action) && response.status === 409)
      throw new AccountError('taken')
    if (response.status === 400)
      throw new AccountError(action === 'guest' ? 'invalidGuest' : 'invalid')
    throw new AccountError('failure')
  }
  return response.status === 204 ? null : response.json()
}

export function currentAccount(signal: AbortSignal): Promise<Account | null> {
  return request('me', { signal })
}

// A new cookie identity can invalidate a previous token. Fetch just before each POST.
export async function post(
  action: string,
  credentials?: { username: string; password: string } | { name: string },
) {
  const { token } = await request('csrf')
  return request(action, {
    method: 'POST',
    headers: {
      'X-CSRF-TOKEN': token,
      ...(credentials && { 'Content-Type': 'application/json' }),
    },
    body: JSON.stringify(credentials),
  })
}

export function authenticate(
  username: string,
  password: string,
  register: boolean,
): Promise<Account> {
  return post(register ? 'register' : 'login', { username, password })
}

export async function signOut() {
  await post('logout')
}

export function googleStatus(signal: AbortSignal): Promise<{ enabled: boolean }> {
  return request('google', { signal })
}

export async function beginGoogle(link: boolean, returnUrl: string) {
  const { token } = await request('csrf')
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
