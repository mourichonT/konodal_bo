import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  updateDoc,
  where,
  type DocumentData,
  type Timestamp,
  type Unsubscribe,
} from "firebase/firestore"
import { getDownloadURL, ref as storageRef } from "firebase/storage"
import { httpsCallable } from "firebase/functions"
import { db, functions, storage } from "@/firebase"

// Boîte mail du syndic reliée au BO (demande de l'utilisateur, 2026-12-17,
// functions_python/boites_syndic.py) : comme dans Konodal Pro, l'agence ou un
// gestionnaire relie sa vraie boîte (mot de passe, mot de passe
// d'application ou connexion Microsoft). Deux modes : relais Konodal
// (d'office, sans boîte : rien ne change) et boîte reliée (la page Messages
// montre en plus les mails de la boîte qui concernent une résidence de
// l'agence, rangés par résidence, et « Tous les mails » lit toute la boîte
// en direct). Lus par l'agence et ses gestionnaires seulement (ni le
// superAdmin, ni les résidents) ; le BO ne change que « lu ».

export type ModeBoite = "mot_de_passe" | "mot_de_passe_application" | "microsoft"

// Boîte reliée (boitesSyndic/{geranceId}/boites/{boiteId}).
export type BoiteSyndic = {
  id: string
  adresse: string
  fournisseur: string
  nom: string
  mode: ModeBoite
  // Accès refusé par la boîte : à relier à nouveau.
  bloquee: boolean
  erreur: string
  par: string
  parNom: string
  depuis: Date | null
  derniereReleve: Date | null
  mails: number
  suite: boolean
}

export type MailContact = { nom: string; email: string }
export type PieceJointe = {
  nom: string
  type: string
  taille: number
  chemin: string
}

// Mail gardé (boitesSyndic/{geranceId}/mails/{mailId}).
export type MailBoite = {
  id: string
  geranceId: string
  boiteId: string
  envoye: boolean
  messageId: string
  fil: string
  de: MailContact[]
  a: MailContact[]
  cc: MailContact[]
  objet: string
  date: Date | null
  extrait: string
  texte: string
  pieces: PieceJointe[]
  // Vide : « Autres mails » (correspondant retenu sans résidence).
  residenceId: string
  residenceNom: string
  residentUid: string
  missionId: string
  missionNumero: string
  // Résident de plusieurs résidences de l'agence, sans résidence citée.
  incertain: boolean
  lu: boolean
}

function toDate(value: unknown): Date | null {
  return value && typeof (value as Timestamp).toDate === "function" ? (value as Timestamp).toDate() : null
}

function str(value: unknown): string {
  return typeof value === "string" ? value : ""
}

function contacts(value: unknown): MailContact[] {
  return Array.isArray(value)
    ? value.map((c) => ({
        nom: str((c as DocumentData)?.nom).trim(),
        email: str((c as DocumentData)?.email).trim(),
      }))
    : []
}

function toBoite(id: string, d: DocumentData): BoiteSyndic {
  const mode = d.mode === "mot_de_passe_application" || d.mode === "microsoft" ? d.mode : "mot_de_passe"
  return {
    id,
    adresse: str(d.adresse),
    fournisseur: str(d.fournisseur),
    nom: str(d.nom),
    mode,
    bloquee: d.statut === "erreur",
    erreur: str(d.erreur),
    par: str(d.par),
    parNom: str(d.parNom),
    depuis: toDate(d.depuis),
    derniereReleve: toDate(d.derniereReleve),
    mails: typeof d.mails === "number" ? d.mails : 0,
    suite: d.suite === true,
  }
}

function toMailBoite(geranceId: string, id: string, d: DocumentData): MailBoite {
  return {
    id,
    geranceId,
    boiteId: str(d.boiteId),
    envoye: d.sens === "envoyes",
    messageId: str(d.messageId),
    fil: str(d.fil),
    de: contacts(d.de),
    a: contacts(d.a),
    cc: contacts(d.cc),
    objet: str(d.objet).trim(),
    date: toDate(d.date),
    extrait: str(d.extrait),
    texte: str(d.texte),
    pieces: Array.isArray(d.pieces)
      ? d.pieces.map((p: DocumentData) => ({
          nom: str(p?.nom),
          type: str(p?.type),
          taille: typeof p?.taille === "number" ? p.taille : 0,
          chemin: str(p?.chemin),
        }))
      : [],
    residenceId: str(d.residenceId),
    residenceNom: str(d.residenceNom).trim(),
    residentUid: str(d.residentUid),
    missionId: str(d.missionId),
    missionNumero: str(d.missionNumero),
    incertain: d.incertain === true,
    lu: d.lu !== false,
  }
}

// Boîtes reliées de l'agence, la plus ancienne d'abord.
export function subscribeToBoites(
  geranceId: string,
  onData: (boites: BoiteSyndic[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, "boitesSyndic", geranceId, "boites"),
    (snap) =>
      onData(
        snap.docs
          .map((d) => toBoite(d.id, d.data()))
          .sort((a, b) => (a.depuis?.getTime() ?? 0) - (b.depuis?.getTime() ?? 0))
      ),
    onError
  )
}

// Derniers mails gardés de l'agence (toutes résidences), du plus récent au
// plus ancien : la page Messages couvre l'activité récente, comme pour les
// messages de l'app (MAILBOX_LIMIT par résidence).
export const BOITE_MAILS_LIMIT = 300

export function subscribeToMailsBoite(
  geranceId: string,
  onData: (mails: MailBoite[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, "boitesSyndic", geranceId, "mails"), orderBy("date", "desc"), limit(BOITE_MAILS_LIMIT)),
    (snap) => onData(snap.docs.map((d) => toMailBoite(geranceId, d.id, d.data()))),
    onError
  )
}

// Pastille « Messages » : au moins un mail de la boîte non lu (le nombre
// exact se lit dans la page).
export function subscribeToUnreadBoiteCount(
  geranceId: string,
  onCount: (count: number) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, "boitesSyndic", geranceId, "mails"), where("lu", "==", false), limit(99)),
    (snap) => onCount(snap.size),
    onError
  )
}

// Ouverture par l'agence ou un gestionnaire : lus pour toute l'agence.
export async function marquerLus(mails: MailBoite[]): Promise<void> {
  await Promise.all(
    mails
      .filter((m) => !m.lu)
      .map((m) =>
        updateDoc(doc(db, "boitesSyndic", m.geranceId, "mails", m.id), {
          lu: true,
        })
      )
  )
}

export async function lienPieceJointe(piece: PieceJointe): Promise<string> {
  return getDownloadURL(storageRef(storage, piece.chemin))
}

// « 12 Ko », « 1,4 Mo ».
export function tailleFichier(octets: number): string {
  if (octets <= 0) return ""
  if (octets < 1024 * 1024) return `${Math.ceil(octets / 1024)} Ko`
  return `${(octets / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo`
}

// La boîte du compte connecté parmi celles de l'agence : son adresse, ou
// celle qu'il a reliée lui-même. Les autres sont celles des collègues.
export function boiteDuCompte(
  boites: BoiteSyndic[],
  compte: { uid: string; email: string | null } | null
): BoiteSyndic | null {
  if (!compte) return null
  const email = (compte.email ?? "").trim().toLowerCase()
  return boites.find((b) => b.par === compte.uid || (!!email && b.adresse.toLowerCase() === email)) ?? null
}

// Objet sans « Re : », « TR : », « Fwd : » (boites_mail.objet_simple).
export function objetSimple(objet: string): string {
  return objet.replace(/^\s*((re|tr|fw|fwd|réf|ref|aw)\s*(\[\d+\])?\s*:\s*)+/i, "").trim()
}

// Texte d'un mail découpé : ce qui a été écrit, puis la citation des
// messages précédents (repliée à l'affichage), comme Konodal Pro
// (decouperCitations) : lignes « > » avec la ligne « … a écrit : » qui les
// annonce, ou en-tête à la Outlook (« De : … » suivi de « Envoyé : »,
// « À : » ou « Objet : »).
export function separerCitation(texte: string): {
  ecrit: string
  cite: string
} {
  const lignes = texte.replace(/\r\n/g, "\n").split("\n")
  const attribution = /(a écrit|wrote|schrieb|ha scritto|escribió)\s*:\s*$/i
  const separateur =
    /^\s*-{2,}\s*(message d.origine|original message|message transféré|forwarded message|mail original)/i
  const enteteOutlook = /^\s*\*?(de|from)\s*:\s*\S/i
  const champOutlook = /^\s*\*?(envoyé|sent|date|à|to|objet|subject|cc)\s*:/i
  for (let i = 0; i < lignes.length; i++) {
    const ligne = lignes[i]
    const suiteCitee =
      lignes
        .slice(i + 1)
        .find((l) => l.trim())
        ?.trimStart()
        .startsWith(">") ?? false
    const outlook =
      separateur.test(ligne) ||
      (enteteOutlook.test(ligne) && lignes.slice(i + 1, i + 6).some((l) => champOutlook.test(l)))
    if (ligne.trimStart().startsWith(">") || outlook || (attribution.test(ligne) && suiteCitee)) {
      return {
        ecrit: lignes.slice(0, i).join("\n").trim(),
        cite: lignes.slice(i).join("\n").trim(),
      }
    }
  }
  return { ecrit: texte.trim(), cite: "" }
}

// --- Serveur (boites_syndic.py) ---------------------------------------------

async function appeler<T>(nom: string, data: Record<string, unknown>, timeout = 70_000): Promise<T> {
  const call = httpsCallable<Record<string, unknown>, T>(functions, nom, {
    timeout,
  })
  return (await call(data)).data
}

export type BoiteDetectee = {
  adresse: string
  fournisseur: string
  nom: string
  mode: ModeBoite
  // Page où créer le mot de passe d'application (Gmail, iCloud, Yahoo).
  aide: string
  microsoftOuvert: boolean
}

export function detecterBoite(geranceId: string, adresse: string) {
  return appeler<BoiteDetectee>("syndic_boite_detecter", {
    geranceId,
    adresse,
  })
}

// Vérifie le mot de passe tout de suite, puis première relève (jusqu'à une
// minute).
export function relierBoite(geranceId: string, adresse: string, motDePasse: string) {
  return appeler<{
    boiteId: string
    nom: string
    mails: number
    suite: boolean
  }>("syndic_boite_relier", { geranceId, adresse, motDePasse }, 120_000)
}

// Page où autoriser Konodal chez Microsoft ; retour sur /boite-mail/retour.
export function lienMicrosoft(geranceId: string, adresse: string) {
  return appeler<{ url: string }>("syndic_boite_lien_microsoft", {
    geranceId,
    adresse,
    origine: window.location.origin,
  })
}

export function terminerMicrosoft(etat: string, preuve: string) {
  return appeler<{ resultat: "ok" | "annule"; geranceId: string }>("syndic_boite_terminer", { etat, preuve }, 120_000)
}

export function releverBoite(geranceId: string, boiteId: string) {
  return appeler<{ mails: number; suite: boolean }>("syndic_boite_relever", { geranceId, boiteId }, 120_000)
}

export function retirerBoite(geranceId: string, boiteId: string) {
  return appeler<{ ok: boolean; mails: number }>("syndic_boite_retirer", { geranceId, boiteId }, 120_000)
}

// --- Tous les mails : la boîte lue en direct --------------------------------

export type DossierBoite = "recus" | "envoyes"

// Mail de « Tous les mails » (rien n'en est gardé) ; mailId : déjà gardé.
export type MailDirect = {
  uid: number
  dossier: DossierBoite
  de: MailContact
  a: MailContact[]
  objet: string
  date: Date | null
  pieces: boolean
  lu: boolean
  mailId: string
}

export type MailDirectLu = {
  uid: number
  dossier: DossierBoite
  objet: string
  de: MailContact
  a: MailContact[]
  cc: MailContact[]
  date: Date | null
  texte: string
  pieces: { nom: string; type: string; taille: number }[]
  mailId: string
  avertissement: string
}

function dateIso(value: unknown): Date | null {
  const date = typeof value === "string" && value ? new Date(value) : null
  return date && !Number.isNaN(date.getTime()) ? date : null
}

function contact(value: unknown): MailContact {
  return {
    nom: str((value as DocumentData)?.nom).trim(),
    email: str((value as DocumentData)?.email).trim(),
  }
}

// Une page de la boîte, du plus récent au plus ancien ; suite : à donner en
// « avant » pour la page suivante, null à la fin.
export async function listerBoite(
  geranceId: string,
  boiteId: string,
  dossier: DossierBoite,
  options: { avant?: number | null; recherche?: string } = {}
): Promise<{ mails: MailDirect[]; suite: number | null }> {
  const r = await appeler<{ mails: DocumentData[]; suite: number | null }>("syndic_boite_lister", {
    geranceId,
    boiteId,
    dossier,
    avant: options.avant ?? null,
    recherche: options.recherche || null,
  })
  return {
    mails: (r.mails ?? []).map((m) => ({
      uid: Number(m.uid) || 0,
      dossier: m.dossier === "envoyes" ? "envoyes" : "recus",
      de: contact(m.de),
      a: contacts(m.a),
      objet: str(m.objet).trim(),
      date: dateIso(m.date),
      pieces: m.pieces === true,
      lu: m.lu !== false,
      mailId: str(m.mailId),
    })),
    suite: typeof r.suite === "number" ? r.suite : null,
  }
}

export async function lireBoite(
  geranceId: string,
  boiteId: string,
  dossier: DossierBoite,
  uid: number
): Promise<MailDirectLu> {
  const m = await appeler<DocumentData>("syndic_boite_lire", {
    geranceId,
    boiteId,
    dossier,
    uid,
  })
  return {
    uid: Number(m.uid) || uid,
    dossier: m.dossier === "envoyes" ? "envoyes" : "recus",
    objet: str(m.objet).trim(),
    de: contact(m.de),
    a: contacts(m.a),
    cc: contacts(m.cc),
    date: dateIso(m.date),
    texte: str(m.texte),
    pieces: Array.isArray(m.pieces)
      ? m.pieces.map((p: DocumentData) => ({
          nom: str(p?.nom),
          type: str(p?.type),
          taille: Number(p?.taille) || 0,
        }))
      : [],
    mailId: str(m.mailId),
    avertissement: str(m.avertissement),
  }
}

// Range un mail dans une résidence (residenceId vide : « Autres mails ») ;
// retenirExpediteur : ses prochains mails y seront rangés à la relève.
export function rangerMail(
  geranceId: string,
  boiteId: string,
  dossier: DossierBoite,
  uid: number,
  residenceId: string,
  retenirExpediteur: boolean
) {
  return appeler<{
    mailId: string
    residenceNom: string
    adresseRetenue: string
  }>("syndic_boite_ranger", {
    geranceId,
    boiteId,
    dossier,
    uid,
    residenceId,
    retenirExpediteur,
  })
}

// Envoi depuis la boîte reliée (syndic_boite_envoyer) : réponse à un mail
// gardé (mailId : destinataires, objet « Re : », fil repris), ou nouveau mail
// (a, objet, residenceId). Le mail part avec l'adresse de la boîte, arrive
// dans ses envoyés et s'ajoute tout de suite à la conversation.
export function envoyerDepuisBoite(
  geranceId: string,
  boiteId: string,
  message:
    | { mailId: string; texte: string; repondreATous?: boolean }
    | { a: string[]; objet: string; texte: string; residenceId?: string }
) {
  return appeler<{ mailId: string; a: string[] }>("syndic_boite_envoyer", { geranceId, boiteId, ...message }, 120_000)
}

// Message d'erreur d'un appel : celui du serveur (rédigé pour le syndic),
// sinon un message générique.
export function texteErreur(error: unknown): string {
  const err = error as { code?: string; message?: string }
  if (err?.code === "functions/deadline-exceeded") return "Le serveur met trop de temps à répondre : réessayez."
  const message = (err?.message ?? "").trim()
  if (!message || message === message.toUpperCase() || err?.code === "functions/internal") {
    return "Une erreur est survenue : réessayez dans un moment."
  }
  return message
}
