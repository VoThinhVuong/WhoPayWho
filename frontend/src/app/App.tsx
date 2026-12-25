import { Navigate, Route, Routes } from 'react-router'
import MyGroups from '@/features/claims/MyGroups'
import ClaimPage from '@/features/claims/ClaimPage'
import InvitePage from '@/features/claims/InvitePage'
import LoginPage from '@/features/auth/LoginPage'
import ReviewPage from '@/features/auth/ReviewPage'

export default function App() {
  return (
    <Routes>
      <Route path="/my-groups" element={<MyGroups />} />
      <Route path="/claim" element={<ClaimPage />} />
      <Route path="/invites/:groupId" element={<InvitePage />} />
      <Route path="/" element={<LoginPage />} />
      <Route path="/preview/social" element={<ReviewPage />} />
      <Route path="*" element={<Navigate replace to="/" />} />
    </Routes>
  )
}
