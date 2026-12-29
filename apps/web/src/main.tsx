import './lib/zod-config.ts'
import './styles.css'
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from '@tanstack/react-router'
import { MotionConfig } from 'motion/react'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { ensureSession } from './api/client.ts'
import { startOutbox } from './api/outbox.ts'
import { queryClient } from './api/queries.ts'
import { ToastProvider } from './components/Toast.tsx'
import { listenForInstall } from './lib/install.ts'
import { initTheme } from './lib/theme.ts'
import { router } from './router.tsx'

initTheme()
listenForInstall()

const root = createRoot(document.getElementById('root') as HTMLElement)

// Beim ersten Öffnen bekommt das Gerät im Hintergrund eine Gast-Anmeldung.
ensureSession()
  .catch(() => {
    // Ohne Netz geht es trotzdem weiter; Anfragen melden sich später erneut an.
  })
  .finally(() => {
    // Gemerkte Einträge ohne Empfang senden, sobald es geht.
    startOutbox()
    root.render(
      <StrictMode>
        <QueryClientProvider client={queryClient}>
          <MotionConfig reducedMotion="user">
            <ToastProvider>
              <RouterProvider router={router} />
            </ToastProvider>
          </MotionConfig>
        </QueryClientProvider>
      </StrictMode>,
    )
  })
