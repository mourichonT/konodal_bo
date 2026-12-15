import { useEffect, useMemo, useRef, useState } from "react"
import type { Unsubscribe } from "firebase/firestore"

type ResidenceRef = { id: string; name: string }

type Subscribe<T> = (
  residenceId: string,
  onData: (data: T) => void,
  onError: (error: Error) => void
) => Unsubscribe

/** Clé texte stable d'une liste d'ids (triée) : "" pour une liste vide. */
export function idsKey(ids: readonly string[]): string {
  return [...ids].sort().join(",")
}

/**
 * Une écoute Firestore par résidence, données rangées par résidence.
 *
 * L'écoute ne dépend que de la liste des ids (clé texte), pas du tableau
 * des résidences : celui-ci est recréé à chaque instantané de la collection
 * residences (totalLot à chaque lot créé, csmembers, droits…), ce qui
 * fermait puis rouvrait toutes les écoutes avec relecture complète, jusqu'à
 * des centaines de fois pendant un import de lots (audit du 15/12/2026).
 * Les noms et le rappel d'erreur sont lus au moment de l'erreur, sans
 * réabonnement. Les données d'une résidence sortie du périmètre ne sont
 * plus renvoyées.
 */
export function usePerResidence<T>(
  residences: readonly ResidenceRef[],
  subscribe: Subscribe<T>,
  onError: (residenceName: string, error: Error) => void
): Record<string, T> {
  const [byResidence, setByResidence] = useState<Record<string, T>>({})
  const key = idsKey(residences.map((residence) => residence.id))
  const latest = useRef({ residences, subscribe, onError })
  useEffect(() => {
    latest.current = { residences, subscribe, onError }
  })

  useEffect(() => {
    const ids = key ? key.split(",") : []
    const unsubscribes = ids.map((id) =>
      latest.current.subscribe(
        id,
        (data) => setByResidence((prev) => ({ ...prev, [id]: data })),
        (error) => {
          const name = latest.current.residences.find((residence) => residence.id === id)?.name ?? id
          latest.current.onError(name, error)
        }
      )
    )
    return () => unsubscribes.forEach((unsubscribe) => unsubscribe())
  }, [key])

  return useMemo(() => {
    const ids = new Set(key ? key.split(",") : [])
    return Object.fromEntries(Object.entries(byResidence).filter(([id]) => ids.has(id)))
  }, [byResidence, key])
}
