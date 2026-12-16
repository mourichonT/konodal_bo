import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { Toaster } from '@/components/ui/sonner'
import { AuthProvider } from '@/lib/auth-context'
import { AccountScopeProvider } from '@/components/AccountScopeProvider'
import { AppErrorBoundary } from '@/components/AppErrorBoundary'
import { reloadForNewVersion } from '@/lib/staleBuild'
import './index.css'
import App from './App.tsx'

// Page chargée à la demande introuvable (mise en prod depuis l'ouverture de
// l'onglet, cf. lib/staleBuild.ts) : Vite émet cet évènement, on recharge
// pour prendre la nouvelle version. Sans rechargement possible (déjà fait
// il y a moins d'une minute), l'erreur suit son cours vers AppErrorBoundary.
window.addEventListener('vite:preloadError', (event) => {
  if (reloadForNewVersion()) event.preventDefault()
})

// BASE_URL se termine toujours par un slash (ex: "/portail/" quand le BO
// était servi sous konodal.com/portail), mais l'URL canonique servie par
// Firebase Hosting ne l'avait pas (trailingSlash: false) - un basename avec
// slash final ne matche donc jamais ce pathname réel (stripBasename exige
// une correspondance exacte de préfixe), et React Router ne route plus rien.
const routerBasename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/'

// Publication en cours, visible dans l'inspecteur (<html data-build>) pour
// savoir quelle version un utilisateur a sous les yeux.
document.documentElement.dataset.build = __BUILD_ID__

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary fullPage>
      <BrowserRouter basename={routerBasename}>
        <AuthProvider>
          <AccountScopeProvider>
            <App />
          </AccountScopeProvider>
          <Toaster />
        </AuthProvider>
      </BrowserRouter>
    </AppErrorBoundary>
  </StrictMode>,
)
