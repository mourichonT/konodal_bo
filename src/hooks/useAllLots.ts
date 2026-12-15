import { useMemo } from "react"
import { useScopedResidences } from "@/hooks/useScopedResidenceIds"
import { usePerResidence } from "@/hooks/usePerResidence"
import { subscribeToLots } from "@/lib/lots"
import type { Lot } from "@/types/lot"

export type LotWithResidence = Lot & { residenceId: string; residenceName: string }

// Agrège les lots de toutes les résidences, même choix que useAllSinistres/
// useAllEvents (pas de collectionGroup disponible côté connectkasa).
// Périmètre RBAC : résidences de useScopedResidences (portefeuille de la
// gérance pour un compte agence/agent, jamais lues au-delà).
export function useAllLots(onError: (message: string) => void) {
  const { residences, loading } = useScopedResidences()
  // Une écoute par résidence, stable tant que la liste des ids ne change pas
  // (usePerResidence).
  const byResidence = usePerResidence(residences, subscribeToLots, (name, error) =>
    onError(`Impossible de charger les lots de ${name} : ${error.message}`)
  )

  const residenceNameById = useMemo(
    () => new Map(residences.map((r) => [r.id, r.name])),
    [residences]
  )

  const lots: LotWithResidence[] = useMemo(() => {
    return Object.entries(byResidence).flatMap(([residenceId, residenceLots]) =>
      residenceLots.map((l) => ({
        ...l,
        residenceId,
        residenceName: residenceNameById.get(residenceId) ?? residenceId,
      }))
    )
  }, [byResidence, residenceNameById])

  return { lots, residences, loading }
}
