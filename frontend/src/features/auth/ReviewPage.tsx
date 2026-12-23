import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import PreviewPage from '../preview/PreviewPage'
import './review.css'
const screens = {
  login: 'Login',
  groups: 'Groups',
  detail: 'Group detail',
  add: 'Add event',
  settle: 'Settle up',
  breakdown: 'Breakdown',
}

export default function ReviewPage({ offline = false }: { offline?: boolean }) {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const screen = params.get('screen') ?? 'login'
  if (!Object.hasOwn(screens, screen)) {
    return <Navigate replace to="/preview/social" />
  }
  return (
    <div className="wpw-review">
      <nav aria-label="Sample navigation" className="wpw-tools">
        <span>Preview</span>

        <select
          aria-label="Sample screen"
          value={screen}
          onChange={(e) => navigate('?screen=' + e.target.value)}
        >
          {Object.entries(screens).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
        {offline ? <strong>Samples</strong> : <Link to="/">Live login</Link>}
      </nav>
      <PreviewPage />
    </div>
  )
}
