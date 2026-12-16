import { useLiveQueryCount } from "@/hooks/useLiveQueryCount"
import { pendingModerationReportsQuery } from "@/lib/pendingQueries"

// Pastille « Modération » (menu Contenus, bascule d'en-tête) : contenus
// signalés à traiter. SuperAdmin uniquement, comme la page. Seuls les
// signalements à traiter sont lus.
export function usePendingModerationCount(enabled: boolean): number {
  return useLiveQueryCount(enabled, pendingModerationReportsQuery)
}
