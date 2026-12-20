import { useEffect, useMemo, useState } from "react"
import { useAccountRole } from "@/hooks/useAccountRole"
import { useScopedResidences } from "@/hooks/useScopedResidenceIds"
import { subscribeToUnreadMailCount } from "@/lib/messages"
import { subscribeToUnreadBoiteCount } from "@/lib/boiteMail"

// Pastille « Messages » du menu : messages de résidents que l'agence n'a pas
// encore ouverts, toutes résidences de son périmètre, et mails non lus de la
// boîte reliée de l'agence. Compte agence et agents seulement (le superAdmin
// consulte sans traiter les messages).
export function useUnreadMessagesCount(): number {
  const { isAgence, isAgent, geranceId, serviceType } = useAccountRole()
  const [boite, setBoite] = useState(0)
  const boiteGeranceId = (isAgence || isAgent) && serviceType === "serviceSyndic" ? geranceId : null
  const { residences } = useScopedResidences()
  const [counts, setCounts] = useState<Record<string, number>>({})
  const key = (isAgence || isAgent ? residences.map((r) => r.id) : []).sort().join(",")

  useEffect(() => {
    setCounts({})
    if (!key) return
    const unsubscribes = key.split(",").map((id) =>
      subscribeToUnreadMailCount(
        id,
        (count) => setCounts((prev) => ({ ...prev, [id]: count })),
        () => setCounts((prev) => ({ ...prev, [id]: 0 }))
      )
    )
    return () => unsubscribes.forEach((unsub) => unsub())
  }, [key])

  // Sans boîte reliée, rien à lire : 0.
  useEffect(() => {
    setBoite(0)
    if (!boiteGeranceId) return
    return subscribeToUnreadBoiteCount(boiteGeranceId, setBoite, () => setBoite(0))
  }, [boiteGeranceId])

  return useMemo(() => Object.values(counts).reduce((sum, n) => sum + n, boite), [counts, boite])
}
