import {
  arrayUnion,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore"
import { httpsCallable } from "firebase/functions"
import { getDownloadURL, ref, uploadBytes } from "firebase/storage"
import { db, functions, storage } from "@/firebase"
import { APP_URL, EMAIL_GREEN, KIT_URL, emailButtonHtml, emailContactHtml, escapeHtml, konodalEmailHtml, textToHtml } from "@/lib/emailTemplate"
import { findUserByEmail } from "@/lib/users"
import { defaultIsLinkableForType } from "@/types/lot"
import { parseStructureLabel, structureLabel } from "@/lib/lotImportExport"
import type {
  ResidenceRequest,
  ResidenceRequestAttachment,
  ResidenceRequestBuilding,
  ResidenceRequestStatus,
  RnicCopro,
} from "@/types/residenceRequest"
import type { Address } from "@/types/residence"

const requestsCollection = collection(db, "residenceRequests")

export const REQUEST_STATUS_LABEL: Record<ResidenceRequestStatus, string> = {
  pending: "En attente",
  approved: "Validée",
  rejected: "Refusée",
}

export const REQUEST_STATUS_BADGE_CLASS: Record<ResidenceRequestStatus, string> = {
  pending: "border-[oklch(85%_0.1_75)] bg-[oklch(96%_0.04_75)] text-[oklch(40%_0.1_60)]",
  approved: "border-[oklch(85%_0.06_150)] bg-[oklch(95%_0.04_150)] text-[oklch(38%_0.09_155)]",
  rejected: "border-[oklch(88%_0.04_25)] bg-[oklch(96%_0.02_25)] text-[oklch(45%_0.12_25)]",
}

export function subscribeToResidenceRequests(
  onData: (requests: ResidenceRequest[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    query(requestsCollection, orderBy("createdAt", "desc")),
    (snapshot) =>
      onData(snapshot.docs.map((d) => ({ ...(d.data() as Omit<ResidenceRequest, "id">), id: d.id }))),
    onError
  )
}

export function subscribeToResidenceRequest(
  id: string,
  onData: (request: ResidenceRequest | null) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    doc(requestsCollection, id),
    (snapshot) =>
      onData(snapshot.exists() ? { ...(snapshot.data() as Omit<ResidenceRequest, "id">), id: snapshot.id } : null),
    onError
  )
}

// Bâtiments de la demande avec leur libellé "<type> <nom>" (= Lot.batiment).
// Demandes sans `buildings` (premières versions du formulaire) : déduits des
// lots, libellé découpé comme à l'import de lots (parseStructureLabel),
// "Bâtiment" + libellé entier à défaut.
export function requestBuildings(request: ResidenceRequest): (ResidenceRequestBuilding & { label: string })[] {
  const buildings: ResidenceRequestBuilding[] = request.buildings?.length
    ? request.buildings
    : [...new Set(request.lots.map((l) => l.batiment))].map(
        (label) => parseStructureLabel(label) ?? { type: "Bâtiment", name: label }
      )
  return buildings.map((b) => ({ ...b, label: structureLabel(b) }))
}

// Compte du demandeur : uid vérifié à l'envoi (formulaire connecté), sinon
// recherche par email pour les premières demandes envoyées sans connexion.
// null = aucun compte, la demande ne peut pas être validée.
export async function requesterAccountUid(request: ResidenceRequest): Promise<string | null> {
  if (request.requester.uid) return request.requester.uid
  if (!request.requester.email) return null
  return (await findUserByEmail(request.requester.email))?.uid ?? null
}

// Lots du demandeur en clair (« Bâtiment A · 12, Bâtiment A · 13 »).
export function requesterLotsLabel(request: ResidenceRequest): string {
  return (request.requesterLots ?? []).map((l) => `${l.batiment} · ${l.lot}`).join(", ")
}

const lotKey = (batiment: string, lot: string) => `${batiment.toLowerCase()}|${lot.toLowerCase()}`

// Clés bâtiment|numéro des lots dont le demandeur devient propriétaire : ceux
// qu'il a désignés, plus les lots rattachés à l'un d'eux (parking, cave...),
// qui suivent toujours le propriétaire de leur lot principal.
export function requesterOwnedLotKeys(request: ResidenceRequest): Set<string> {
  const keys = new Set((request.requesterLots ?? []).map((l) => lotKey(l.batiment, l.lot)))
  for (const lot of request.lots) {
    if (lot.parent && keys.has(lotKey(lot.parent.batiment, lot.parent.lot))) keys.add(lotKey(lot.batiment, lot.lot))
  }
  return keys
}

// Adresses complémentaires du registre (autres entrées), souvent abrégées
// (« 319 av de vert bois 34090 Montpellier ») : normalisées par la BAN et
// gardées seulement si elle les reconnaît sans ambiguïté - deviennent
// Residence.alternateAddresses, que la recherche de résidence de l'app
// accepte comme l'adresse principale.
async function rnicAlternateAddresses(rnic: RnicCopro | null | undefined, main: Address): Promise<Address[]> {
  const sameAs = (a: Address, b: Address) =>
    a.street.toLowerCase() === b.street.toLowerCase() && a.zipCode === b.zipCode
  const addresses: Address[] = []
  for (const raw of rnic?.adressesComplementaires ?? []) {
    try {
      const response = await fetch(`https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(raw)}&limit=1`)
      if (!response.ok) continue
      const data = (await response.json()) as {
        features?: { properties: { score?: number; type?: string; name?: string; postcode?: string; city?: string } }[]
      }
      const p = data.features?.[0]?.properties
      if (!p || (p.score ?? 0) < 0.6 || p.type !== "housenumber" || !p.name || !p.postcode || !p.city) continue
      const address: Address = { street: p.name, complement: "", zipCode: p.postcode, city: p.city, codeQualite: "60" }
      if (!sameAs(address, main) && !addresses.some((a) => sameAs(a, address))) addresses.push(address)
    } catch {
      // BAN injoignable : adresse ignorée, ajoutable depuis la fiche résidence.
    }
  }
  return addresses
}

// Référence de lot unique dans la résidence (importLots/lotImportExport
// supposent refLot unique) : le numéro seul, préfixé du bâtiment uniquement
// quand le même numéro existe dans plusieurs bâtiments.
export function lotRefs(lots: ResidenceRequest["lots"]): string[] {
  const count = new Map<string, number>()
  for (const lot of lots) count.set(lot.lot.toLowerCase(), (count.get(lot.lot.toLowerCase()) ?? 0) + 1)
  return lots.map((lot) => ((count.get(lot.lot.toLowerCase()) ?? 0) > 1 ? `${lot.batiment}-${lot.lot}` : lot.lot))
}

// Mail best effort via send_email_callable (même canal que
// sendCsMemberInviteEmail, lib/residences.ts) : la décision est déjà
// enregistrée, un échec d'envoi ne la remet pas en cause.
async function notifyRequester(to: string, subject: string, body: string, html?: string): Promise<boolean> {
  try {
    const call = httpsCallable<{ to: string; subject: string; body: string; html?: string }, { success: boolean }>(
      functions,
      "send_email_callable"
    )
    return (await call({ to, subject, body, html })).data.success
  } catch (err) {
    console.error("notifyRequester: échec de l'envoi", err)
    return false
  }
}

// Mails au demandeur : gabarit commun (lib/emailTemplate.ts). Nom et
// adresse saisis par le demandeur (formulaire public) : échappés.
function residenceOpenedEmailHtml(firstName: string, residence: ResidenceRequest["residence"], lotsLabel: string): string {
  const { street, complement, zipCode, city } = residence.address
  const addressLines = [street, complement, `${zipCode} ${city}`.trim()].filter(Boolean).map(escapeHtml)
  return konodalEmailHtml({
    title: "Votre résidence est ouverte",
    bodyHtml: `
            <p>Bonjour ${escapeHtml(firstName)},</p>
            <p>Bonne nouvelle : votre demande a été validée, la résidence est maintenant ouverte sur Konodal.</p>
            <div>
                <h2 style="margin:16px 0 4px; font-size:18px; color:#1e2620;">${escapeHtml(residence.name)}</h2>
                <p>${addressLines.join("<br>")}</p>
            </div>
            <div style="background-color: #E3EDDF; border-radius: 8px; padding: 14px 18px; margin: 20px 0;">
                <p style="margin: 0 0 6px;"><strong>Votre rôle : membre du conseil syndical</strong></p>
                <p style="margin: 0 0 6px;">Dans l'application, vous pouvez désormais :</p>
                <ul style="margin: 0; padding-left: 20px;">
                    <li>publier les communications officielles et modérer le fil de la résidence ;</li>
                    <li>suivre les signalements des résidents et les interventions des prestataires ;</li>
                    <li>tenir à jour les bâtiments et les lots, et ajouter les autres membres du conseil syndical.</li>
                </ul>
                ${lotsLabel ? `<p style="margin: 10px 0 0;">Vous êtes rattaché comme propriétaire à votre lot : <strong>${escapeHtml(lotsLabel)}</strong>.</p>` : ""}
            </div>
            <p>Connectez-vous à l'application pour retrouver votre résidence et inviter vos voisins à la rejoindre.</p>
        ${emailButtonHtml(APP_URL, "Ouvrir Konodal")}
        <p>
            Pour faire connaître Konodal dans votre immeuble, le kit d'affichage (sticker, flyer, triptyque) est disponible sur
            <a href="${KIT_URL}" style="color: ${EMAIL_GREEN};">konodal.com/kit</a>.
        </p>
        ${emailContactHtml}`,
  })
}

function residenceRejectedEmailHtml(firstName: string, residenceName: string, reason: string): string {
  return konodalEmailHtml({
    title: "Votre demande d'inscription",
    bodyHtml: `
            <p>Bonjour ${escapeHtml(firstName)},</p>
            <p>Nous n'avons pas pu donner suite à votre demande d'inscription de la résidence <strong>${escapeHtml(residenceName)}</strong>${reason ? " :" : "."}</p>
            ${reason ? `<div style="border-left: 3px solid ${EMAIL_GREEN}; padding: 4px 12px; margin: 16px 0; color: #555555;">${textToHtml(reason)}</div>` : ""}
        ${emailContactHtml}`,
  })
}

function requestMessageEmailHtml(firstName: string, body: string): string {
  return konodalEmailHtml({
    title: "Votre demande d'inscription",
    bodyHtml: `
            ${/^\s*bonjour/i.test(body) ? "" : `<p>Bonjour ${escapeHtml(firstName)},</p>`}
            ${textToHtml(body)}
        ${emailContactHtml}`,
  })
}

// Crée la résidence (offre gratuite : pas de geranceRef, tantièmes à 0, pas
// de clés de charge), un bâtiment par libellé distinct et les lots - mêmes
// champs que createResidence (lib/residences.ts), createStructure
// (lib/structures.ts) et createLot (lib/lots.ts). Le demandeur devient
// propriétaire des lots qu'il a désignés (idProprietaire dès la création :
// sync_lot_tenants crée users/{uid}/lots/{lotId}, isApprovedLot) et membre
// du CS (csmembers, synchronisé vers users/{uid}.csMemberResidencesIds par
// sync_cs_member_residences) ; totalLot est recalculé par sync_lot_count à
// l'écriture des lots. csmembers est posé APRÈS la création, par une mise à
// jour : notifyCsMemberAdded (functions/index.js) ne réagit qu'aux mises à
// jour, et c'est elle qui prévient le demandeur de son rôle dans l'app
// (notification « Ajouté au conseil syndical » + push).
// Fiche du registre national (rnic) recopiée sur la résidence, avec ses
// coordonnées (lat/lng) et ses autres adresses (alternateAddresses).
// `residence` : nom et adresse éventuellement corrigés depuis la page
// d'examen (ResidenceRequestDetailPage) avant validation - enregistrés aussi
// sur la demande pour garder trace de ce qui a été réellement créé.
// Rattachements (lot.parent) écrits dès la création (parentLotId +
// groupedWithParent, comme linkLot/importLots) : ids générés d'avance, lots
// principaux écrits avant les lots rattachés pour que sync_lot_tenants
// trouve le parent déjà en base.
export async function approveResidenceRequest(
  request: ResidenceRequest,
  processedBy: string,
  residence: ResidenceRequest["residence"] = request.residence
): Promise<{ residenceId: string; csMemberUid: string | null; emailSent: boolean }> {
  const csMemberUid = await requesterAccountUid(request)
  if (!csMemberUid) {
    throw new Error("demande sans compte Konodal : la résidence n'aurait aucun membre du CS")
  }

  // Jamais de résidence sans au moins un bâtiment et un lot (déjà exigé par
  // submit_residence_request, revérifié ici avant toute écriture).
  const buildings = requestBuildings(request)
  if (!buildings.length || !request.lots?.length) {
    throw new Error("demande sans bâtiment ou sans lot : la résidence ne peut pas être créée")
  }

  const residenceRef = doc(collection(db, "residences"))
  const refs = lotRefs(request.lots)
  const lotIds = request.lots.map(() => doc(collection(db, "residences", residenceRef.id, "lots")).id)
  const idByKey = new Map(request.lots.map((l, i) => [lotKey(l.batiment, l.lot), lotIds[i]]))
  const ownedKeys = requesterOwnedLotKeys(request)
  const orderedLots = request.lots
    .map((lot, order) => ({ lot, order }))
    .sort((a, b) => Number(!!a.lot.parent) - Number(!!b.lot.parent))

  const address: Address = { ...residence.address, codeQualite: "60" }
  const rnic = request.rnic ?? null
  const alternateAddresses = await rnicAlternateAddresses(rnic, address)
  const geo =
    typeof rnic?.latitude === "number" && typeof rnic?.longitude === "number"
      ? { lat: rnic.latitude, lng: rnic.longitude }
      : null

  type BatchOperation = (batch: ReturnType<typeof writeBatch>) => void
  const operations: BatchOperation[] = [
    (batch) =>
      batch.set(residenceRef, {
        name: residence.name,
        address,
        totalLot: 0,
        csmembers: [],
        ...(rnic ? { rnic } : {}),
        ...(geo ?? {}),
        ...(alternateAddresses.length ? { alternateAddresses } : {}),
      }),
    ...buildings.map(
      ({ type, name }, order): BatchOperation =>
        (batch) =>
          batch.set(doc(collection(db, "residences", residenceRef.id, "structures")), {
            name,
            type,
            etage: [],
            hasUnderground: false,
            elements: [],
            order,
            hasDifferentSyndic: false,
            syndicAgency: null,
            geranceRef: null,
          })
    ),
    ...orderedLots.map(
      ({ lot, order }): BatchOperation =>
        (batch) => {
          const id = lotIds[order]
          const parentLotId = lot.parent ? idByKey.get(lotKey(lot.parent.batiment, lot.parent.lot)) : undefined
          batch.set(doc(db, "residences", residenceRef.id, "lots", id), {
            id,
            refLot: refs[order],
            batiment: lot.batiment,
            lot: lot.lot,
            typeLot: lot.typeLot,
            isLinkable: defaultIsLinkableForType(lot.typeLot),
            order,
            tantiemes: 0,
            idProprietaire: ownedKeys.has(lotKey(lot.batiment, lot.lot)) ? [csMemberUid] : [],
            ...(parentLotId ? { parentLotId, groupedWithParent: true } : {}),
          })
        }
    ),
  ]
  // La résidence est écrite dans le premier lot d'écritures (elle précède
  // structures et lots) ; chunk à 400 comme importLots (limite Firestore 500).
  for (let i = 0; i < operations.length; i += 400) {
    const batch = writeBatch(db)
    operations.slice(i, i + 400).forEach((operation) => operation(batch))
    await batch.commit()
  }
  await updateDoc(residenceRef, { csmembers: [csMemberUid] })

  await updateDoc(doc(requestsCollection, request.id), {
    status: "approved",
    residence,
    residenceId: residenceRef.id,
    csMemberUid,
    processedBy,
    processedAt: serverTimestamp(),
  })

  const lotsLabel = requesterLotsLabel(request)
  const emailSent = await notifyRequester(
    request.requester.email,
    `Votre résidence ${residence.name} est ouverte sur Konodal`,
    `Bonjour ${request.requester.firstName},\n\n` +
      `Bonne nouvelle : la résidence ${residence.name} est maintenant ouverte sur Konodal.\n\n` +
      "Votre rôle : vous en êtes membre du conseil syndical. Dans l'application, vous pouvez publier les " +
      "communications officielles, suivre les signalements et les interventions, tenir à jour les bâtiments " +
      "et les lots, et ajouter les autres membres du conseil syndical.\n\n" +
      (lotsLabel ? `Vous êtes rattaché comme propriétaire à votre lot : ${lotsLabel}.\n\n` : "") +
      "Invitez vos voisins à la rejoindre sur app.konodal.com : le kit d'affichage (sticker, flyer, triptyque) " +
      "est disponible sur konodal.com/kit.\n\nL'équipe Konodal",
    residenceOpenedEmailHtml(request.requester.firstName, residence, lotsLabel)
  )
  return { residenceId: residenceRef.id, csMemberUid, emailSent }
}

export async function rejectResidenceRequest(
  request: ResidenceRequest,
  reason: string,
  processedBy: string
): Promise<{ emailSent: boolean }> {
  await updateDoc(doc(requestsCollection, request.id), {
    status: "rejected",
    rejectionReason: reason,
    processedBy,
    processedAt: serverTimestamp(),
  })
  const emailSent = await notifyRequester(
    request.requester.email,
    `Votre demande d'inscription pour ${request.residence.name}`,
    `Bonjour ${request.requester.firstName},\n\n` +
      `Nous n'avons pas pu donner suite à votre demande d'inscription de la résidence ${request.residence.name}` +
      (reason ? ` : ${reason}` : ".") +
      "\n\nPour toute question, répondez simplement à cet email ou écrivez-nous à contact@konodal.com.\n\nL'équipe Konodal",
    residenceRejectedEmailHtml(request.requester.firstName, request.residence.name, reason)
  )
  return { emailSent }
}

// Email libre au demandeur pour obtenir des informations complémentaires,
// gardé dans l'historique de la demande (messages) même si l'envoi échoue
// (emailSent=false) pour que l'échec reste visible.
export async function sendRequestEmail(
  request: ResidenceRequest,
  subject: string,
  body: string,
  sentBy: string
): Promise<boolean> {
  const emailSent = await notifyRequester(
    request.requester.email,
    subject,
    body,
    requestMessageEmailHtml(request.requester.firstName, body)
  )
  await updateDoc(doc(requestsCollection, request.id), {
    messages: arrayUnion({ subject, body, sentAt: Timestamp.now(), sentBy, emailSent }),
  })
  return emailSent
}

// Pièce ajoutée depuis le BO (document reçu par email...) - même dossier
// que les règles Storage réservent au superAdmin (residenceRequestFiles).
export async function addRequestAttachment(request: ResidenceRequest, file: File): Promise<void> {
  const safeName = file.name
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^\w.-]+/g, "_")
    .slice(-80)
  const path = `residenceRequestFiles/${request.id}/${Date.now()}-${safeName}`
  await uploadBytes(ref(storage, path), file, { contentType: file.type || undefined })
  const attachment: ResidenceRequestAttachment = {
    path,
    name: file.name,
    size: file.size,
    contentType: file.type,
    addedBy: "backoffice",
    addedAt: Timestamp.now(),
  }
  await updateDoc(doc(requestsCollection, request.id), { attachments: arrayUnion(attachment) })
}

export function requestAttachmentUrl(attachment: ResidenceRequestAttachment): Promise<string> {
  return getDownloadURL(ref(storage, attachment.path))
}
