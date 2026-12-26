import '@fontsource-variable/dm-sans'
import '@fontsource-variable/baloo-2'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router'
import './styles/globals.css'
import App from './app/App'
import { startBrowserFeatures } from './app/pwa/browser'
import { UpdateBanner } from './app/pwa/PwaControls'

if (import.meta.env.PROD && import.meta.env.MODE === 'production') startBrowserFeatures()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <UpdateBanner />
      <div id="app-content">
        <App />
      </div>
    </BrowserRouter>
  </StrictMode>,
)
