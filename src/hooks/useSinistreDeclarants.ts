import { useEffect, useState } from "react"
import { doc, getDoc } from "firebase/firestore"
import { db } from "@/firebase"
import { resolveUsersByUids, subscribeToUser, subscribeToUserLots, type UserLot } from "@/lib/users"
import { buildingShortName } from "@/types/lot"
import type { KonodalUser } from "@/types/user"

// Déclarant d'un sinistre ou d'un signalement : compte, lot dans la
// résidence (référence, bâtiment, numéro) et statut (propriétaire, locataire).
export type SinistreDeclarant = {
  user: KonodalUser | null
  lot: UserLot | null
  refLot: string
  batiment: string
  lotNumber: string
}

export function declarantName(d: SinistreDeclarant | undefined): string {
  const u = d?.user
  if (!u) return ""
  return `${u.name} ${u.surname}`.trim() || u.pseudo || u.email
}

// « Bât. C-11 » : nom court du bâtiment, sinon rien.
export function declarantBuilding(d: SinistreDeclarant | undefined): string {
  return d?.batiment ? buildingShortName(d.batiment) : ""
}

const EMPTY: SinistreDeclarant = { user: null, lot: null, refLot: "", batiment: "", lotNumber: "" }

// Un abonnement par déclarant (compte et lots), comme l'ancienne carte
// Déclarant : compte hors du périmètre de l'agence (firestore.rules), profil
// réduit (get_public_profiles), sans message d'erreur.
export function useSinistreDeclarants(residenceId: string, uids: string[]): Record<string, SinistreDeclarant> {
  const [byUid, setByUid] = useState<Record<string, SinistreDeclarant>>({})
  const key = [...new Set(uids.filter(Boolean))].sort().join(",")

  useEffect(() => {
    if (!key) return
    const list = key.split(",")
    const patch = (uid: string, value: Partial<SinistreDeclarant>) =>
      setByUid((prev) => ({ ...prev, [uid]: { ...EMPTY, ...prev[uid], ...value } }))
    const unsubscribers = list.flatMap((uid) => [
      subscribeToUser(
        uid,
        (user) => patch(uid, { user }),
        () =>
          resolveUsersByUids([uid])
            .then((users) => patch(uid, { user: users[0] ?? null }))
            .catch(() => patch(uid, { user: null }))
      ),
      subscribeToUserLots(
        uid,
        (lots) => {
          const lot = lots.find((l) => l.residenceId === residenceId) ?? null
          patch(uid, { lot })
          if (!lot) return
          // refLot, bâtiment et numéro vivent sur le lot de la résidence
          // (nameLot n'est qu'un surnom choisi par le résident).
          getDoc(doc(db, "residences", residenceId, "lots", lot.id))
            .then((snap) => {
              if (!snap.exists()) return
              const data = snap.data()
              patch(uid, {
                refLot: (data.refLot as string) ?? "",
                batiment: (data.batiment as string) ?? "",
                lotNumber: (data.lot as string) ?? "",
              })
            })
            .catch(() => undefined)
        },
        () => undefined,
        // Requête limitée à la résidence : la règle de lecture des lots
        // d'un compte dépend de leur résidence (isProfessionnelResidence),
        // une requête sur tous ses lots est refusée à l'agence et à l'agent.
        [residenceId]
      ),
    ])
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
  }, [residenceId, key])

  return byUid
}
