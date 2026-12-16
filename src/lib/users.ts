import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type DocumentData,
  type DocumentSnapshot,
  type Query,
  type Unsubscribe,
} from "firebase/firestore"
import type { User as FirebaseUser } from "firebase/auth"
import { getDownloadURL, ref, uploadBytes } from "firebase/storage"
import { httpsCallable } from "firebase/functions"
import { db, storage, functions } from "@/firebase"
import type { KonodalUser } from "@/types/user"

const usersCollection = collection(db, "users")

function toDateOrNull(value: unknown): Date | null {
  return value && typeof (value as { toDate?: unknown }).toDate === "function"
    ? (value as { toDate: () => Date }).toDate()
    : null
}

function toKonodalUser(snapshot: DocumentSnapshot<DocumentData>): KonodalUser {
  const data = snapshot.data() ?? {}
  const userGroup = (data.user as Record<string, unknown>) ?? {}
  const profilGroup = (data.profil as Record<string, unknown>) ?? {}
  return {
    uid: snapshot.id,
    email: (data.email as string) ?? "",
    name: (userGroup.name as string) ?? "",
    surname: (userGroup.surname as string) ?? "",
    phone: (profilGroup.phone as string) ?? "",
    profilePic: (profilGroup.profilPic as string) || undefined,
    isApproved: (data.isApproved as boolean) ?? false,
    accountType: (data.accountType as string) ?? "utilisateur",
    createdDate: toDateOrNull(data.createdDate),
    birthday: toDateOrNull(userGroup.birthday),
    sex: (userGroup.sex as string) ?? "",
    nationality: (userGroup.nationality as string) ?? "",
    placeOfborn: (userGroup.placeOfborn as string) ?? "",
    isInfoCorrect: (userGroup.isInfoCorrect as boolean) ?? false,
    rejectionReason: (data.rejectionReason as string) ?? null,
    active: data.active as boolean | undefined,
    pendingLotResidenceIds: (data.pendingLotResidenceIds as string[] | undefined) ?? [],
    isCertified: (data.isCertified as boolean) ?? false,
    certificationStatus:
      data.certificationStatus === "pending" || data.certificationStatus === "rejected"
        ? data.certificationStatus
        : null,
    blockedResidencesIds: (data.blockedResidencesIds as string[] | undefined) ?? [],
    proResidenceIds: (data.proResidenceIds as string[] | undefined) ?? [],
    unreadEmailReplies: Math.max(Number(data.unreadEmailReplies) || 0, 0),
    signupCompleted: !!data.refUserApp,
  }
}

// Même algorithme que generateUniqueRefUserApp côté app mobile (Dart,
// lib/controllers/features/generate_ref_user_app.dart) : 8 premiers
// caractères de l'uid en minuscule, avec repli sur les 7 premiers + 1
// caractère décalé en cas de collision (négligeable en pratique, l'uid
// Firebase Auth étant déjà quasi-unique sur ce préfixe).
async function generateUniqueRefUserApp(uid: string): Promise<string> {
  let refUserApp = uid.substring(0, 8).toLowerCase()
  let attempt = 0
  while (true) {
    const snapshot = await getDocs(query(usersCollection, where("refUserApp", "==", refUserApp)))
    if (snapshot.empty) return refUserApp
    refUserApp =
      uid.substring(0, 7).toLowerCase() +
      String.fromCharCode(uid.charCodeAt(7) + (attempt % 26)).toLowerCase()
    attempt++
  }
}

// Champs minimaux acceptés par firestore.rules à la création d'un compte
// (users/{uid} : isApproved doit être false, accountType 'utilisateur' -
// tout le reste est optionnel côté modèle Dart, cf. User.fromMap qui
// tolère l'absence des groupes imbriqués "user"/"profil"). Un compte créé
// depuis ce backoffice est ensuite promu manuellement en superAdmin via un
// script Admin SDK, hors règles.
//
// refUserApp posé dès la création (pas seulement côté app mobile à la fin
// de l'inscription, cf. FirestoreUserRepository.setUser) : c'est le
// marqueur que exports.cleanupAbandonedSignups (functions/index.js, repo
// konodal_app) utilise pour distinguer une inscription mobile abandonnée
// (candidate à la suppression après 20 min) d'un compte légitime - sans
// lui, un compte créé depuis ce backoffice se faisait supprimer par ce
// filet de sécurité avant même d'être promu superAdmin.
export async function ensureUserDocument(user: FirebaseUser) {
  const ref = doc(db, "users", user.uid)
  const snapshot = await getDoc(ref)
  if (snapshot.exists()) return

  const refUserApp = await generateUniqueRefUserApp(user.uid)

  await setDoc(ref, {
    uid: user.uid,
    email: user.email ?? "",
    isApproved: false,
    accountType: "utilisateur",
    createdDate: serverTimestamp(),
    refUserApp,
  })
}

// Pas de orderBy Firestore ici : certains comptes plus anciens ou créés hors
// app (professionnel/superAdmin) peuvent ne pas avoir `createdDate`, et
// Firestore exclurait silencieusement ces documents d'un orderBy dessus. Tri
// fait côté client à la place.
export function subscribeToUsers(
  onData: (users: KonodalUser[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    usersCollection,
    (snapshot) => onData(snapshot.docs.map(toKonodalUser)),
    onError
  )
}

// Comptes d'un périmètre de résidences (agence/agent, cf.
// useScopedResidenceIds) : résidents ayant un lot approuvé dans le
// portefeuille (memberResidencesIds, calculé côté serveur par
// sync_lot_tenants) + demandes de rattachement en cours
// (pendingLotResidenceIds) - affichées au syndic pour suivi, leur
// validation restant à Konodal (superAdmin). Avant, toute la collection users était chargée
// puis filtrée dans le navigateur : une agence pouvait donc lire tous les
// comptes Konodal. `scope` null = pas de restriction (superAdmin).
// array-contains-any accepte au plus 30 valeurs : une requête par tranche.
export function subscribeToUsersInScope(
  scope: Set<string> | null,
  onData: (users: KonodalUser[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  if (scope === null) return subscribeToUsers(onData, onError)
  const residenceIds = [...scope]
  if (residenceIds.length === 0) {
    onData([])
    return () => {}
  }
  const queries = chunksOf30(residenceIds).flatMap((chunk) => [
    query(usersCollection, where("memberResidencesIds", "array-contains-any", chunk)),
    query(usersCollection, where("pendingLotResidenceIds", "array-contains-any", chunk)),
  ])
  return subscribeToMergedUsers(queries, onData, onError)
}

function chunksOf30(ids: string[]): string[][] {
  const chunks: string[][] = []
  for (let i = 0; i < ids.length; i += 30) chunks.push(ids.slice(i, i + 30))
  return chunks
}

// Comptes renvoyés par plusieurs requêtes, sans doublon, une fois que toutes
// ont répondu.
function subscribeToMergedUsers(
  queries: Query<DocumentData>[],
  onData: (users: KonodalUser[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const resultsByQuery: Map<string, KonodalUser>[] = queries.map(() => new Map())
  const received = queries.map(() => false)
  const emit = () => {
    if (!received.every(Boolean)) return
    const merged = new Map<string, KonodalUser>()
    for (const results of resultsByQuery) for (const [uid, user] of results) merged.set(uid, user)
    onData([...merged.values()])
  }
  const unsubscribes = queries.map((q, index) =>
    onSnapshot(
      q,
      (snapshot) => {
        resultsByQuery[index] = new Map(snapshot.docs.map((d) => [d.id, toKonodalUser(d)]))
        received[index] = true
        emit()
      },
      onError
    )
  )
  return () => unsubscribes.forEach((unsubscribe) => unsubscribe())
}

// Pastilles "Utilisateurs" du superAdmin (usePendingUsersCount) : seuls les
// comptes qui attendent quelque chose sont lus, plus toute la collection.
// - un lot en attente dans une des résidences : pendingLotResidenceIds,
//   par array-contains-any (index automatique des tableaux ; une égalité
//   sur le tableau entier demanderait un index à créer) ;
// - une certification en attente ;
// - une réponse à un mail Konodal pas encore lue (unreadEmailReplies).
export function subscribeToUsersAwaitingAction(
  residenceIds: string[],
  onData: (users: KonodalUser[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const queries = [
    ...chunksOf30(residenceIds).map((chunk) =>
      query(usersCollection, where("pendingLotResidenceIds", "array-contains-any", chunk))
    ),
    query(usersCollection, where("certificationStatus", "==", "pending")),
    query(usersCollection, where("unreadEmailReplies", ">", 0)),
  ]
  return subscribeToMergedUsers(queries, onData, onError)
}

// Identité (audit sécurité point 9, étape 3) : date/lieu de naissance,
// sexe, nationalité déplacés dans users/{uid}/private/identity (lisible par
// le titulaire, son bailleur et le superAdmin). Pendant la transition, écrits
// aux deux endroits et relus d'abord dans la sous-fiche, avec repli sur
// users/{uid}.user - toujours le cas pour Agence/Agent, à qui la sous-fiche
// est refusée.
const IDENTITY_FIELDS = ["birthday", "sex", "nationality", "placeOfborn"] as const

function identityDoc(uid: string) {
  return doc(usersCollection, uid, "private", "identity")
}

async function withIdentity(user: KonodalUser): Promise<KonodalUser> {
  try {
    const snapshot = await getDoc(identityDoc(user.uid))
    const identity = snapshot.data()
    if (!identity) return user
    return {
      ...user,
      birthday: identity.birthday != null ? toDateOrNull(identity.birthday) : user.birthday,
      sex: (identity.sex as string | undefined) ?? user.sex,
      nationality: (identity.nationality as string | undefined) ?? user.nationality,
      placeOfborn: (identity.placeOfborn as string | undefined) ?? user.placeOfborn,
    }
  } catch {
    return user
  }
}

// Écrit dans la sous-fiche les champs d'identité présents dans `values`
// (clés "user.birthday" ou "birthday").
export async function writeIdentity(uid: string, values: Record<string, unknown>) {
  const identity: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(values)) {
    const field = key.startsWith("user.") ? key.slice("user.".length) : key
    if ((IDENTITY_FIELDS as readonly string[]).includes(field)) identity[field] = value
  }
  if (Object.keys(identity).length === 0) return
  await setDoc(identityDoc(uid), identity, { merge: true })
}

export function subscribeToUser(
  uid: string,
  onData: (user: KonodalUser | null) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    doc(usersCollection, uid),
    (snapshot) => {
      if (!snapshot.exists()) return onData(null)
      void withIdentity(toKonodalUser(snapshot)).then(onData)
    },
    onError
  )
}

// Fiche users/{uid} seule, sans la sous-fiche d'identité : rôle, périmètre,
// photo du compte connecté. subscribeToUser relit private/identity (une
// lecture de plus) à chaque instantané.
export function subscribeToUserDoc(
  uid: string,
  onData: (user: KonodalUser | null) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    doc(usersCollection, uid),
    (snapshot) => onData(snapshot.exists() ? toKonodalUser(snapshot) : null),
    onError
  )
}

// Réservé aux comptes superAdmin côté firestore.rules (users/{uid}.update) -
// un résident/bailleur ne peut jamais modifier isApproved lui-même. Approuver
// efface un éventuel motif de refus précédent (deleteField, pas juste "").
export async function setUserApproved(uid: string, isApproved: boolean) {
  await updateDoc(
    doc(usersCollection, uid),
    isApproved ? { isApproved, rejectionReason: deleteField() } : { isApproved }
  )
}

// Statut distinct de isApproved (cf. types/user.ts) - vérification manuelle
// à part entière (pièce d'identité vérifiée ET données confirmées exactes),
// jamais posée ni retirée automatiquement par un flux app (contrairement à
// isApproved/rejectionReason, remis à zéro par submit_user.dart). Réservée
// isSuperAdmin comme le reste de la validation d'identité - déjà couvert par
// la règle update sans restriction de champ pour isSuperAdmin() côté
// firestore.rules (users/{uid}), aucune règle supplémentaire nécessaire.
// Certification manuelle (comptes certifiés avant le parcours app, ou
// retrait) : efface aussi un éventuel statut de demande en cours/refusée
// (certificationRequests, cf. lib/certification.ts), sans quoi le résident
// resterait affiché "Vérification en cours" après une décision manuelle.
export async function setUserCertified(uid: string, isCertified: boolean) {
  await updateDoc(doc(usersCollection, uid), {
    isCertified,
    certificationStatus: deleteField(),
    certificationRejectionReason: deleteField(),
  })
}

// Refus explicite avec motif (affiché au résident dans l'app mobile,
// NoApprovalPage) - distinct d'une simple révocation sans explication.
export async function rejectUser(uid: string, reason: string) {
  await updateDoc(doc(usersCollection, uid), { isApproved: false, rejectionReason: reason })
}

// Supprime le compte Auth (Admin SDK, functions/index.js:adminDeleteUser,
// réservé superAdmin côté serveur aussi - même garde-fou que côté BO) -
// déclenche automatiquement cleanupUserData (onDelete), qui purge
// Firestore/Storage/annonces/likes/commentaires. Pas de suppression
// Firestore directe possible depuis le client : firestore.rules interdit
// delete sur users/{uid} (jamais eu besoin jusqu'ici), et une suppression
// partielle laisserait des données orphelines (cf. l'incident du compte
// "fantôme" ressuscité par sync_lot_tenants plus tôt).
export async function deleteUserAccount(uid: string) {
  const call = httpsCallable<{ uid: string }, { success: boolean }>(functions, "adminDeleteUser")
  await call({ uid })
}

export type UserIdentityInput = {
  name: string
  surname: string
  phone: string
  birthday: Date | null
  sex: string
  nationality: string
  placeOfborn: string
}

// Correction d'une erreur de reconnaissance (OCR à l'inscription) par un
// admin - met à jour uniquement les champs imbriqués user.*/profil.phone,
// jamais email (identifiant du compte Firebase Auth, non modifiable ici) ni
// isApproved/accountType/isInfoCorrect (gérés séparément).
export async function updateUserIdentity(uid: string, input: UserIdentityInput) {
  const identity = {
    "user.sex": input.sex,
    "user.nationality": input.nationality,
    "user.placeOfborn": input.placeOfborn,
    "user.birthday": input.birthday ? Timestamp.fromDate(input.birthday) : null,
  }
  await updateDoc(doc(usersCollection, uid), {
    "user.name": input.name,
    "user.surname": input.surname,
    ...identity,
    "profil.phone": input.phone,
  })
  await writeIdentity(uid, identity)
}

// Correction isolée du téléphone (ResidentDetailPage) - contrairement à
// updateUserIdentity, ne touche QUE profil.phone : c'est ce qui permet à
// firestore.rules d'autoriser Agence/Agent sur ce champ précis
// (diff().affectedKeys().hasOnly(['profil'])) sans leur ouvrir le reste de
// l'identité (nom/prénom/pièce...), réservé superAdmin.
export async function updateUserPhone(uid: string, phone: string) {
  await updateDoc(doc(usersCollection, uid), { "profil.phone": phone })
}

export type OwnProfileInput = {
  name?: string
  surname?: string
  phone?: string
}

// Auto-édition de son propre profil BO (page /profil, tous rôles) - à ne
// pas confondre avec updateUserIdentity (correction d'un résident PAR un
// admin) : ici l'appelant modifie son propre compte, déjà couvert par
// firestore.rules (users/{uid}.update autorise isOwner(uid) tant
// qu'isApproved/accountType ne bougent pas). Champs optionnels : un compte
// agence n'a pas de name/surname personnel pertinent (cf. ProfilePage,
// responsable légal de la gérance à la place) - on n'écrit que ce qui est
// fourni.
export async function updateOwnProfile(uid: string, input: OwnProfileInput) {
  const update: Record<string, unknown> = {}
  if (input.name !== undefined) update["user.name"] = input.name
  if (input.surname !== undefined) update["user.surname"] = input.surname
  if (input.phone !== undefined) update["profil.phone"] = input.phone
  if (Object.keys(update).length === 0) return
  await updateDoc(doc(usersCollection, uid), update)
}

// Storage path identique à FirestoreStorageRepository.uploadImg côté app
// mobile (racine="user", résidence=uid, dossier="photo") pour qu'une photo
// posée depuis le BO suive exactement la même convention que si le compte
// l'avait déposée lui-même depuis l'app.
export async function uploadOwnProfilePic(uid: string, file: File): Promise<string> {
  const extension = file.name.includes(".") ? (file.name.split(".").pop() ?? "").toLowerCase() : "jpg"
  const path = `user/${uid}/photo/${crypto.randomUUID()}.${extension}`
  const fileRef = ref(storage, path)
  await uploadBytes(fileRef, file)
  const url = await getDownloadURL(fileRef)
  await updateDoc(doc(usersCollection, uid), { "profil.profilPic": url })
  return url
}

export type UserDocument = {
  id: string
  type: string
  name?: string
  documentPathRecto: string
  documentPathVerso?: string
  timeStamp: Date | null
}

function toUserDocument(d: DocumentSnapshot<DocumentData>): UserDocument {
  const data = d.data() ?? {}
  const timeStamp = data.timeStamp
  return {
    id: d.id,
    type: (data.type as string) ?? "",
    name: data.name as string | undefined,
    documentPathRecto: (data.documentPathRecto as string) ?? "",
    documentPathVerso: data.documentPathVerso as string | undefined,
    timeStamp: timeStamp && typeof timeStamp.toDate === "function" ? timeStamp.toDate() : null,
  }
}

// users/{uid}/documents : pièces d'identité déposées à l'inscription. Lecture
// réservée à isOwner/isSharedTenantDoc/isPendingDemandeLandlord/isSuperAdmin
// côté firestore.rules (isSuperAdmin ajouté pour ce backoffice - même
// pattern que users/{uid}/lots/{lotId}/documents qui l'avait déjà).
export function subscribeToUserDocuments(
  uid: string,
  onData: (documents: UserDocument[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, "users", uid, "documents"),
    (snapshot) => onData(snapshot.docs.map(toUserDocument)),
    onError
  )
}

// users/{uid}/lots/{lotId}/documents : justificatifs propres à ce lot précis
// (ex: attestation de propriété, facture au nom du locataire) - circuit
// distinct de users/{uid}/documents (pièce d'identité générale), cf. mémoire
// du domain model. Lecture déjà ouverte à isSuperAdmin côté firestore.rules,
// aucune modif de règles nécessaire pour celui-ci.
export function subscribeToUserLotDocuments(
  uid: string,
  lotId: string,
  onData: (documents: UserDocument[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, "users", uid, "lots", lotId, "documents"),
    (snapshot) => onData(snapshot.docs.map(toUserDocument)),
    onError
  )
}

export type UserLot = {
  id: string
  residenceId: string
  nameLot: string
  statutResident: string
  isApprovedLot: boolean
  // Lots enfants (parking/cave...) choisis en même temps que ce lot à
  // l'inscription, pas encore rattachés (traité côté serveur - sync_lot_approval
  // - une fois ce lot approuvé) : simple info pour le CS member, qui sinon
  // n'a aucune visibilité sur ce second lot réclamé avant d'approuver à
  // l'aveugle. Jamais modifié depuis le BO.
  pendingChildLotIds: string[]
  // Lot validé directement par un propriétaire déjà en place côté app (et
  // non par le BO) : invitation acceptée (inviteCoOwner/
  // respondToCoOwnerInvite), demande de bailleur acceptée
  // (respondToLandlordRequest) - invitedBy = uid du propriétaire - ou
  // demande de copropriétaire/colocataire acceptée
  // (respondToCoOccupantRequest, pendingPeerApproval repassé à false avec
  // isApprovedLot: true, sans trace de l'uid qui a répondu). Aucun
  // justificatif n'est déposé dans ces parcours : sert à l'expliquer sur la
  // fiche. Cf. functions/index.js côté konodal_app.
  approvedByOwner: boolean
  invitedBy: string | null
  // Demande de copropriétaire/colocataire encore en attente de la réponse
  // de l'occupant en place côté app (respondToCoOccupantRequest).
  pendingPeerApproval: boolean
  // Colocation sur un lot sans propriétaire refusée par le locataire en
  // place : la demande est transmise à Konodal, qui tranche ici (motif du
  // refus). Cf. respondToCoOccupantRequest côté konodal_app.
  peerRefusal: { reason: string } | null
  // Validation automatique (functions_python/lot_auto_approval.py) :
  // "approved" = validée sans le BO, "manual" = circuit manuel avec ses motifs.
  autoApproval: { status: "checking" | "manual" | "approved"; failures: string[] } | null
  // Analyse du justificatif (functions_python/lot_proof_analysis.py) : écarts
  // avec la demande et le BO, proposition de correction, brouillon de mail.
  proofAnalysis: ProofAnalysis | null
  // Justificatif refusé depuis le BO (functions_python/lot_proof_refusal.py) :
  // motif envoyé au résident, documents refusés, nouveau document transmis
  // depuis l'app (resubmittedAt).
  proofRefusal: ProofRefusal | null
}

export type ProofRefusal = {
  reason: string
  reasonLabel: string
  comment: string
  docIds: string[]
  at: Date | null
  resubmittedAt: Date | null
}

// Motifs du refus d'un justificatif : codes de REASONS dans
// functions_python/lot_proof_refusal.py (le mail au résident reprend le
// libellé serveur, adressé au résident ; ceux-ci sont ceux du BO).
export const PROOF_REFUSAL_REASONS: { code: string; label: string }[] = [
  { code: "illisible", label: "Document illisible ou incomplet" },
  { code: "nom", label: "Pas au nom du demandeur" },
  { code: "adresse", label: "Adresse différente de celle du logement" },
  { code: "date", label: "Document de plus de 3 mois" },
  { code: "type", label: "Type de document non accepté" },
  { code: "exemple", label: "Document d'exemple ou fictif" },
  { code: "autre", label: "Autre motif (à préciser)" },
]

export type MailDraft = { subject: string; body: string }

// suspect : document d'exemple ou fictif (mention « SPÉCIMEN »…), la demande
// reste en vérification au BO (lot_proof_analysis.py, FAKE_TEXT).
export type ProofAnalysis = {
  status: "match" | "mismatch" | "no_lots" | "error" | "suspect"
  suspectMarks?: string[]
  markLabel?: string
  documentType: string
  holders: string[]
  findings: string[]
  proposal: {
    applicable: boolean
    blockers: string[]
    targetLabel: string
    followLabels: string[]
    warnings: string[]
    removeRequestLabel: string
  } | null
  mail: MailDraft | null
}

// users/{uid}/lots : jamais créé depuis le backoffice (toujours en
// self-service par le résident, cf. firestore.rules - create exige
// isOwner(uid)). Le backoffice ne fait que lire et approuver
// (isApprovedLot: false -> true), réservé à isSuperAdmin côté règles.
//
// scopedResidenceIds (agence/agent uniquement, cf. useScopedResidenceIds) :
// requis pour que la règle isProfessionnelResidence(resource.data.residenceId)
// autorise ne serait-ce que la LECTURE de cette sous-collection. Cloud
// Firestore n'évalue un `get()` construit à partir d'un champ du document
// (ici residenceId) pour une requête *list* QUE si le champ est contraint
// par un where() de la requête elle-même (vérifié empiriquement : un get()
// isolé sur un lotId connu passe, mais le onSnapshot sur toute la
// collection échoue par "Missing or insufficient permissions" sans ce
// filtre, alors que la même règle passe avec un where("residenceId","in",...)
// - Firestore ne peut pas prouver la sécurité de la requête sans lui).
// undefined/null = superAdmin, aucun filtre nécessaire (isSuperAdmin() ne
// dépend pas des champs du document). Tableau vide = professionnel sans
// aucune résidence en périmètre : on n'interroge même pas Firestore.
export function subscribeToUserLots(
  uid: string,
  onData: (lots: UserLot[]) => void,
  onError: (error: Error) => void,
  scopedResidenceIds?: string[] | null
): Unsubscribe {
  if (scopedResidenceIds && scopedResidenceIds.length === 0) {
    onData([])
    return () => {}
  }
  const lotsCollection = collection(db, "users", uid, "lots")
  // Limite "in" Firestore : 30 valeurs - une gérance gérant plus de 30
  // résidences n'est pas couverte ici, limitation assumée comme ailleurs
  // dans ce lot RBAC (cf. useScopedResidenceIds).
  const lotsQuery = scopedResidenceIds
    ? query(lotsCollection, where("residenceId", "in", scopedResidenceIds.slice(0, 30)))
    : lotsCollection
  return onSnapshot(
    lotsQuery,
    (snapshot) => {
      onData(
        snapshot.docs.map((d) => {
          const data = d.data()
          return {
            id: d.id,
            residenceId: (data.residenceId as string) ?? "",
            nameLot: (data.nameLot as string) ?? "",
            statutResident: (data.statutResident as string) ?? "",
            isApprovedLot: (data.isApprovedLot as boolean) ?? false,
            pendingChildLotIds: (data.pendingChildLotIds as string[] | undefined) ?? [],
            // pendingPeerApproval: false seul ne suffit pas : onAccountRejected
            // le remet aussi à false (demande annulée), mais sans approuver.
            approvedByOwner:
              data.isApprovedLot === true && (!!data.invitedBy || data.pendingPeerApproval === false),
            invitedBy: (data.invitedBy as string | undefined) ?? null,
            pendingPeerApproval: data.pendingPeerApproval === true,
            peerRefusal: data.peerRefusal
              ? { reason: ((data.peerRefusal as { reason?: string }).reason as string | undefined) ?? "" }
              : null,
            autoApproval: data.autoApproval
              ? {
                  status: (data.autoApproval as { status?: string }).status as "checking" | "manual" | "approved",
                  failures: ((data.autoApproval as { failures?: string[] }).failures as string[] | undefined) ?? [],
                }
              : null,
            proofAnalysis: (data.proofAnalysis as ProofAnalysis | undefined) ?? null,
            proofRefusal: toProofRefusal(data.proofRefusal),
          }
        })
      )
    },
    onError
  )
}

export type UserLotAttribution = {
  // "Résidence Principale ou secondaire"/"Investissement Locatif" côté
  // propriétaire, "Bail unique (personne seule)"/"Bail co-titulaire (en
  // concubinage)"/"Bail en colocation" côté locataire (type de bail) - même
  // champ Firestore, sémantique différente selon statutResident (cf.
  // step2.dart côté app mobile).
  intendedFor: string
  statutResident: string
}

// Détail de l'attribution d'UN utilisateur sur un lot précis (LotDetailPage,
// cartes Propriétaire/Locataire) - contrairement à subscribeToUserLots
// (tous les lots d'UN utilisateur), ici on part du lot pour retrouver
// l'attribution d'un des uids listés dans idProprietaire/idLocataire.
export async function getUserLotAttribution(
  uid: string,
  lotId: string
): Promise<UserLotAttribution | null> {
  const snapshot = await getDoc(doc(db, "users", uid, "lots", lotId))
  if (!snapshot.exists()) return null
  const data = snapshot.data()
  return {
    intendedFor: (data.intendedFor as string) ?? "",
    statutResident: (data.statutResident as string) ?? "",
  }
}

// Résout uid -> "Prénom Nom" (ou pseudo/email/uid à défaut) pour
// l'affichage - ex: destinataires d'un document de lot (DocumentsPage).
export async function resolveUserLabels(uids: string[]): Promise<Map<string, string>> {
  const infos = await resolveUserInfos(uids)
  return new Map([...infos].map(([uid, info]) => [uid, info.label]))
}

// Libellé et type de compte de chaque uid (accountType vide si le compte est
// introuvable) : Contenus > Posts écarte ainsi les publications des superAdmins.
export async function resolveUserInfos(uids: string[]): Promise<Map<string, { label: string; accountType: string }>> {
  const unique = [...new Set(uids)]
  const users = new Map((await resolveUsersByUids(unique)).map((u) => [u.uid, u]))
  return new Map(
    unique.map((uid) => {
      const user = users.get(uid)
      const name = [user?.name, user?.surname].filter(Boolean).join(" ").trim()
      return [uid, { label: name || user?.pseudo || user?.email || uid, accountType: user?.accountType ?? "" }]
    })
  )
}

type PublicProfile = {
  uid: string
  accountType: string
  isCertified: boolean
  user: { name?: string; surname?: string }
  profil: { pseudo?: string; profilPic?: string }
}

const MAX_PUBLIC_PROFILES_PER_CALL = 50 // = functions_python/main.py

async function fetchPublicProfiles(uids: string[]): Promise<KonodalUser[]> {
  const call = httpsCallable<{ uids: string[] }, { profiles: PublicProfile[] }>(functions, "get_public_profiles")
  const profiles: PublicProfile[] = []
  for (let i = 0; i < uids.length; i += MAX_PUBLIC_PROFILES_PER_CALL) {
    profiles.push(...(await call({ uids: uids.slice(i, i + MAX_PUBLIC_PROFILES_PER_CALL) })).data.profiles)
  }
  return profiles.map((p) => ({
    uid: p.uid,
    email: "",
    name: p.user.name ?? "",
    surname: p.user.surname ?? "",
    phone: "",
    pseudo: p.profil.pseudo ?? "",
    profilePic: p.profil.profilPic || undefined,
    isApproved: false,
    accountType: p.accountType,
    createdDate: null,
    birthday: null,
    sex: "",
    nationality: "",
    placeOfborn: "",
    isInfoCorrect: false,
    rejectionReason: null,
    pendingLotResidenceIds: [],
    isCertified: p.isCertified,
    certificationStatus: null,
    blockedResidencesIds: [],
    proResidenceIds: [],
    unreadEmailReplies: 0,
    signupCompleted: true,
  }))
}

// Résout des uids en fiches (nom/prénom/email/téléphone), dans l'ordre des
// uids - ex: agents nommés d'une gérance (AgencesPage), occupants d'un lot,
// auteurs. firestore.rules ne laisse une agence lire que les fiches de son
// périmètre : une fiche refusée (superAdmin, compte supprimé, ancien
// occupant) passe par le profil réduit côté serveur au lieu de faire
// échouer toute la liste ; une fiche absente est ignorée.
export async function resolveUsersByUids(uids: string[]): Promise<KonodalUser[]> {
  const unique = [...new Set(uids)].filter(Boolean)
  const found = new Map<string, KonodalUser>()
  const denied: string[] = []
  await Promise.all(
    unique.map(async (uid) => {
      try {
        const snap = await getDoc(doc(usersCollection, uid))
        if (snap.exists()) found.set(uid, toKonodalUser(snap))
      } catch (error) {
        if ((error as { code?: string }).code !== "permission-denied") throw error
        denied.push(uid)
      }
    })
  )
  if (denied.length > 0) {
    for (const user of await fetchPublicProfiles(denied)) found.set(user.uid, user)
  }
  return unique.flatMap((uid) => found.get(uid) ?? [])
}

// Recherche un compte par email exact (ResidentDetailPage "Ajouter un lot",
// LotDetailPage "Ajouter" propriétaire/locataire) - un CS member/superAdmin
// ne connaît généralement que l'email du résident à rattacher, pas son uid.
export async function findUserByEmail(email: string): Promise<KonodalUser | null> {
  const trimmed = email.trim()
  if (!trimmed) return null
  const snapshot = await getDocs(query(usersCollection, where("email", "==", trimmed)))
  return snapshot.empty ? null : toKonodalUser(snapshot.docs[0])
}

// Idempotent à dessein : ré-écrire `true` alors que c'est déjà `true` reste
// utile - ça redéclenche la Cloud Function sync_lot_approval si elle avait
// échoué la première fois faute de users/{uid}.isApproved (cf. mémoire du
// projet sur l'ordre approbation identité -> approbation lot).
//
// keepChildLotIds : dépendances demandées à l'inscription à rattacher
// vraiment (garde-fou de la fiche : celles qui contredisent le BO sont
// décochées) ; pendingChildLotIds est réduit dans la même écriture, avant le
// traitement de sync_lot_approval. Absent : toutes, comme avant.
function toProofRefusal(value: unknown): ProofRefusal | null {
  if (!value || typeof value !== "object") return null
  const data = value as Record<string, unknown>
  return {
    reason: (data.reason as string) ?? "",
    reasonLabel: (data.reasonLabel as string) ?? "",
    comment: (data.comment as string) ?? "",
    docIds: (data.docIds as string[] | undefined) ?? [],
    at: toDateOrNull(data.at),
    resubmittedAt: toDateOrNull(data.resubmittedAt),
  }
}

/**
 * « Refuser le justificatif » (superAdmin) : mail au résident avec le motif et
 * un bouton vers l'app pour transmettre un nouveau justificatif ; la demande
 * reste en attente (lot_proof_refusal.py).
 */
export async function refuseLotProof(uid: string, lotId: string, reason: string, comment: string): Promise<void> {
  await httpsCallable<{ uid: string; lotId: string; reason: string; comment: string }, unknown>(
    functions,
    "refuse_lot_proof"
  )({ uid, lotId, reason, comment })
}

/** « Relancer l'analyse » du justificatif d'une demande (superAdmin). */
export async function analyzeLotRequest(uid: string, lotId: string): Promise<void> {
  await httpsCallable<{ uid: string; lotId: string }, unknown>(functions, "analyze_lot_request")({ uid, lotId })
}

/** « Appliquer » la correction proposée par l'analyse : renvoie le brouillon de mail. */
export async function applyLotRequestCorrection(uid: string, lotId: string): Promise<MailDraft | null> {
  const call = httpsCallable<{ uid: string; lotId: string }, { mail: MailDraft | null }>(
    functions,
    "apply_lot_request_correction"
  )
  return (await call({ uid, lotId })).data.mail
}

export async function approveUserLot(uid: string, lotId: string, keepChildLotIds?: string[]) {
  await updateDoc(doc(db, "users", uid, "lots", lotId), {
    isApprovedLot: true,
    ...(keepChildLotIds
      ? { pendingChildLotIds: keepChildLotIds.length ? keepChildLotIds : deleteField() }
      : {}),
  })
}
