import { Navigate, Route, Routes } from 'react-router'
import LoginPage from '@/features/auth/LoginPage'
import ReviewPage from '@/features/auth/ReviewPage'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<LoginPage />} />
      <Route path="/preview/social" element={<ReviewPage />} />
      <Route path="*" element={<Navigate replace to="/" />} />
    </Routes>
  )
}
