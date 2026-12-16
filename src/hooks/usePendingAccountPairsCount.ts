import { useLiveQueryCount } from "@/hooks/useLiveQueryCount"
import { pendingAccountPairsQuery } from "@/lib/pendingQueries"

// Pastille « Unificateur » (menu Utilisateurs, bascule d'en-tête) : paires
// de comptes en doublon à valider. SuperAdmin uniquement, comme la page.
// Seules les paires à valider sont lues.
export function usePendingAccountPairsCount(enabled: boolean): number {
  return useLiveQueryCount(enabled, pendingAccountPairsQuery)
}
