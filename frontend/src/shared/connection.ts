import { createContext, useContext, useSyncExternalStore } from 'react'

function subscribe(listener: () => void) {
  window.addEventListener('online', listener)
  window.addEventListener('offline', listener)
  return () => {
    window.removeEventListener('online', listener)
    window.removeEventListener('offline', listener)
  }
}

export function useBrowserOnline() {
  return useSyncExternalStore(subscribe, () => navigator.onLine)
}

export const ConnectionContext = createContext<{
  phase: 'ready' | 'offline' | 'verifying' | 'refreshing' | 'failed'
  revision: number
  privateHidden: boolean
  retry: () => void
} | null>(null)

export function useConnection() {
  return useContext(ConnectionContext)
}

export function useServerActionsAllowed() {
  const connection = useConnection()
  const online = useBrowserOnline()
  return online && (!connection || connection.phase === 'ready')
}

export function usePrivateReadsAllowed() {
  const connection = useConnection()
  const online = useBrowserOnline()
  return online && (!connection || ['ready', 'refreshing'].includes(connection.phase))
}

export function useRetryPrivateRead() {
  const connection = useConnection()
  return (read: () => unknown) => {
    if (!navigator.onLine) return
    if (connection?.phase === 'failed') connection.retry()
    else if (!connection || connection.phase === 'ready') void read()
  }
}
