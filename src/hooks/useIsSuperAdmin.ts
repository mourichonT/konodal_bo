import { useAccountRole } from "@/hooks/useAccountRole"

// Tous les comptes BO actuels sont promus superAdmin manuellement (hors app),
// mais rien ne l'impose techniquement - ce hook lit le vrai accountType du
// compte connecté plutôt que de le supposer, pour gater les écrans réservés
// (ex: campagnes publicitaires) de façon correcte si un rôle BO moins
// privilégié apparaît un jour. Lu dans le rôle partagé (useAccountRole) :
// une page réservée ne réaffiche plus « Chargement… » à chaque navigation.
export function useIsSuperAdmin(): { isSuperAdmin: boolean; loading: boolean } {
  const { isSuperAdmin, loading } = useAccountRole()
  return { isSuperAdmin, loading }
}
