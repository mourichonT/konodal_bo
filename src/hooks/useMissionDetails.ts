import { useEffect, useState } from "react"
import {
  subscribeToMissionDevis,
  subscribeToMissionFinance,
  subscribeToMissionMessages,
  type ProDevis,
  type ProMessage,
  type ProMission,
  type ProMissionFinance,
} from "@/lib/proAccounts"
import { subscribeToDevisAvis, type DevisAvis } from "@/lib/messages"

export type MissionDetail = {
  devis: ProDevis[]
  finance: ProMissionFinance | null
  messages: ProMessage[]
  // Avis du CS sur les devis (« Transmettre au CS »), lus sur les messages
  // de la résidence.
  avisCs: DevisAvis[]
}

const EMPTY: MissionDetail = { devis: [], finance: null, messages: [], avisCs: [] }

// Devis, finances, fil et avis du CS de chaque mission du sinistre (Konodal
// Pro : une demande par lien n'a ni devis ni facture, son fil reste vide).
export function useMissionDetails(missions: ProMission[]): Record<string, MissionDetail> {
  const [byId, setById] = useState<Record<string, MissionDetail>>({})
  const key = missions
    .filter((m) => m.canal === "pro")
    .map((m) => `${m.id}:${m.residenceId}`)
    .sort()
    .join(",")

  useEffect(() => {
    if (!key) return
    const patch = (id: string, value: Partial<MissionDetail>) =>
      setById((prev) => ({ ...prev, [id]: { ...EMPTY, ...prev[id], ...value } }))
    const unsubscribers = key.split(",").flatMap((entry) => {
      const [id, residenceId] = entry.split(":")
      return [
        subscribeToMissionDevis(id, (devis) => patch(id, { devis })),
        subscribeToMissionFinance(id, (finance) => patch(id, { finance })),
        subscribeToMissionMessages(id, (messages) => patch(id, { messages })),
        subscribeToDevisAvis(
          residenceId,
          id,
          (avisCs) => patch(id, { avisCs }),
          () => patch(id, { avisCs: [] })
        ),
      ]
    })
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
  }, [key])

  return byId
}
