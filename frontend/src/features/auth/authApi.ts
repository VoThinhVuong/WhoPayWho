export type Account = { id: number; name: string }

export class AccountError extends Error {}

async function request(action: string, options: RequestInit = {}) {
  const response = await fetch('/api/auth/' + action, {
    cache: 'no-store',
    ...options,
  })
  if (action === 'me' && response.status === 401) return null
  if (!response.ok) {
    const problem = await response.json().catch(() => null)
    const detail = response.status < 500 && problem?.detail
    throw new AccountError(
      typeof detail === 'string' ? detail : 'Account service unavailable. Try again.',
    )
  }
  return response.status === 204 ? null : response.json()
}

export function currentAccount(signal: AbortSignal): Promise<Account | null> {
  return request('me', { signal })
}

// A new cookie identity can invalidate a previous token. Fetch just before each POST.
async function post(action: string, credentials?: { username: string; password: string }) {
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
