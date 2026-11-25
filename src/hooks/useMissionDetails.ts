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

export type MissionDetail = {
  devis: ProDevis[]
  finance: ProMissionFinance | null
  messages: ProMessage[]
}

const EMPTY: MissionDetail = { devis: [], finance: null, messages: [] }

// Devis, finances et fil de chaque mission du sinistre (Konodal Pro : une
// demande par lien n'a ni devis ni facture, son fil reste vide).
export function useMissionDetails(missions: ProMission[]): Record<string, MissionDetail> {
  const [byId, setById] = useState<Record<string, MissionDetail>>({})
  const key = missions
    .filter((m) => m.canal === "pro")
    .map((m) => m.id)
    .sort()
    .join(",")

  useEffect(() => {
    if (!key) return
    const patch = (id: string, value: Partial<MissionDetail>) =>
      setById((prev) => ({ ...prev, [id]: { ...EMPTY, ...prev[id], ...value } }))
    const unsubscribers = key.split(",").flatMap((id) => [
      subscribeToMissionDevis(id, (devis) => patch(id, { devis })),
      subscribeToMissionFinance(id, (finance) => patch(id, { finance })),
      subscribeToMissionMessages(id, (messages) => patch(id, { messages })),
    ])
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
  }, [key])

  return byId
}
