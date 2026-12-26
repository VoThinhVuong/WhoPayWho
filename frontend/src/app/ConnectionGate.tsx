import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react'
import { useIsMutating } from '@tanstack/react-query'
import { useLocation, useNavigate } from 'react-router'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { ApiError, pauseServerWrites, resumeServerWrites, sessionEvents } from '@/shared/api'
import { ConnectionContext, useBrowserOnline } from '@/shared/connection'
import { evictGroup, queryClient, verifyAccount, verifyGroup } from '@/shared/queries'
import { isRouteId } from '@/shared/returnPath'
import { useUpdateBlocker } from './pwa/updateBlockers'

type Phase = NonNullable<React.ContextType<typeof ConnectionContext>>['phase']

export function ConnectionGate({ children }: PropsWithChildren) {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const { t } = useTranslation('shell')
  const [phase, setPhase] = useState<Phase>(() => (navigator.onLine ? 'ready' : 'offline'))
  const [revision, setRevision] = useState(0)
  const [privateHidden, setPrivateHidden] = useState(false)
  const online = useBrowserOnline()
  const attempt = useRef(0)
  const working = useRef(false)
  const currentPath = useRef(pathname)
  useLayoutEffect(() => {
    currentPath.current = pathname
  }, [pathname])
  const mutating = useIsMutating()
  useUpdateBlocker(mutating > 0)

  useEffect(() => {
    function interrupt(next: Phase) {
      pauseServerWrites()
      attempt.current++
      working.current = false
      setRevision((n) => n + 1)
      setPhase(next)
      // Leave the current result alone for failed requests. Cancelling that request here
      // would roll back its error and make a cold launch look like it was still loading.
      void queryClient.cancelQueries({ queryKey: ['event-preview'] })
      if (next === 'offline') void queryClient.cancelQueries()
    }
    const offline = () => interrupt('offline')
    const failed = () => interrupt(navigator.onLine ? 'failed' : 'offline')
    window.addEventListener('offline', offline)
    sessionEvents.addEventListener('network-failed', failed)
    return () => {
      window.removeEventListener('offline', offline)
      sessionEvents.removeEventListener('network-failed', failed)
      resumeServerWrites()
    }
  }, [])

  const verify = useCallback(
    async (protect = false) => {
      if (protect) setPrivateHidden(true)
      if (!navigator.onLine || working.current) return
      pauseServerWrites()
      working.current = true
      const current = ++attempt.current
      setRevision((n) => n + 1)
      setPhase('verifying')
      let groupId: string | undefined
      try {
        await queryClient.cancelQueries()
        if (current !== attempt.current) return
        const account = await verifyAccount()
        if (current !== attempt.current) return
        if (account) {
          let path: string
          do {
            path = currentPath.current
            const routeId = /^\/g\/([^/]+)(?:\/|$)/i.exec(path)?.[1]
            groupId = isRouteId(routeId) ? routeId : undefined
            if (groupId) await verifyGroup(account, groupId)
          } while (path !== currentPath.current && current === attempt.current)
        }
        if (current !== attempt.current) return
        setPrivateHidden(false)
        await queryClient.invalidateQueries({
          queryKey: ['groups'],
          predicate: (query) =>
            !groupId || query.queryKey[2] !== groupId || query.queryKey[3] !== 'detail',
          refetchType: 'none',
        })
        if (current === attempt.current) setPhase('refreshing')
      } catch (error) {
        if (current !== attempt.current) return
        if (groupId && error instanceof ApiError && [403, 404].includes(error.status)) {
          evictGroup(groupId)
          await queryClient.invalidateQueries({ queryKey: ['groups'], refetchType: 'none' })
          toast.error(t('missing'))
          void navigate('/', { replace: true })
          setPrivateHidden(false)
          setPhase('refreshing')
        } else if (groupId && queryClient.getQueryData(['session']) === null) {
          setPrivateHidden(false)
          setPhase('refreshing')
        } else {
          working.current = false
          setPhase('failed')
        }
      }
    },
    [navigate, t],
  )

  useEffect(() => {
    const check = () => {
      if (document.visibilityState === 'visible') void verify(true)
    }
    const restored = (event: PageTransitionEvent) => {
      if (event.persisted) void verify(true)
    }
    const reconnect = () => void verify()
    window.addEventListener('online', reconnect)
    window.addEventListener('focus', check)
    window.addEventListener('pageshow', restored)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.removeEventListener('online', reconnect)
      window.removeEventListener('focus', check)
      window.removeEventListener('pageshow', restored)
      document.removeEventListener('visibilitychange', check)
    }
  }, [verify])

  useEffect(() => {
    if (phase !== 'refreshing') return
    const current = attempt.current
    void queryClient
      .refetchQueries(
        { queryKey: ['groups'], type: 'active', stale: true },
        { cancelRefetch: false },
      )
      .then(() => {
        if (current !== attempt.current) return
        working.current = false
        resumeServerWrites()
        setPhase('ready')
      })
  }, [phase])

  return (
    <ConnectionContext.Provider
      value={{
        phase: online ? phase : 'offline',
        revision,
        privateHidden: privateHidden || phase === 'verifying',
        retry: () => void verify(),
      }}
    >
      {children}
    </ConnectionContext.Provider>
  )
}
