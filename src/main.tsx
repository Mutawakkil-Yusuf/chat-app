import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { AppProviders } from '@/providers/AppProviders'
import { initErrorReporting } from '@/lib/error-report'
import { initInstallPrompt } from '@/lib/pwa-install'
import { initSounds } from '@/lib/sounds'

initErrorReporting()
initInstallPrompt()
initSounds()

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined)
  })
}

const container = document.getElementById('root')
if (!container) throw new Error('Root element not found')

createRoot(container).render(
  <StrictMode>
    <AppProviders>
      <App />
    </AppProviders>
  </StrictMode>,
)
