import { createRoot } from 'react-dom/client'
import { HashRouter, Navigate, Route, Routes } from 'react-router'
import ReviewPage from './features/auth/ReviewPage'
import './styles/globals.css'

createRoot(document.getElementById('root')!).render(
  <HashRouter>
    <Routes>
      <Route path="/preview/social" element={<ReviewPage offline />} />
      <Route path="*" element={<Navigate replace to="/preview/social" />} />
    </Routes>
  </HashRouter>,
)
