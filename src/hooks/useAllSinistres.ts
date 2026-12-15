import { useMemo } from "react"
import { useScopedResidences } from "@/hooks/useScopedResidenceIds"
import { usePerResidence } from "@/hooks/usePerResidence"
import { subscribeToResidenceSinistres } from "@/lib/sinistres"
import type { Sinistre } from "@/types/sinistre"

export type SinistreWithResidence = Sinistre & { residenceName: string }

// Agrège les sinistres de toutes les résidences : pas de collectionGroup
// disponible côté connectkasa (aucune règle/index dédiés, comme pour
// users/*/lots), donc une souscription par résidence plutôt qu'une requête
// globale - choix assumé tant que le nombre de résidences reste modeste.
// Périmètre RBAC : résidences de useScopedResidences (portefeuille de la
// gérance pour un compte agence/agent) - un compte agence/agent n'ouvre
// donc aucun listener sur une résidence hors périmètre.
export function useAllSinistres(onError: (message: string) => void) {
  const { residences, loading } = useScopedResidences()
  // Une écoute par résidence, stable tant que la liste des ids ne change pas
  // (usePerResidence).
  const byResidence = usePerResidence(residences, subscribeToResidenceSinistres, (name, error) =>
    onError(`Impossible de charger les sinistres de ${name} : ${error.message}`)
  )

  const residenceNameById = useMemo(
    () => new Map(residences.map((r) => [r.id, r.name])),
    [residences]
  )

  const sinistres: SinistreWithResidence[] = useMemo(() => {
    return Object.values(byResidence)
      .flat()
      .map((s) => ({ ...s, residenceName: residenceNameById.get(s.residenceId) ?? s.residenceId }))
      .sort((a, b) => (b.creationDate?.getTime() ?? 0) - (a.creationDate?.getTime() ?? 0))
  }, [byResidence, residenceNameById])

  return { sinistres, loading }
}
