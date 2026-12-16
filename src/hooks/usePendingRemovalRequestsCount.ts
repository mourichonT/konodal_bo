import { useLiveQueryCount } from "@/hooks/useLiveQueryCount"
import { pendingRemovalRequestsQuery } from "@/lib/pendingQueries"

// Pastille "Demandes de retrait" (sidebar, bascule de la page Utilisateurs) -
// superAdmin uniquement : la page et les décisions lui sont réservées, la
// souscription n'est pas ouverte pour les autres comptes. Seules les
// demandes en attente sont lues.
export function usePendingRemovalRequestsCount(enabled: boolean): number {
  return useLiveQueryCount(enabled, pendingRemovalRequestsQuery)
}
