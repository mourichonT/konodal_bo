import { useEffect, useMemo, useState } from "react"
import { subscribeToUsersAwaitingAction } from "@/lib/users"
import { useAccountRole } from "@/hooks/useAccountRole"
import { useScopedResidences } from "@/hooks/useScopedResidenceIds"
import { idsKey } from "@/hooks/usePerResidence"
import type { KonodalUser } from "@/types/user"

// Pastille sidebar "Utilisateurs" : nombre de comptes ayant au moins une
// demande de rejoindre un lot en attente de validation (isApprovedLot:
// false), pas l'approbation d'identité (isApproved) - depuis que celle-ci
// n'est plus un prérequis d'accès à l'app (compte créé approuvé par défaut,
// cf. types/user.ts), elle ne reflète plus une file d'attente réelle. Basé
// sur pendingLotResidenceIds, dénormalisé côté serveur sur users/{uid} par
// sync_pending_lot_residences (functions_python/main.py, repo konodal_app) :
// pas de fan-out client sur les sous-collections users/{uid}/lots de tous
// les utilisateurs, ni de collectionGroup (non disponible, cf. lib/users.ts).
// Pas de suivi "vu/non vu" : la pastille reflète simplement le nombre de
// comptes en attente à l'instant T, elle disparaît d'elle-même une fois les
// lots traités (approuvés).
// Superadmin uniquement : valider un lot ou une certification revient à
// Konodal, jamais à une agence/agent (pas de pastille pour eux). S'y
// ajoutent les demandes de certification en attente (certificationStatus
// "pending", cf. CertificationRequestCard). Un compte est compté une seule
// fois même s'il a les deux.
// unreadReplies : comptes ayant une réponse à un mail Konodal pas encore lue
// (unreadEmailReplies, pastille bleue à côté), même abonnement.
// Seuls ces comptes sont lus (subscribeToUsersAwaitingAction), plus toute la
// collection users ; les lots en attente sont cherchés dans les résidences
// existantes, une fois leur liste chargée.
export function usePendingUsersCount(): { pending: number; unreadReplies: number } {
  const [users, setUsers] = useState<KonodalUser[]>([])
  const { isSuperAdmin } = useAccountRole()
  const { residences, loading: residencesLoading } = useScopedResidences()
  const residenceKey = idsKey(residences.map((r) => r.id))

  useEffect(() => {
    if (!isSuperAdmin || residencesLoading) {
      setUsers([])
      return
    }
    return subscribeToUsersAwaitingAction(residenceKey ? residenceKey.split(",") : [], setUsers, () => {})
  }, [isSuperAdmin, residencesLoading, residenceKey])

  return useMemo(() => {
    const residents = users.filter((u) => (u.accountType || "utilisateur") === "utilisateur" && u.signupCompleted)
    return {
      pending: residents.filter((u) => u.pendingLotResidenceIds.length > 0 || u.certificationStatus === "pending")
        .length,
      unreadReplies: residents.filter((u) => u.unreadEmailReplies > 0).length,
    }
  }, [users])
}
