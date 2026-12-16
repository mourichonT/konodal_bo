import { useLiveQueryCount } from "@/hooks/useLiveQueryCount"
import { pendingResidenceRequestsQuery } from "@/lib/pendingQueries"

// Pastille sidebar "Demandes de résidence" - superAdmin uniquement :
// residenceRequests n'est lisible que par lui (firestore.rules), la
// souscription n'est donc pas ouverte pour les autres comptes. Seules les
// demandes en attente sont lues.
export function usePendingResidenceRequestsCount(enabled: boolean): number {
  return useLiveQueryCount(enabled, pendingResidenceRequestsQuery)
}
