import {
  addDoc,
  arrayRemove,
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type DocumentSnapshot,
  type Unsubscribe,
} from "firebase/firestore"
import { db } from "@/firebase"
import { emptyAddress, type Address, type Residence } from "@/types/residence"
import type { Contact, ContactPro } from "@/types/contact"
import type { Gerance } from "@/types/gerance"

const contactsCollection = collection(db, "contacts")
const residencesCollection = collection(db, "residences")
const gerancesCollection = collection(db, "gerances")

function toContact(d: DocumentSnapshot<DocumentData>): Contact {
  const data = d.data() ?? {}
  const address = (data.address as Address) ?? emptyAddress
  return {
    id: d.id,
    name: (data.name as string) ?? "",
    service: (data.service as string) ?? "",
    phone: (data.phone as string) ?? "",
    mail: (data.mail as string) ?? "",
    address,
    web: (data.web as string) ?? "",
    siret: (data.siret as string) ?? "",
    likelyDuplicateIds: (data.likelyDuplicateIds as string[]) ?? [],
    isApproved: (data.isApproved as boolean) ?? false,
    pro: toContactPro(data.pro),
  }
}

// contacts.pro : entreprise Konodal Pro reliée (écrit par le serveur seul).
function toContactPro(value: unknown): ContactPro | undefined {
  const pro = value as Partial<ContactPro> | undefined
  if (!pro?.entrepriseId) return undefined
  return {
    entrepriseId: pro.entrepriseId,
    ref: pro.ref ?? "",
    conformite: pro.conformite ?? "incomplet",
    blocageLe: pro.blocageLe ?? null,
  }
}

// Le rattachement résidence<->contact ne vit plus sur ce document (cf.
// residences/{id}.contactRefs) - Firestore n'a pas de sécurité par champ, un
// tableau de résidences exposé sur un contact partagé lisible par plusieurs
// agences ferait fuiter les résidences des autres à chacune d'elles.
// residenceIdsForContact() ci-dessous dérive le rattachement à partir des
// résidences déjà chargées, sans requête supplémentaire.
export function residenceIdsForContact(residences: Residence[], contactId: string): string[] {
  return residences.filter((r) => r.contactRefs?.[contactId]).map((r) => r.id)
}

// Même pattern que residenceIdsForContact ci-dessus, pour le rattachement
// gérance entière (annuaire Superadmin, cf. Gerance.contactRefs) - une
// agence/agent ne voit/gère jamais ce rattachement, seulement celui par
// résidence.
export function geranceIdsForContact(gerances: Gerance[], contactId: string): string[] {
  return gerances.filter((g) => g.contactRefs?.[contactId]).map((g) => g.id)
}

// Collection racine "contacts" (pas residences/{id}/contacts, déprécié côté
// app) - le compte BO est isSuperAdmin, lit tout.
export function subscribeToContacts(
  onData: (contacts: Contact[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    contactsCollection,
    (snapshot) => onData(snapshot.docs.map(toContact)),
    onError
  )
}

export function subscribeToContact(
  id: string,
  onData: (contact: Contact | null) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    doc(contactsCollection, id),
    (snapshot) => onData(snapshot.exists() ? toContact(snapshot) : null),
    onError
  )
}

// Champs "fiche" (colonne gauche de ContactDetailPage) - le rattachement aux
// résidences (colonne droite) se gère séparément via
// setContactResidenceLink, écriture immédiate par case cochée plutôt que
// groupée avec le formulaire de la fiche.
export type ContactProfileInput = {
  name: string
  service: string
  phone: string
  mail: string
  address: Address
  web: string
  siret: string
}

export type ContactInput = ContactProfileInput & {
  residencesIds: string[]
  // Toujours présent mais rempli uniquement depuis l'annuaire Superadmin
  // (cf. ContactFormDialog) - vide pour une création par agence/agent, qui
  // ne voit pas cette sélection.
  geranceIds: string[]
}

// Créé depuis le BO (superAdmin ou agence/agent) = déjà validé, pas de
// file d'attente - contrairement à une création côté app résident, cf.
// firestore.rules (contacts/{id}.create autorise isApproved: true pour
// isSuperAdmin() ET isAgenceOrAgentAccount()). Le contact lui-même ne
// stocke plus residencesIds : chaque résidence (et, pour un rattachement
// gérance entière, chaque gérance) sélectionnée reçoit son propre
// contactRefs.{id} = true.
export async function createContact(input: ContactInput): Promise<string> {
  const { residencesIds, geranceIds, ...profile } = input
  const docRef = await addDoc(contactsCollection, {
    ...profile,
    nameNormalized: profile.name.trim().toLowerCase(),
    likelyDuplicateIds: [],
    isApproved: true,
  })
  if (residencesIds.length > 0 || geranceIds.length > 0) {
    const batch = writeBatch(db)
    for (const residenceId of residencesIds) {
      batch.update(doc(residencesCollection, residenceId), { [`contactRefs.${docRef.id}`]: true })
    }
    for (const geranceId of geranceIds) {
      batch.update(doc(gerancesCollection, geranceId), { [`contactRefs.${docRef.id}`]: true })
    }
    await batch.commit()
  }
  return docRef.id
}

// Toute correction de fiche passe par le BO (le rattachement résidence, lui,
// se fait sur residences/{id}, cf. setContactResidenceLink). Mail, téléphone
// et SIRET : seulement pour une fiche rattachée à une résidence de l'agent,
// donnée par editionResidenceId (firestore.rules, contactDansMesResidences) ;
// l'annuaire est partagé entre toutes les agences.
export async function updateContact(id: string, input: ContactProfileInput, editionResidenceId?: string) {
  await updateDoc(doc(contactsCollection, id), {
    ...input,
    nameNormalized: input.name.trim().toLowerCase(),
    ...(editionResidenceId ? { editionResidenceId } : {}),
  })
}

// Un toggle = une écriture ciblée sur LA résidence concernée, pas un set
// complet d'un tableau sur le contact (cf. commentaire en tête de fichier).
export async function setContactResidenceLink(
  residenceId: string,
  contactId: string,
  linked: boolean
) {
  await updateDoc(doc(residencesCollection, residenceId), {
    [`contactRefs.${contactId}`]: linked ? true : deleteField(),
  })
}

export async function updateContactApproval(id: string, isApproved: boolean) {
  await updateDoc(doc(contactsCollection, id), { isApproved })
}

// Nettoie aussi les contactRefs des résidences ET des gérances qui
// référencent encore ce contact - sinon elles pointeraient vers un document
// supprimé.
export async function deleteContact(id: string) {
  const [referencingResidences, referencingGerances] = await Promise.all([
    getDocs(query(residencesCollection, where(`contactRefs.${id}`, "==", true))),
    getDocs(query(gerancesCollection, where(`contactRefs.${id}`, "==", true))),
  ])
  const batch = writeBatch(db)
  for (const residenceDoc of referencingResidences.docs) {
    batch.update(residenceDoc.ref, { [`contactRefs.${id}`]: deleteField() })
  }
  for (const geranceDoc of referencingGerances.docs) {
    batch.update(geranceDoc.ref, { [`contactRefs.${id}`]: deleteField() })
  }
  batch.delete(doc(contactsCollection, id))
  await batch.commit()
}

// Le flag n'est pas un vrai doublon - effacé symétriquement des deux fiches.
export async function dismissDuplicate(contactId: string, otherId: string) {
  const batch = writeBatch(db)
  batch.update(doc(contactsCollection, contactId), { likelyDuplicateIds: arrayRemove(otherId) })
  batch.update(doc(contactsCollection, otherId), { likelyDuplicateIds: arrayRemove(contactId) })
  await batch.commit()
}

// Fusionne mergeId dans keepId : bascule sur keepId chaque résidence dont le
// contactRefs référence encore mergeId, supprime mergeId, et nettoie toute
// référence à mergeId dans likelyDuplicateIds des autres contacts
// (remplacée par keepId) - action explicite et ponctuelle depuis l'UI, pas
// un script en masse, donc pas besoin d'une vraie transaction Firestore.
export async function mergeContacts(keepId: string, mergeId: string) {
  const [keepSnap, residencesReferencingMerge, gerancesReferencingMerge, contactsReferencingMerge] =
    await Promise.all([
      getDoc(doc(contactsCollection, keepId)),
      getDocs(query(residencesCollection, where(`contactRefs.${mergeId}`, "==", true))),
      getDocs(query(gerancesCollection, where(`contactRefs.${mergeId}`, "==", true))),
      getDocs(query(contactsCollection, where("likelyDuplicateIds", "array-contains", mergeId))),
    ])
  const keep = toContact(keepSnap)

  const batch = writeBatch(db)
  for (const residenceDoc of residencesReferencingMerge.docs) {
    batch.update(residenceDoc.ref, {
      [`contactRefs.${keepId}`]: true,
      [`contactRefs.${mergeId}`]: deleteField(),
    })
  }
  for (const geranceDoc of gerancesReferencingMerge.docs) {
    batch.update(geranceDoc.ref, {
      [`contactRefs.${keepId}`]: true,
      [`contactRefs.${mergeId}`]: deleteField(),
    })
  }
  batch.update(doc(contactsCollection, keepId), {
    likelyDuplicateIds: keep.likelyDuplicateIds.filter((id) => id !== mergeId),
  })
  for (const referencingDoc of contactsReferencingMerge.docs) {
    if (referencingDoc.id === keepId) continue
    const ids = (referencingDoc.data().likelyDuplicateIds as string[]) ?? []
    const next = [...new Set([...ids.filter((id) => id !== mergeId), keepId])]
    batch.update(referencingDoc.ref, { likelyDuplicateIds: next })
  }
  batch.delete(doc(contactsCollection, mergeId))
  await batch.commit()
}
