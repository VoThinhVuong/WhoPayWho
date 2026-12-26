import './resources'
import { isRouteId, returnPath } from '@/shared/returnPath'
import { lazy, Suspense, useEffect, useState } from 'react'
import {
  Link,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router'
import { QueryClientProvider, useIsFetching } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { RefreshCw, ShieldCheck } from 'lucide-react'
import { Toaster, toast } from 'sonner'
import { Button, Skeleton } from '@/shared/ui'
import { errorMessage } from '@/shared/i18n'
import { ApiError } from '@/shared/api'
import {
  evictGroup,
  queryClient,
  refreshGroups,
  setSession,
  useAccount,
  useGroup,
  type Session,
} from '@/shared/queries'
const Dashboard = lazy(() => import('@/features/dashboard/Dashboard'))
const EventEditorPage = lazy(() => import('@/features/events/EventEditorPage'))
const EventDetailPage = lazy(() => import('@/features/events/EventDetailPage'))
const GroupPage = lazy(() => import('@/features/group/GroupPage'))
const SettlementPage = lazy(() => import('@/features/settlements/SettlementPage'))
const BreakdownPage = lazy(() => import('@/features/breakdown/BreakdownPage'))
const SavedEventDetailPage = lazy(() => import('@/features/breakdown/SavedEventDetailPage'))
const MembersPage = lazy(() => import('@/features/members/MembersPage'))
const GroupSettings = lazy(() => import('@/features/settings/GroupSettings'))
const ClaimPage = lazy(() => import('@/features/claims/ClaimPage'))
const LoginPage = lazy(() => import('@/features/auth/LoginPage'))
const ReviewPage = lazy(() => import('@/features/auth/ReviewPage'))

function AccountGate() {
  const account = useAccount()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { t } = useTranslation('shell')
  const destination = params.get('returnTo') ?? ''
  const safe = returnPath(destination)
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  function change(user: Session | null) {
    setSession(user)
    navigate(user && !account.data ? safe : user ? '/account' : '/', { replace: true })
  }
  if (account.isError || account.isPending)
    return (
      <div className="gp-theme gp-app">
        <main>
          {account.isError || !online ? (
            <>
              <p role="alert">{online ? errorMessage(account.error) : t('offline')}</p>
              <Button onClick={() => void account.refetch()}>{t('retry')}</Button>
            </>
          ) : (
            <Skeleton />
          )}
        </main>
      </div>
    )
  if (!account.data && pathname !== '/')
    return <Navigate replace to={'/?returnTo=' + encodeURIComponent(pathname)} />
  if (!account.data || pathname === '/account')
    return <LoginPage user={account.data} onSessionChange={change} />
  if (pathname === '/' && safe !== '/') return <Navigate replace to={safe} />
  if (pathname === '/' && params.has('googleError'))
    return <Navigate replace to={'/account?' + params} />
  return (
    <div className="gp-theme gp-app" key={account.data.id}>
      <main>
        {!online && <p role="alert">{t('offline')}</p>}
        {account.data.kind === 'Guest' && (
          <aside className="gp-guest">
            <ShieldCheck size={20} />
            <p>
              {t('secure')} <Link to="/account">{t('upgrade')}</Link>
            </p>
          </aside>
        )}
        <Outlet />
        <Refresh />
      </main>
    </div>
  )
}

function Refresh() {
  const { t } = useTranslation('shell')
  const pending = useIsFetching()
  return (
    <footer className="gp-footer">
      <Button
        variant="ghost"
        disabled={pending > 0}
        onClick={async () => {
          await queryClient.invalidateQueries({ queryKey: ['session'] })
          await refreshGroups()
          if (
            !queryClient
              .getQueryCache()
              .findAll({ type: 'active' })
              .some((q) => q.state.error)
          )
            toast.success(t('refreshDone'))
        }}
      >
        <RefreshCw size={16} />
        {t('refresh')}
      </Button>
    </footer>
  )
}

function GroupGate() {
  const { groupId = '' } = useParams()
  const validId = isRouteId(groupId)
  const group = useGroup(groupId, validId)
  const { pathname } = useLocation()
  const { t } = useTranslation('shell')
  const gone = group.error instanceof ApiError && group.error.status === 404
  const navigate = useNavigate()
  useEffect(() => {
    if (!gone) return
    evictGroup(groupId)
    void queryClient.invalidateQueries({ queryKey: ['groups'], refetchType: 'none' })
    toast.error(t('missing'))
    navigate('/', { replace: true })
  }, [gone, groupId, navigate, t])
  if (!validId) return <Navigate replace to="/" />
  if (group.error)
    return (
      <>
        <p role="alert">{errorMessage(group.error)}</p>
        <Link to="/">{t('home')}</Link>
      </>
    )
  if (!group.data) return <Skeleton />
  if (pathname.endsWith('/settings')) {
    if (!group.data.isCreator) return <Navigate replace to={'/g/' + groupId} />
  } else if (group.data.requiresReconciliation) {
    return (
      <>
        <p role="alert">{t('pending')}</p>
        <Link to="/">{t('home')}</Link>{' '}
        {group.data.isCreator && <Link to={'/g/' + groupId + '/settings'}>{t('settings')}</Link>}
      </>
    )
  }
  return <Outlet key={groupId} />
}

function LegacyInvite() {
  return <Navigate replace to={'/g/' + useParams().groupId + '/members'} />
}
export default function App() {
  const { t } = useTranslation('shell')
  const { pathname } = useLocation()
  const hasActionBar = pathname.includes('/events/') || pathname.includes('/settle')
  return (
    <QueryClientProvider client={queryClient}>
      <Suspense
        fallback={
          <div className="gp-theme gp-app">
            <Skeleton />
          </div>
        }
      >
        <Routes>
          <Route path="/my-groups" element={<Navigate to="/" replace />} />
          <Route path="/invites/:groupId" element={<LegacyInvite />} />
          <Route path="/claim" element={<ClaimPage />} />
          <Route path="/preview/social" element={<ReviewPage />} />
          <Route element={<AccountGate />}>
            <Route index element={<Dashboard />} />
            <Route path="/account" element={null} />
            <Route path="/g/:groupId" element={<GroupGate />}>
              <Route index element={<GroupPage />} />
              <Route path="events/new" element={<EventEditorPage mode="new" />} />
              <Route path="events/:eventId" element={<EventDetailPage />} />
              <Route path="events/:eventId/edit" element={<EventEditorPage mode="edit" />} />
              <Route
                path="events/:eventId/duplicate"
                element={<EventEditorPage mode="duplicate" />}
              />
              <Route path="members" element={<MembersPage />} />
              <Route path="settings" element={<GroupSettings />} />
              <Route
                path="breakdown/current/:mode/:memberId"
                caseSensitive
                element={<BreakdownPage source="current" />}
              />
              <Route
                path="breakdown/latest/:memberId"
                caseSensitive
                element={<BreakdownPage source="latest" />}
              />
              <Route
                path="breakdown/latest/:memberId/events/:eventId"
                caseSensitive
                element={<SavedEventDetailPage />}
              />
              <Route path="settle" caseSensitive element={<SettlementPage />}>
                <Route index element={null} />
                <Route path="current/Direct" caseSensitive element={null} />
                <Route path="current/Simplified" caseSensitive element={null} />
                <Route path="latest" caseSensitive element={null} />
              </Route>
            </Route>
          </Route>
          <Route path="*" element={<Navigate replace to="/" />} />
        </Routes>
      </Suspense>
      <Toaster
        containerAriaLabel={t('notifications')}
        position={hasActionBar ? 'top-center' : 'bottom-center'}
        richColors
      />
    </QueryClientProvider>
  )
}
