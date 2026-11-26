import { useEffect, useState } from "react"
import {
  subscribeToMissionDevis,
  subscribeToMissionFinance,
  subscribeToMissionJournal,
  type ProDevis,
  type ProJournalEntry,
  type ProMission,
  type ProMissionFinance,
} from "@/lib/proAccounts"
import { subscribeToDevisAvis, type DevisAvis } from "@/lib/messages"

export type MissionDetail = {
  devis: ProDevis[]
  finance: ProMissionFinance | null
  // Événements de la mission (historique du sinistre).
  journal: ProJournalEntry[]
  // Avis du CS sur les devis (« Transmettre au CS »), lus sur les messages
  // de la résidence.
  avisCs: DevisAvis[]
}

const EMPTY: MissionDetail = { devis: [], finance: null, journal: [], avisCs: [] }

// Devis, finances, journal et avis du CS de chaque mission du sinistre. Le
// journal vaut pour toutes les demandes (Konodal Pro ou lien) ; une demande
// par lien n'a ni devis ni facture.
export function useMissionDetails(missions: ProMission[]): Record<string, MissionDetail> {
  const [byId, setById] = useState<Record<string, MissionDetail>>({})
  const key = missions
    .map((m) => `${m.id}:${m.residenceId}:${m.canal}`)
    .sort()
    .join(",")

  useEffect(() => {
    if (!key) return
    const patch = (id: string, value: Partial<MissionDetail>) =>
      setById((prev) => ({ ...prev, [id]: { ...EMPTY, ...prev[id], ...value } }))
    const unsubscribers = key.split(",").flatMap((entry) => {
      const [id, residenceId, canal] = entry.split(":")
      return [
        subscribeToMissionJournal(id, (journal) => patch(id, { journal })),
        ...(canal === "pro"
          ? [
              subscribeToMissionDevis(id, (devis) => patch(id, { devis })),
              subscribeToMissionFinance(id, (finance) => patch(id, { finance })),
              subscribeToDevisAvis(
                residenceId,
                id,
                (avisCs) => patch(id, { avisCs }),
                () => patch(id, { avisCs: [] })
              ),
            ]
          : []),
      ]
    })
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
  }, [key])

  return byId
}
