export function call<T = void>(path: string, method?: string, body?: object): Promise<T>
export async function call(path: string, method = 'GET', body?: object): Promise<unknown> {
  const headers = new Headers()
  if (method !== 'GET') {
    const { token } = await call<{ token: string }>('/api/auth/csrf')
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
    throw new Error(
      problem?.detail ||
        (response.status === 429
          ? 'Too many requests. Wait a minute before trying again.'
          : 'This invitation is unavailable for your account.'),
    )
  }
  return response.status === 204 ? undefined : await response.json()
}

export function message(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.'
}
