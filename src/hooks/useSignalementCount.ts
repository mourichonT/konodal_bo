import { useServerCount } from "@/hooks/useServerCount"

// Nombre de déclarations associées (doublons) à un sinistre - même
// sous-collection que la fiche détail (subscribeToSinistreSignalements),
// juste le compteur pour les vues liste/kanban, compté par Firestore.
export function useSignalementCount(residenceId: string, postId: string): number {
  return useServerCount(residenceId, postId, "signalements")
}
