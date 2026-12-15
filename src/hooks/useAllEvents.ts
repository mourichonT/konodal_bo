import { useMemo } from "react"
import { useScopedResidences } from "@/hooks/useScopedResidenceIds"
import { usePerResidence } from "@/hooks/usePerResidence"
import { subscribeToResidenceEvents } from "@/lib/events"
import type { ResidenceEvent } from "@/types/event"

export type EventWithResidence = ResidenceEvent & { residenceName: string }

// Agrège les events "intervention" de toutes les résidences, même choix que
// useAllSinistres (pas de collectionGroup disponible côté connectkasa) - on
// expose aussi `residences` (pas seulement les résidences ayant déjà des
// events) car le formulaire de création doit pouvoir cibler une résidence
// qui n'a encore aucun event.
// Périmètre RBAC : résidences de useScopedResidences (portefeuille de la
// gérance pour un compte agence/agent, jamais lues au-delà).
export function useAllEvents(onError: (message: string) => void) {
  const { residences, loading } = useScopedResidences()
  // Une écoute par résidence, stable tant que la liste des ids ne change pas
  // (usePerResidence).
  const byResidence = usePerResidence(residences, subscribeToResidenceEvents, (name, error) =>
    onError(`Impossible de charger les events de ${name} : ${error.message}`)
  )

  const residenceNameById = useMemo(
    () => new Map(residences.map((r) => [r.id, r.name])),
    [residences]
  )

  const events: EventWithResidence[] = useMemo(() => {
    return Object.values(byResidence)
      .flat()
      .map((e) => ({ ...e, residenceName: residenceNameById.get(e.residenceId) ?? e.residenceId }))
      .sort((a, b) => (a.eventDate?.getTime() ?? 0) - (b.eventDate?.getTime() ?? 0))
  }, [byResidence, residenceNameById])

  return { events, residences, loading }
}
