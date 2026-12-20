import { useEffect, useMemo, useState } from "react"
import { subscribeToBoites, subscribeToMailsBoite, type BoiteSyndic, type MailBoite } from "@/lib/boiteMail"
import { fromMailBoite, sansDoublons, type ResidenceMail } from "@/lib/messages"

// Mails gardés de la boîte reliée de l'agence (boitesSyndic/{geranceId}/mails),
// présentés comme les messages de la page Messages. geranceId null (superAdmin,
// compte sans agence) : aucun, sans écoute. Sans boîte reliée, la liste est
// simplement vide.
export function useBoiteMails(geranceId: string | null) {
  const [mails, setMails] = useState<MailBoite[] | null>(null)

  useEffect(() => {
    setMails(null)
    if (!geranceId) return
    return subscribeToMailsBoite(geranceId, setMails, (error) => {
      console.warn("useBoiteMails : boîte illisible", error)
      setMails([])
    })
  }, [geranceId])

  const asMessages = useMemo<ResidenceMail[]>(() => sansDoublons(mails ?? []).map(fromMailBoite), [mails])
  return { mails: asMessages, loading: !!geranceId && mails === null }
}

// Boîtes reliées de l'agence (null pendant le chargement) ; geranceId null :
// aucune, sans écoute.
export function useBoites(geranceId: string | null): BoiteSyndic[] | null {
  const [boites, setBoites] = useState<BoiteSyndic[] | null>(null)
  useEffect(() => {
    setBoites(null)
    if (!geranceId) return
    return subscribeToBoites(geranceId, setBoites, () => setBoites([]))
  }, [geranceId])
  return geranceId ? boites : []
}
