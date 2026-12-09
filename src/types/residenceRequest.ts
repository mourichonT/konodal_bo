import type { Timestamp } from "firebase/firestore"

// Demande d'inscription de résidence envoyée depuis le formulaire public
// konodal.com (konodal_web/inscription-residence.html), écrite par
// submit_residence_request (functions_python/main.py) - offre gratuite
// uniquement : ni tantièmes, ni syndic, ni vote.
export type ResidenceRequestStatus = "pending" | "approved" | "rejected"

export type ResidenceRequestBuilding = {
  type: string
  name: string
}

export type ResidenceRequestLot = {
  batiment: string
  lot: string
  typeLot: string
  // Lot principal auquel ce lot dépendant (parking, cave...) est rattaché,
  // désigné par bâtiment + numéro (aucun id avant création) - devient
  // Lot.parentLotId à la validation.
  parent?: { batiment: string; lot: string } | null
}

// Pièce jointe de contexte (règlement, tantièmes, plan de masse...) - fichier
// Storage : residenceRequestUploads/{uid}/... (envoyé par le demandeur depuis
// le formulaire) ou residenceRequestFiles/{requestId}/... (ajouté depuis le BO).
export type ResidenceRequestAttachment = {
  path: string
  name: string
  size: number
  contentType: string
  addedBy: "requester" | "backoffice"
  addedAt?: Timestamp
}

// Fiche du registre national d'immatriculation des copropriétés (RNIC, Anah,
// open data data.gouv.fr) choisie par le demandeur dans le formulaire, relue
// côté serveur (_rnic_record, functions_python/main.py) : gardée sur la
// demande puis recopiée sur la résidence à la validation (Residence.rnic).
// verified=false : registre injoignable à l'envoi, seul le numéro est connu.
// Dates au format AAAA-MM-JJ, comme dans le registre.
export type RnicCopro = {
  numeroImmatriculation: string
  verified: boolean
  nomUsage?: string | null
  adresseReference?: string | null
  adressesComplementaires?: string[]
  codeInsee?: string | null
  latitude?: number | null
  longitude?: number | null
  dateImmatriculation?: string | null
  dateDerniereMaj?: string | null
  dateReglementCopropriete?: string | null
  periodeConstruction?: string | null
  // "professionnel" | "bénévole" | "coopératif" | null (non connu)
  typeSyndic?: string | null
  // Syndic professionnel seulement (l'identité d'un bénévole n'est pas publiée).
  syndic?: { raisonSociale: string | null; siret: string | null; commune: string | null } | null
  mandatEnCours?: string | null
  dateFinDernierMandat?: string | null
  nombreTotalLots?: number | null
  nombreLotsHabitationBureauxCommerces?: number | null
  nombreLotsHabitation?: number | null
  nombreLotsStationnement?: number | null
  residenceService?: boolean
  syndicatCooperatif?: boolean
  numeroImmatriculationPrincipal?: string | null
  nombreAsl?: number | null
  nombreAful?: number | null
  nombreUnionsSyndicats?: number | null
  referencesCadastrales?: string[]
}

// Email envoyé au demandeur depuis la page d'examen (send_email_callable,
// depuis support@konodal.com - les réponses arrivent dans cette boîte).
export type ResidenceRequestMessage = {
  subject: string
  body: string
  sentAt: Timestamp
  sentBy: string
  emailSent: boolean
}

export type ResidenceRequest = {
  id: string
  status: ResidenceRequestStatus
  plan: "gratuit"
  source: "web"
  createdAt: Timestamp | null
  requester: {
    // Compte Konodal connecté qui a envoyé la demande (vérifié côté serveur,
    // submit_residence_request) - absent des toutes premières demandes,
    // envoyées sans connexion.
    uid?: string
    firstName: string
    lastName: string
    email: string
    phone: string
    role: string
  }
  residence: {
    name: string
    address: {
      street: string
      complement: string
      zipCode: string
      city: string
    }
  }
  // Bâtiments déclarés, dans l'ordre de saisie - modèle StructureResidence
  // (type + nom, ex : "Bâtiment" + "A") ; Lot.batiment en reprend le libellé
  // "<type> <nom>" (structureLabel). Un bâtiment peut n'avoir aucun lot.
  // Absent des toutes premières demandes : déduit des lots.
  buildings?: ResidenceRequestBuilding[]
  lots: ResidenceRequestLot[]
  // Lots dont le demandeur se déclare propriétaire (bâtiment + numéro, lots
  // non rattachés de la demande) : il y est rattaché à la validation. Absent
  // des demandes envoyées avant le 08/12/2026.
  requesterLots?: { batiment: string; lot: string }[]
  // Copropriété retrouvée dans le registre national ; null si le demandeur
  // n'en a pas choisi (introuvable, ou demande antérieure).
  rnic?: RnicCopro | null
  attachments?: ResidenceRequestAttachment[]
  messages?: ResidenceRequestMessage[]
  // Renseignés au traitement (BO, lib/residenceRequests.ts).
  residenceId?: string
  csMemberUid?: string | null
  rejectionReason?: string
  processedBy?: string
  processedAt?: Timestamp
}
