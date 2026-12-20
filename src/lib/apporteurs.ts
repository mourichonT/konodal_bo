import { httpsCallable } from "firebase/functions"
import {
  collection,
  deleteField,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  where,
  type DocumentData,
  type Query,
  type Unsubscribe,
} from "firebase/firestore"
import { ref, uploadBytesResumable } from "firebase/storage"
import { db, functions, storage } from "@/firebase"

// Apporteurs d'affaires (functions_python/apporteurs.py, 2026-11-21) :
// comptes invités par un superAdmin, qui apportent des syndics et des
// résidences avec une offre gratuite de 3 mois au plus. Le contact apporté
// confirme sa demande par mail, puis un superAdmin valide. Commission :
// 15 % des paiements encaissés pendant 12 mois, en crédits (1 crédit =
// 1 €), échangés contre des cartes cadeaux. Écrans : maquette « Apporteurs
// Affaires BO Konodal » (2026-11-22).

export const OFFER_MAX_MONTHS = 3
export const COMMISSION_RATE = 0.15
export const COMMISSION_MONTHS = 12
// Même version que CONTRAT_VERSION côté serveur : à changer avec le texte
// du contrat (ApporteurContrat), pour le faire accepter de nouveau.
export const CONTRAT_VERSION = "2026-11-21"
export const SUPPORT_EMAIL = "support@konodal.com"

export type Apporteur = {
  uid: string
  email: string
  prenom: string
  nom: string
  telephone: string
  societe: string
  siret: string
  statut: "actif" | "suspendu"
  contrat: { version: string; acceptedAt: Date | null } | null
  credits: { solde: number; gagnes: number; depenses: number }
  createdAt: Date | null
}

// Adresse saisie pour un apport (même forme que residences/{id}.address,
// sans le code qualité).
export type ApportAddress = { street: string; zipCode: string; city: string }

export type ApportStatut = "attente_confirmation" | "soumis" | "refuse" | "valide" | "cree"

export const APPORT_STATUT_LABELS: Record<ApportStatut, string> = {
  attente_confirmation: "En attente de confirmation",
  soumis: "À valider",
  refuse: "Refusé",
  valide: "Validé",
  cree: "Créé sur Konodal",
}

export type ApportDocumentKind = "reglement" | "etat_descriptif" | "emargement" | "autre"

export const DOCUMENT_KIND_LABELS: Record<ApportDocumentKind, string> = {
  reglement: "Règlement de copropriété",
  etat_descriptif: "État descriptif de division",
  emargement: "Feuille d'émargement",
  autre: "Autre document",
}

export type ApportContact = { name: string; role: string; email: string; telephone: string }

export type Apport = {
  id: string
  apporteurId: string
  apporteurName: string
  kind: "syndic" | "residence"
  statut: ApportStatut
  offreMois: number
  note: string
  contact: ApportContact
  confirmation: { envoyeLe: Date | null; expireLe: Date | null; envois: number; confirmeLe: Date | null }
  // Suivi du client (étape 2 : souscription, paiements, crédits).
  suivi: {
    offreJusquau: Date | null
    premierPaiementLe: Date | null
    moisCommission: number
    creditsGagnes: number
    finGainsLe: Date | null
  }
  targetId: string | null
  refusalReason: string
  doublonsPossibles: string[]
  syndic?: {
    name: string
    siret: string
    address: ApportAddress
    contactName: string
    email: string
    telephone: string
    responsableLegal: string
  }
  residence?: {
    name: string
    address: ApportAddress
    syndicName: string
    importId: string
    documents: { name: string; path: string; size: number; kind: ApportDocumentKind }[]
  }
  createdAt: Date | null
  decidedAt: Date | null
}

// --- Cartes cadeaux (maquette « Échanger mes crédits ») : catégories et
// montants fixes, mêmes valeurs que CARTE_CATEGORIES / CARTE_MONTANTS côté
// serveur. La carte part par mail avec son code ; en mode manuel, Konodal
// l'achète puis en saisit le code (statut a_envoyer d'ici là).
export const CARTE_CATEGORIES = [
  { id: "multi", label: "Multi-enseignes", sub: "Valable dans de nombreuses boutiques" },
  { id: "maison", label: "Bricolage & maison", sub: "Magasins de bricolage" },
  { id: "culture", label: "Culture & loisirs", sub: "Livres, musique, sorties" },
  { id: "courses", label: "Supermarchés", sub: "Courses du quotidien" },
  { id: "mode", label: "Mode", sub: "Vêtements et chaussures" },
  { id: "voyages", label: "Voyages", sub: "Séjours et billets" },
] as const

export type CarteCategorie = (typeof CARTE_CATEGORIES)[number]["id"]

export const CARTE_MONTANTS = [20, 50, 100, 200, 1000] as const

// config/cartesCadeaux.fournisseur : null = échange « bientôt disponible ».
export type CartesFournisseur = "simulation" | "manuel" | null

export type CarteStatut = "a_envoyer" | "envoyee" | "annulee"

export type CarteCadeau = {
  id: string
  apporteurId: string
  apporteurName: string
  apporteurEmail: string
  categorie: string
  label: string
  montant: number
  statut: CarteStatut
  fournisseur: string
  livraison: { code: string; lien: string; pin: string; expireLe: string | null; le: Date | null } | null
  annulation: { motif: string; le: Date | null } | null
  createdAt: Date | null
}

export type MouvementType = "commission" | "carte" | "remboursement" | "ajustement"

// Une variation de crédits. Commission (étape 2) : apport concerné,
// période payée (« paiement de novembre ») et paiement HT du client.
export type Mouvement = {
  id: string
  type: MouvementType
  montant: number
  libelle: string
  apportId: string | null
  apportName: string
  periode: string
  paiement: number | null
  createdAt: Date | null
}

function toDate(value: unknown): Date | null {
  if (value instanceof Date) return value
  return value && typeof (value as { toDate?: unknown }).toDate === "function"
    ? (value as { toDate: () => Date }).toDate()
    : null
}

function toApporteur(id: string, data: DocumentData): Apporteur {
  const contrat = data.contrat as { version?: string; acceptedAt?: unknown } | null | undefined
  return {
    uid: id,
    email: (data.email as string) ?? "",
    prenom: (data.prenom as string) ?? "",
    nom: (data.nom as string) ?? "",
    telephone: (data.telephone as string) ?? "",
    societe: (data.societe as string) ?? "",
    siret: (data.siret as string) ?? "",
    statut: data.statut === "suspendu" ? "suspendu" : "actif",
    contrat: contrat?.version ? { version: contrat.version, acceptedAt: toDate(contrat.acceptedAt) } : null,
    credits: {
      solde: Number(data.credits?.solde ?? 0),
      gagnes: Number(data.credits?.gagnes ?? 0),
      depenses: Number(data.credits?.depenses ?? 0),
    },
    createdAt: toDate(data.createdAt),
  }
}

function toApport(id: string, data: DocumentData): Apport {
  const contact = (data.contact ?? {}) as Partial<ApportContact>
  const confirmation = (data.confirmation ?? {}) as Record<string, unknown>
  const suivi = (data.suivi ?? {}) as Record<string, unknown>
  const syndic = data.syndic as Apport["syndic"]
  return {
    ...(data as Omit<Apport, "id" | "createdAt" | "decidedAt" | "contact" | "confirmation" | "suivi">),
    id,
    note: (data.note as string) ?? "",
    // Apports d'avant la confirmation par le contact : le contact du syndic.
    contact: {
      name: contact.name ?? syndic?.contactName ?? "",
      role: contact.role ?? "",
      email: contact.email ?? syndic?.email ?? "",
      telephone: contact.telephone ?? syndic?.telephone ?? "",
    },
    confirmation: {
      envoyeLe: toDate(confirmation.envoyeLe),
      expireLe: toDate(confirmation.expireLe),
      envois: Number(confirmation.envois ?? 0),
      confirmeLe: toDate(confirmation.confirmeLe),
    },
    suivi: {
      offreJusquau: toDate(suivi.offreJusquau),
      premierPaiementLe: toDate(suivi.premierPaiementLe),
      moisCommission: Number(suivi.moisCommission ?? 0),
      creditsGagnes: Number(suivi.creditsGagnes ?? 0),
      finGainsLe: toDate(suivi.finGainsLe),
    },
    refusalReason: (data.refusalReason as string) ?? "",
    doublonsPossibles: (data.doublonsPossibles as string[]) ?? [],
    createdAt: toDate(data.createdAt),
    decidedAt: toDate(data.decidedAt),
  }
}

export function apporteurDisplayName(a: Pick<Apporteur, "prenom" | "nom" | "email">): string {
  return [a.prenom, a.nom].filter(Boolean).join(" ") || a.email
}

export function apportName(a: Apport): string {
  return a.syndic?.name ?? a.residence?.name ?? "—"
}

export function apportCity(a: Apport): string {
  return (a.syndic?.address ?? a.residence?.address)?.city ?? ""
}

export function offreLabel(months: number): string {
  return months === 0 ? "Aucune" : `${months} mois offert${months > 1 ? "s" : ""}`
}

export const frDate = (d: Date | null | undefined) => (d ? d.toLocaleDateString("fr-FR") : "")

// --- Où en est un apport (maquette : statuts, filtres, frise)

export type ApportEtat = "attente" | "non_confirme" | "validation" | "refuse" | "bienvenue" | "client"
export type ApportGroupe = "client" | "progress" | "closed" | "refused"

export const ETATS: Record<ApportEtat, { label: string; bg: string; fg: string; groupe: ApportGroupe }> = {
  client: { label: "Client actif", bg: "oklch(94% 0.05 160)", fg: "oklch(36% 0.11 160)", groupe: "client" },
  bienvenue: { label: "Offre de bienvenue", bg: "oklch(95% 0.01 250)", fg: "oklch(40% 0.06 250)", groupe: "progress" },
  validation: { label: "Validation Konodal", bg: "oklch(95% 0.03 300)", fg: "oklch(42% 0.1 300)", groupe: "progress" },
  attente: { label: "En attente de confirmation", bg: "oklch(95% 0.06 85)", fg: "oklch(42% 0.12 70)", groupe: "progress" },
  non_confirme: { label: "Non confirmé", bg: "oklch(94% 0.004 100)", fg: "oklch(45% 0.01 150)", groupe: "closed" },
  refuse: { label: "Refusé", bg: "oklch(95% 0.03 25)", fg: "oklch(45% 0.13 25)", groupe: "refused" },
}

export function apportEtat(a: Apport, now = new Date()): ApportEtat {
  if (a.statut === "attente_confirmation") {
    return a.confirmation.expireLe && a.confirmation.expireLe <= now ? "non_confirme" : "attente"
  }
  if (a.statut === "soumis" || a.statut === "valide") return "validation"
  if (a.statut === "refuse") return "refuse"
  return a.suivi.premierPaiementLe ? "client" : "bienvenue"
}

// Libellé de l'état « bienvenue » sans mois offerts : client inscrit, en
// attente de son premier paiement.
export function etatLabel(a: Apport, etat = apportEtat(a)): string {
  if (etat === "bienvenue" && a.offreMois === 0) return "Inscrit sur Konodal"
  return ETATS[etat].label
}

// Colonne « Commission » quand le client ne rapporte pas encore.
export function commissionHint(a: Apport, etat = apportEtat(a)): string {
  if (etat === "non_confirme" || etat === "refuse") return "—"
  if (etat === "bienvenue" && a.suivi.offreJusquau) return `Offert jusqu’au ${frDate(a.suivi.offreJusquau)}`
  return "Démarre au 1er euro payé"
}

export function commissionLeft(a: Apport): string {
  const m = Math.min(a.suivi.moisCommission, COMMISSION_MONTHS)
  return `Mois ${m} sur ${COMMISSION_MONTHS} · encore ${COMMISSION_MONTHS - m} mois`
}

export function commissionProgress(a: Apport): number {
  return Math.round((Math.min(a.suivi.moisCommission, COMMISSION_MONTHS) / COMMISSION_MONTHS) * 100)
}

export type ApportStep = { label: string; when: string; state: "done" | "current" | "todo" | "refused" }

function daysAgo(d: Date | null, now: Date): string {
  if (!d) return ""
  const days = Math.max(0, Math.round((now.getTime() - d.getTime()) / 86_400_000))
  return days === 0 ? "aujourd’hui" : `il y a ${days} jour${days > 1 ? "s" : ""}`
}

// Frise « Où en est cet apport ? » : ce que l'apporteur a fait, ce que le
// contact a fait, ce que Konodal a fait, ce qu'il gagne.
export function apportSteps(a: Apport, now = new Date()): ApportStep[] {
  const etat = apportEtat(a, now)
  const who = a.contact.name.split(" ")[0] || "Votre contact"
  const lui = a.kind === "syndic" ? "le cabinet" : "la résidence"
  const offre = offreLabel(a.offreMois)
  const presented = { label: `Vous avez présenté ${lui}`, when: frDate(a.createdAt) }
  const s = (label: string, when: string, state: ApportStep["state"]): ApportStep => ({ label, when, state })
  const valide = a.kind === "syndic" ? "Konodal a validé l’apport et envoyé son offre" : "Konodal a créé la résidence"
  if (etat === "attente") {
    return [
      s(presented.label, presented.when, "done"),
      s(`${who} doit confirmer sa demande par mail`, `mail envoyé ${daysAgo(a.confirmation.envoyeLe, now)}`, "current"),
      s("Konodal valide votre apport", "à venir", "todo"),
      s("Il souscrit une offre Konodal", `à venir · ${offre}`, "todo"),
      s("Premier paiement : vous commencez à gagner 15 %", "à venir", "todo"),
    ]
  }
  if (etat === "non_confirme") {
    return [
      s(presented.label, presented.when, "done"),
      s(`${who} n’a pas confirmé sa demande`, `le lien a expiré le ${frDate(a.confirmation.expireLe)}`, "refused"),
    ]
  }
  const confirmed = s(`${who} a confirmé sa demande par mail`, frDate(a.confirmation.confirmeLe), "done")
  if (etat === "validation") {
    return [
      s(presented.label, presented.when, "done"),
      confirmed,
      s("Konodal valide votre apport", "en cours", "current"),
      s("Il souscrit une offre Konodal", `à venir · ${offre}`, "todo"),
      s("Premier paiement : vous commencez à gagner 15 %", "à venir", "todo"),
    ]
  }
  if (etat === "refuse") {
    return [
      s(presented.label, presented.when, "done"),
      ...(a.confirmation.confirmeLe ? [confirmed] : []),
      s("Konodal n’a pas retenu cet apport", a.refusalReason || frDate(a.decidedAt), "refused"),
    ]
  }
  const validated = s(valide, frDate(a.decidedAt), "done")
  if (etat === "bienvenue") {
    return [
      s(presented.label, presented.when, "done"),
      confirmed,
      validated,
      a.suivi.offreJusquau
        ? s("Ses mois offerts sont en cours", `jusqu’au ${frDate(a.suivi.offreJusquau)}`, "current")
        : s("Il souscrit une offre Konodal", offre, "current"),
      s("Premier paiement : vous commencez à gagner 15 %", "à venir", "todo"),
    ]
  }
  return [
    s(presented.label, presented.when, "done"),
    confirmed,
    validated,
    s("Premier paiement reçu", frDate(a.suivi.premierPaiementLe), "done"),
    s("Vous gagnez 15 % de chaque paiement", `mois ${a.suivi.moisCommission} sur ${COMMISSION_MONTHS}`, "current"),
    s("Fin de vos gains sur ce client", a.suivi.finGainsLe ? `le ${frDate(a.suivi.finGainsLe)}` : "après 12 mois", "todo"),
  ]
}

// Crédits gagnés ce mois-ci (commissions).
export function thisMonthCommissions(mouvements: Mouvement[], now = new Date()) {
  return mouvements
    .filter(
      (m) =>
        m.type === "commission" &&
        m.createdAt &&
        m.createdAt.getMonth() === now.getMonth() &&
        m.createdAt.getFullYear() === now.getFullYear()
    )
    .reduce((sum, m) => sum + m.montant, 0)
}

// --- Lectures

export function subscribeToApporteur(
  uid: string,
  onData: (apporteur: Apporteur | null) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, "apporteurs", uid),
    (snap) => onData(snap.exists() ? toApporteur(snap.id, snap.data()) : null),
    (error) => onError?.(error)
  )
}

export function subscribeToApporteurs(
  onData: (apporteurs: Apporteur[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, "apporteurs"),
    (snap) =>
      onData(
        snap.docs
          .map((d) => toApporteur(d.id, d.data()))
          .sort((a, b) => apporteurDisplayName(a).localeCompare(apporteurDisplayName(b)))
      ),
    (error) => onError?.(error)
  )
}

function subscribeToApportQuery(
  q: Query<DocumentData>,
  onData: (apports: Apport[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    q,
    (snap) =>
      onData(
        snap.docs
          .map((d) => toApport(d.id, d.data()))
          .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0))
      ),
    (error) => onError?.(error)
  )
}

// Apports d'un apporteur (lui-même, ou le superAdmin).
export function subscribeToApporteurApports(
  uid: string,
  onData: (apports: Apport[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return subscribeToApportQuery(query(collection(db, "apports"), where("apporteurId", "==", uid)), onData, onError)
}

// Tous les apports (superAdmin).
export function subscribeToAllApports(
  onData: (apports: Apport[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return subscribeToApportQuery(query(collection(db, "apports")), onData, onError)
}

function toCarte(id: string, data: DocumentData): CarteCadeau {
  const livraison = data.livraison as Record<string, unknown> | null | undefined
  const annulation = data.annulation as Record<string, unknown> | null | undefined
  return {
    id,
    apporteurId: (data.apporteurId as string) ?? "",
    apporteurName: (data.apporteurName as string) ?? "",
    apporteurEmail: (data.apporteurEmail as string) ?? "",
    categorie: (data.categorie as string) ?? "",
    label: (data.categorieLabel as string) ?? (data.enseigne as string) ?? "",
    montant: Number(data.montant ?? 0),
    statut: (data.statut as CarteStatut) ?? "a_envoyer",
    fournisseur: (data.fournisseur as string) ?? "",
    livraison: livraison
      ? {
          code: (livraison.code as string) ?? "",
          lien: (livraison.lien as string) ?? "",
          pin: (livraison.pin as string) ?? "",
          expireLe: (livraison.expireLe as string) ?? null,
          le: toDate(livraison.le),
        }
      : null,
    annulation: annulation ? { motif: (annulation.motif as string) ?? "", le: toDate(annulation.le) } : null,
    createdAt: toDate(data.createdAt),
  }
}

function subscribeToCarteQuery(
  q: Query<DocumentData>,
  onData: (cartes: CarteCadeau[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    q,
    (snap) =>
      onData(
        snap.docs
          .map((d) => toCarte(d.id, d.data()))
          .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0))
      ),
    (error) => onError?.(error)
  )
}

// Cartes d'un apporteur (lui-même, ou le superAdmin).
export function subscribeToApporteurCartes(
  uid: string,
  onData: (cartes: CarteCadeau[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return subscribeToCarteQuery(query(collection(db, "cartesCadeaux"), where("apporteurId", "==", uid)), onData, onError)
}

// Cartes à envoyer en mode manuel, tous apporteurs confondus (superAdmin).
export function subscribeToCartesAEnvoyer(
  onData: (cartes: CarteCadeau[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return subscribeToCarteQuery(query(collection(db, "cartesCadeaux"), where("statut", "==", "a_envoyer")), onData, onError)
}

// Mouvements de crédits d'un apporteur, les plus récents d'abord.
export function subscribeToMouvements(
  uid: string,
  onData: (mouvements: Mouvement[]) => void,
  onError?: (error: Error) => void,
  max = 500
): Unsubscribe {
  return onSnapshot(
    query(collection(db, "apporteurs", uid, "mouvements"), orderBy("createdAt", "desc"), limit(max)),
    (snap) =>
      onData(
        snap.docs.map((d) => {
          const data = d.data()
          return {
            id: d.id,
            type: data.type as MouvementType,
            montant: Number(data.montant ?? 0),
            libelle: (data.libelle as string) ?? "",
            apportId: (data.apportId as string) ?? null,
            apportName: (data.apportName as string) ?? "",
            periode: (data.periode as string) ?? "",
            paiement: data.paiement == null ? null : Number(data.paiement),
            createdAt: toDate(data.createdAt),
          }
        })
      ),
    (error) => onError?.(error)
  )
}

export function subscribeToCartesFournisseur(
  onData: (fournisseur: CartesFournisseur) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, "config", "cartesCadeaux"),
    (snap) => {
      const value = snap.data()?.fournisseur
      onData(value === "simulation" || value === "manuel" ? value : null)
    },
    (error) => onError?.(error)
  )
}

// superAdmin (règle config/cartesCadeaux). La simulation est refusée par le
// serveur en prod.
export function saveCartesFournisseur(fournisseur: CartesFournisseur): Promise<void> {
  return setDoc(doc(db, "config", "cartesCadeaux"), { fournisseur: fournisseur ?? deleteField() }, { merge: true })
}

// --- Actions

async function call<Req, Res>(name: string, data: Req): Promise<Res> {
  const fn = httpsCallable<Req, Res>(functions, name, { timeout: 70_000 })
  return (await fn(data)).data
}

// Adresse de ce BO, pour les liens envoyés par mail (invitation, offre,
// confirmation du contact).
function origin(): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}`.replace(/\/$/, "")
}

export function inviteApporteur(input: {
  email: string
  prenom: string
  nom: string
  telephone?: string
  societe?: string
  siret?: string
}): Promise<{ uid: string }> {
  return call("admin_invite_apporteur", { ...input, origin: origin() })
}

export function setApporteurStatut(uid: string, statut: "actif" | "suspendu"): Promise<{ statut: string }> {
  return call("admin_set_apporteur_statut", { uid, statut })
}

export function acceptApporteurContrat(): Promise<{ version: string }> {
  return call("apporteur_accept_contrat", { version: CONTRAT_VERSION })
}

export function submitSyndicApport(input: {
  name: string
  siret: string
  address: ApportAddress
  responsableLegal: string
  contact: ApportContact
  offreMois: number
  consentement: boolean
}): Promise<{ apportId: string }> {
  return call("apporteur_submit_syndic", { ...input, origin: origin() })
}

export function relancerApport(apportId: string): Promise<{ expireLe: string }> {
  return call("apporteur_relancer_apport", { apportId, origin: origin() })
}

export type ApportInvitation = {
  etat: "a_confirmer" | "confirme" | "expire"
  kind: "syndic" | "residence"
  name: string
  city: string
  apporteurPrenom: string
  contactName: string
  offreMois: number
}

// Page publique du contact (sans compte).
export function getApportInvitation(token: string): Promise<ApportInvitation> {
  return call("apport_invitation", { token })
}

export function confirmerApport(token: string): Promise<ApportInvitation> {
  return call("apport_confirmer", { token })
}

export function decideApport(apportId: string, accept: boolean, reason = ""): Promise<{ statut: string }> {
  return call("admin_decide_apport", { apportId, accept, reason, origin: origin() })
}

export function demanderCarte(
  categorie: CarteCategorie,
  montant: number
): Promise<{ carteId: string; solde: number; statut: CarteStatut }> {
  return call("apporteur_demander_carte", { categorie, montant, origin: origin() })
}

export function livrerCarte(
  carteId: string,
  input: { code: string; lien: string; pin: string; expireLe: string }
): Promise<{ statut: string }> {
  return call("admin_livrer_carte", { carteId, ...input, origin: origin() })
}

export function annulerCarte(carteId: string, motif: string): Promise<{ statut: string }> {
  return call("admin_annuler_carte", { carteId, motif })
}

export function ajusterCredits(uid: string, montant: number, motif: string): Promise<{ solde: number }> {
  return call("admin_ajuster_credits", { uid, montant, motif })
}

function safeFileName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\w.-]+/g, "_")
    .slice(-80)
}

export const APPORT_MAX_FILES = 10
export const APPORT_MAX_FILE_BYTES = 60 * 1024 * 1024

// Dépose les PDF dans residenceImports/{id}/ (marqués uploadedBy, cf.
// storage.rules), puis le serveur crée l'apport ; l'import « Créer avec
// Nodo » qui les lit est créé quand le contact confirme.
export async function submitResidenceApport(
  uid: string,
  input: {
    name: string
    address: ApportAddress
    contact: ApportContact
    offreMois: number
    consentement: boolean
    files: { file: File; kind: ApportDocumentKind }[]
  },
  onProgress?: (ratio: number) => void
): Promise<{ apportId: string }> {
  const importId = doc(collection(db, "residenceImports")).id
  const total = input.files.reduce((sum, f) => sum + f.file.size, 0) || 1
  let done = 0
  const entries: { name: string; path: string; kind: ApportDocumentKind }[] = []
  for (const [i, { file, kind }] of input.files.entries()) {
    const path = `residenceImports/${importId}/${i + 1}-${safeFileName(file.name)}`
    const task = uploadBytesResumable(ref(storage, path), file, {
      contentType: "application/pdf",
      customMetadata: { uploadedBy: uid },
    })
    await new Promise<void>((resolve, reject) => {
      task.on("state_changed", (s) => onProgress?.((done + s.bytesTransferred) / total), reject, () => resolve())
    })
    done += file.size
    entries.push({ name: file.name, path, kind })
  }
  return call("apporteur_submit_residence", {
    importId,
    name: input.name,
    address: input.address,
    contact: input.contact,
    offreMois: input.offreMois,
    consentement: input.consentement,
    files: entries,
    origin: origin(),
  })
}
