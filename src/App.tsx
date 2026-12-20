import { lazy, Suspense } from "react"
import { Routes, Route, Navigate, useSearchParams } from "react-router-dom"
import { AppLayout } from "@/components/layout/AppLayout"
import { ProtectedRoute } from "@/components/ProtectedRoute"
import { RequireSuperAdmin } from "@/components/RequireSuperAdmin"
import LoginPage from "@/pages/LoginPage"

// Chaque page est chargée à la demande (audit du 15/12/2026, C1) : la page de
// connexion et les pages publiques (/partage, /offre) ne téléchargent plus
// tout le BO. La connexion reste dans le fichier principal, première page
// vue sans session. Le routeur (v7) navigue dans une transition : la page
// précédente reste affichée pendant le chargement de la suivante.
const RegisterPage = lazy(() => import("@/pages/RegisterPage"))
const ResetPasswordPage = lazy(() => import("@/pages/ResetPasswordPage"))
const DashboardPage = lazy(() => import("@/pages/DashboardPage"))
const ResidenceDetailPage = lazy(() => import("@/pages/ResidenceDetailPage"))
const LotDetailPage = lazy(() => import("@/pages/LotDetailPage"))
const VoteDetailPage = lazy(() => import("@/pages/VoteDetailPage"))
const UsersLayout = lazy(() => import("@/pages/UsersLayout"))
const ResidentDetailPage = lazy(() => import("@/pages/ResidentDetailPage"))
const SinistresPage = lazy(() => import("@/pages/SinistresPage"))
const SinistresKanbanPage = lazy(() => import("@/pages/SinistresKanbanPage"))
const SinistresListPage = lazy(() => import("@/pages/SinistresListPage"))
const SinistreDetailPage = lazy(() => import("@/pages/SinistreDetailPage"))
const EvenementsPage = lazy(() => import("@/pages/EvenementsPage"))
const EvenementsListPage = lazy(() => import("@/pages/EvenementsListPage"))
const EvenementsCalendarPage = lazy(() => import("@/pages/EvenementsCalendarPage"))
const EvenementDetailPage = lazy(() => import("@/pages/EvenementDetailPage"))
const CommunicationsPage = lazy(() => import("@/pages/CommunicationsPage"))
const CommunicationDetailPage = lazy(() => import("@/pages/CommunicationDetailPage"))
const AgencesPage = lazy(() => import("@/pages/AgencesPage"))
const AgenceDetailPage = lazy(() => import("@/pages/AgencesPage").then((m) => ({ default: m.AgenceDetailPage })))
const ContactsPage = lazy(() => import("@/pages/ContactsPage"))
const ContactDetailPage = lazy(() => import("@/pages/ContactDetailPage"))
const DocumentsPage = lazy(() => import("@/pages/DocumentsPage"))
const MessagesPage = lazy(() => import("@/pages/MessagesPage"))
const BoiteMailRetourPage = lazy(() => import("@/pages/BoiteMailRetourPage"))
const ProfilePage = lazy(() => import("@/pages/ProfilePage"))
const SharedInterventionPage = lazy(() => import("@/pages/SharedInterventionPage"))
const OfferPage = lazy(() => import("@/pages/OfferPage"))
const PublicitesPage = lazy(() => import("@/pages/PublicitesPage"))
const AccesPage = lazy(() => import("@/pages/AccesPage"))
const VeilleSyndicsPage = lazy(() => import("@/pages/VeilleSyndicsPage"))
const NodoKnowledgePage = lazy(() => import("@/pages/NodoKnowledgePage"))
const AdCampaignDetailPage = lazy(() => import("@/pages/AdCampaignDetailPage"))
const ResidencesLayout = lazy(() => import("@/pages/ResidencesLayout"))
const ResidenceRequestDetailPage = lazy(() => import("@/pages/ResidenceRequestDetailPage"))
const ContentsLayout = lazy(() => import("@/pages/ContentsLayout"))
const ResidenceImportPage = lazy(() => import("@/pages/ResidenceImportPage"))
const ClaudeConnectPage = lazy(() => import("@/pages/ClaudeConnectPage"))
const ProCompliancePage = lazy(() => import("@/pages/ProCompliancePage"))

// Premier affichage d'une page (pages publiques, ou rechargement) : même
// écran que ProtectedRoute pendant le chargement de la session.
function PageLoading() {
  return (
    <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground">
      Chargement…
    </div>
  )
}

// Ancienne page Facturation : devenue l'onglet Abonnement de la page Agence.
// Les retours Stripe (Checkout, portail) arrivent encore ici, avec ?checkout=.
function BillingRedirect() {
  const [searchParams] = useSearchParams()
  const next = new URLSearchParams(searchParams)
  next.set("onglet", "abonnement")
  return <Navigate to={`/agences?${next}`} replace />
}

function App() {
  return (
    <Suspense fallback={<PageLoading />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/partage/:token" element={<SharedInterventionPage />} />
        <Route path="/offre/:token" element={<OfferPage />} />
        {/* Autorisation du connecteur Konodal dans Claude (OAuth) : gère
            elle-même la connexion, pour revenir ici après /login. */}
        <Route path="/connexion-claude" element={<ClaudeConnectPage />} />
        <Route
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="sinistres" element={<SinistresPage />}>
            <Route index element={<Navigate to="kanban" replace />} />
            <Route path="kanban" element={<SinistresKanbanPage />} />
            <Route path="liste" element={<SinistresListPage />} />
          </Route>
          <Route path="sinistres/:residenceId/:postId" element={<SinistreDetailPage />} />
          <Route path="evenements" element={<EvenementsPage />}>
            <Route index element={<Navigate to="calendrier" replace />} />
            <Route path="liste" element={<EvenementsListPage />} />
            <Route path="calendrier" element={<EvenementsCalendarPage />} />
          </Route>
          <Route path="evenements/:residenceId/:postId" element={<EvenementDetailPage />} />
          {/* Communication : fil d'actualité (posts) et messages par le chat. */}
          <Route path="communications" element={<Navigate to="/communications/fil" replace />} />
          {/* Une seule page pour fil et chat (comme nodo/connaissances/:vue) :
              l'en-tête reste en place à la bascule. Chat réservé au superAdmin
              (contrôlé dans la page). */}
          <Route path="communications/:vue" element={<CommunicationsPage />} />
          <Route path="communications/:residenceId/:postId" element={<CommunicationDetailPage />} />
          {/* Vues affichées par ResidencesLayout (KeepAliveViews) ; Demandes
              réservée au superAdmin (contrôlé dans le layout). */}
          <Route path="residences" element={<ResidencesLayout />}>
            <Route index element={null} />
            <Route path="demandes" element={null} />
          </Route>
          <Route
            path="residences/demandes/:id"
            element={
              <RequireSuperAdmin>
                <ResidenceRequestDetailPage />
              </RequireSuperAdmin>
            }
          />
          <Route
            path="residences/import/:id"
            element={
              <RequireSuperAdmin>
                <ResidenceImportPage />
              </RequireSuperAdmin>
            }
          />
          <Route path="residences/:id" element={<ResidenceDetailPage />} />
          <Route path="residences/:id/lots/:lotId" element={<LotDetailPage />} />
          <Route path="residences/:id/votes/:voteId" element={<VoteDetailPage />} />
          {/* Sections à onglets : la page parente garde l'en-tête et affiche
              elle-même la vue (KeepAliveViews) ; les sous-routes ne servent
              qu'à reconnaître l'adresse. Retraits et Unificateur réservés au
              superAdmin (contrôlé dans UsersLayout). */}
          <Route path="residents" element={<UsersLayout />}>
            <Route index element={null} />
            <Route path="retraits" element={null} />
            <Route path="unificateur" element={null} />
          </Route>
          <Route path="residents/:uid" element={<ResidentDetailPage />} />
          <Route
            path="contenus"
            element={
              <RequireSuperAdmin>
                <ContentsLayout />
              </RequireSuperAdmin>
            }
          >
            <Route index element={null} />
            <Route path="posts" element={null} />
            <Route path="moderation" element={null} />
          </Route>
          <Route path="agences" element={<AgencesPage />} />
          <Route
            path="agences/:id"
            element={
              <RequireSuperAdmin>
                <AgenceDetailPage />
              </RequireSuperAdmin>
            }
          />
          <Route path="contacts" element={<ContactsPage />} />
          {/* Lien de la fiche Konodal Pro d'un prestataire (QR code, mail). */}
          <Route path="contacts/ajouter-pro" element={<ContactsPage addPro />} />
          <Route path="contacts/:id" element={<ContactDetailPage />} />
          <Route path="documents" element={<DocumentsPage />} />
          <Route path="messages" element={<MessagesPage />} />
          {/* Retour de Microsoft : boîte Outlook du syndic reliée (boites_syndic.py). */}
          <Route path="boite-mail/retour" element={<BoiteMailRetourPage />} />
          <Route path="profil" element={<ProfilePage />} />
          <Route path="facturation" element={<BillingRedirect />} />
          <Route
            path="publicites"
            element={
              <RequireSuperAdmin>
                <PublicitesPage />
              </RequireSuperAdmin>
            }
          />
          <Route
            path="konodal-pro/conformite"
            element={
              <RequireSuperAdmin>
                <ProCompliancePage />
              </RequireSuperAdmin>
            }
          />
          <Route
            path="acces"
            element={
              <RequireSuperAdmin>
                <AccesPage />
              </RequireSuperAdmin>
            }
          />
          <Route
            path="veille-syndics"
            element={
              <RequireSuperAdmin>
                <VeilleSyndicsPage />
              </RequireSuperAdmin>
            }
          />
          {/* Base Nodo : une page, trois vues (Sources / Propositions / Sites web
              autorisés) atteintes directement depuis le sous-menu, comme Sinistres. */}
          <Route path="nodo/connaissances" element={<Navigate to="sources" replace />} />
          <Route
            path="nodo/connaissances/:vue"
            element={
              <RequireSuperAdmin>
                <NodoKnowledgePage />
              </RequireSuperAdmin>
            }
          />
          <Route path="demandes-residences" element={<Navigate to="/residences/demandes" replace />} />
          <Route
            path="publicites/:id"
            element={
              <RequireSuperAdmin>
                <AdCampaignDetailPage />
              </RequireSuperAdmin>
            }
          />
        </Route>
      </Routes>
    </Suspense>
  )
}

export default App
