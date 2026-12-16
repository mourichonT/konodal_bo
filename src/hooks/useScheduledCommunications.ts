import { useMemo } from "react"
import { useScopedResidences } from "@/hooks/useScopedResidenceIds"
import { usePerResidence } from "@/hooks/usePerResidence"
import { subscribeToResidenceScheduledCommunications, type ScheduledCommunication } from "@/lib/communications"

export type ScheduledCommunicationWithResidence = ScheduledCommunication & { residenceName: string }

// Communications programmées des résidences du périmètre, même fan-out que
// useAllCommunications. Une résidence refusée par les règles (compte qui
// n'est pas son syndic) est ignorée sans message : la liste est secondaire.
export function useScheduledCommunications() {
  const { residences } = useScopedResidences()
  // Une écoute par résidence, stable tant que la liste des ids ne change pas
  // (usePerResidence).
  const byResidence = usePerResidence<ScheduledCommunication[]>(
    residences,
    subscribeToResidenceScheduledCommunications,
    (name, error) => console.warn(`Communications programmées de ${name} ignorées`, error)
  )

  return useMemo(() => {
    const names = new Map(residences.map((r) => [r.id, r.name]))
    return Object.values(byResidence)
      .flat()
      .filter((c) => names.has(c.residenceId))
      .map((c) => ({ ...c, residenceName: names.get(c.residenceId) ?? c.residenceId }))
  }, [byResidence, residences])
}
