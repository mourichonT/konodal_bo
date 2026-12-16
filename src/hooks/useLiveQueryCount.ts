import { useEffect, useState } from "react"
import { onSnapshot, type Query } from "firebase/firestore"

/**
 * Pastille du menu : nombre de documents d'une requête filtrée sur les seuls
 * éléments à traiter, suivi en direct. Seuls ces documents sont lus, au lieu
 * de la collection entière filtrée dans le navigateur (audit du 15/12/2026,
 * F4). La requête doit être une constante de module : elle sert de clé
 * d'écoute.
 */
export function useLiveQueryCount(enabled: boolean, q: Query): number {
  const [count, setCount] = useState(0)
  useEffect(() => {
    if (!enabled) {
      setCount(0)
      return
    }
    return onSnapshot(
      q,
      (snapshot) => setCount(snapshot.size),
      () => setCount(0)
    )
  }, [enabled, q])
  return count
}
