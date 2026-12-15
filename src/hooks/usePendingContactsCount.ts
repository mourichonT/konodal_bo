import { useEffect, useMemo, useState } from "react"
import { onSnapshot } from "firebase/firestore"
import { useScopedResidences } from "@/hooks/useScopedResidenceIds"
import { residenceIdsForContact } from "@/lib/contacts"
import { pendingContactsQuery } from "@/lib/pendingQueries"

// Pastille sidebar "Contacts" : prestataires pas encore approuvés
// (Contact.isApproved), même périmètre que ContactsPage (un contact rattaché
// à au moins une résidence du périmètre, tous pour le superAdmin). Seuls les
// contacts en attente sont lus, plus l'annuaire entier. Pas de suivi
// "vu/non vu" : reflète le nombre de contacts en attente à l'instant T.
export function usePendingContactsCount(): number {
  const { residences, isUnrestricted } = useScopedResidences()
  const [pendingIds, setPendingIds] = useState<string[]>([])

  useEffect(
    () =>
      onSnapshot(
        pendingContactsQuery,
        (snapshot) => setPendingIds(snapshot.docs.map((d) => d.id)),
        () => setPendingIds([])
      ),
    []
  )

  return useMemo(
    () =>
      isUnrestricted
        ? pendingIds.length
        : pendingIds.filter((id) => residenceIdsForContact(residences, id).length > 0).length,
    [pendingIds, residences, isUnrestricted]
  )
}
