import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getAggregateFromServer,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  sum,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore"
import { db } from "@/firebase"
import type { Lot } from "@/types/lot"
import type { LotImportValidation } from "@/lib/lotImportExport"

function lotsCollection(residenceId: string) {
  return collection(db, "residences", residenceId, "lots")
}

// Total des tantièmes généraux d'une résidence (somme de Lot.tantiemes) par
// une requête d'agrégation Firestore : une seule lecture facturée par
// tranche de 1 000 lots, sans charger les lots (liste des résidences, fiche
// lot). Une valeur non numérique est ignorée par Firestore, comme un lot à 0.
export async function getResidenceTantiemesTotal(residenceId: string): Promise<number> {
  const snapshot = await getAggregateFromServer(query(lotsCollection(residenceId)), { total: sum("tantiemes") })
  return Number(snapshot.data().total) || 0
}

// Tantièmes au format français, espaces entre les milliers : « 9 992 ».
export function formatTantiemes(value: number): string {
  return value.toLocaleString("fr-FR")
}

// Pas de orderBy("order") côté Firestore à dessein - même piège que
// subscribeToStructures/subscribeToUsers (exclusion silencieuse des
// documents sans le champ). Tri côté client, ceux sans `order` passent
// après (Infinity).
export function subscribeToLots(
  residenceId: string,
  onData: (lots: Lot[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const q = query(lotsCollection(residenceId))
  return onSnapshot(
    q,
    (snapshot) => {
      // `id: d.id` APRÈS le spread : le champ `id` stocké dans le document
      // (écrit par l'app mobile, cf. commentaire "ID corrompu par des
      // espaces parasites" dans firestore_lot_repository.dart -
      // createOrUpdateLot) peut diverger du vrai id du document (espace
      // parasite, valeur jamais migrée...). Le laisser gagner sur d.id
      // faisait pointer updateLot() vers un chemin Firestore inexistant
      // (doc "fantôme"), recréant silencieusement le lot en double à chaque
      // enregistrement - même précaution que _postFromDoc côté app
      // (firestore_post_repository.dart) pour la même classe de bug.
      const lots = snapshot.docs.map((d) => ({
        refLot: "",
        batiment: "",
        lot: "",
        typeLot: "",
        isLinkable: false,
        idProprietaire: [],
        idLocataire: [],
        tantiemes: 0,
        ...(d.data() as Partial<Omit<Lot, "id">>),
        id: d.id,
      }))
      lots.sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity))
      onData(lots)
    },
    onError
  )
}

// Lot unique (LotDetailPage) - même précaution `id` posé après le spread
// que subscribeToLots ci-dessus.
export function subscribeToLot(
  residenceId: string,
  lotId: string,
  onData: (lot: Lot | null) => void,
  onError: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, "residences", residenceId, "lots", lotId),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null)
        return
      }
      onData({
        refLot: "",
        batiment: "",
        lot: "",
        typeLot: "",
        isLinkable: false,
        idProprietaire: [],
        idLocataire: [],
        tantiemes: 0,
        ...(snapshot.data() as Partial<Omit<Lot, "id">>),
        id: snapshot.id,
      })
    },
    onError
  )
}

export type LotInput = {
  refLot: string
  batiment: string
  lot: string
  typeLot: string
  isLinkable: boolean
  order: number
  // Tantième général du lot (loi de 1965) - cf. Lot.tantiemes, types/lot.ts.
  tantiemes: number
}

// Mêmes clés que Lot.toJsonForDb() côté app mobile (connectkasa) : on
// n'écrit que les champs gérés depuis cet écran, jamais idLocataire,
// syndicAgency... pour ne pas écraser des données gérées ailleurs
// (attribution de lot). Le rattachement parent-enfant (parentLotId) a sa
// propre fonction dédiée, linkLot, plus bas. `tantiemes` toujours écrit, y
// compris à 0 - même choix explicite que côté app mobile (toJsonForDb),
// jamais omis silencieusement contrairement aux champs texte ci-dessus.
function toFirestoreLotData(input: LotInput) {
  return {
    ...(input.refLot ? { refLot: input.refLot } : {}),
    ...(input.batiment ? { batiment: input.batiment } : {}),
    ...(input.lot ? { lot: input.lot } : {}),
    ...(input.typeLot ? { typeLot: input.typeLot } : {}),
    isLinkable: input.isLinkable,
    order: input.order,
    tantiemes: input.tantiemes,
  }
}

// Nouveau lot : ID auto-généré, reporté dans le champ `id` du document lui
// même (convention Lot.id côté app mobile). Retourne l'id pour permettre un
// ajout de ligne enregistré immédiatement côté BO (LotsSection) - plus de
// brouillon local sans id qui attendrait un clic "Enregistrer" séparé.
export async function createLot(residenceId: string, input: LotInput): Promise<string> {
  const ref = doc(lotsCollection(residenceId))
  await setDoc(ref, { ...toFirestoreLotData(input), id: ref.id, idProprietaire: [] })
  return ref.id
}

export async function updateLot(residenceId: string, id: string, input: LotInput) {
  await setDoc(doc(db, "residences", residenceId, "lots", id), toFirestoreLotData(input), {
    merge: true,
  })
}

// Réorganisation click-and-déplace (LotsSection) - même patron que
// reorderStructures (lib/structures.ts) : écrit `order` en une seule fois
// pour toute la liste, appelé immédiatement après un drop plutôt qu'au
// moment d'un enregistrement groupé.
export async function reorderLots(residenceId: string, orderedIds: string[]) {
  const batch = writeBatch(db)
  orderedIds.forEach((id, index) => {
    batch.update(doc(db, "residences", residenceId, "lots", id), { order: index })
  })
  await batch.commit()
}

export async function deleteLot(residenceId: string, id: string) {
  await deleteDoc(doc(db, "residences", residenceId, "lots", id))
}

// Import en masse (LotImportDialog) - les lignes ont déjà été validées et
// dédupliquées contre l'existant côté client (validateLotImportRows,
// lib/lotImportExport.ts) avant d'arriver ici : aucune vérification
// supplémentaire, uniquement des créations (jamais d'update d'un lot, donc
// jamais d'écrasement d'un lot déjà en base). `startOrder` = nombre de lots
// déjà affichés au moment de la confirmation, pour ajouter les nouveaux à la
// suite plutôt que de réécraser l'ordre existant. Chunké à 400 (limite
// Firestore : 500 opérations par batch).
//
// Rattachement (colonne "Rattaché à") écrit dès la création
// (parentLotId + groupedWithParent, comme linkLot) : sync_lot_tenants est un
// on_document_written, il réagit aussi à une création. Les ids sont générés
// avant écriture pour qu'un lot rattaché puisse viser un lot principal du
// même fichier, et les lots principaux sont écrits en premier : le
// déclencheur du lot rattaché doit trouver son parent déjà en base (sinon
// il ignore le lien, sans nouvelle tentative).
//
// Bâtiments absents de la résidence (validation.structuresToCreate) : créés
// dans le même lot d'écritures, mêmes champs que createStructure
// (lib/structures.ts), à la suite des structures existantes
// (`startStructureOrder`). Les lots référencent déjà leur libellé.
export async function importLots(
  residenceId: string,
  validation: Pick<LotImportValidation, "toCreate" | "structuresToCreate">,
  startOrder: number,
  startStructureOrder = 0
): Promise<void> {
  const inputs = validation.toCreate
  const idByRef = new Map(inputs.map((input) => [input.refLot, doc(lotsCollection(residenceId)).id]))
  const ordered = inputs
    .map((input, index) => ({ input, order: startOrder + index }))
    .sort((a, b) => Number(a.input.parent !== null) - Number(b.input.parent !== null))

  type BatchOperation = (batch: ReturnType<typeof writeBatch>) => void
  const structureOperations: BatchOperation[] = validation.structuresToCreate.map(
    ({ type, name, etage, hasUnderground }, index) =>
      (batch) =>
        batch.set(doc(collection(db, "residences", residenceId, "structures")), {
          name,
          type,
          etage,
          hasUnderground,
          elements: [],
          order: startStructureOrder + index,
          hasDifferentSyndic: false,
          syndicAgency: null,
          geranceRef: null,
        })
  )
  const lotOperations: BatchOperation[] = ordered.map(
    ({ input, order }) =>
      (batch) => {
        const { parent, ...lotInput } = input
        const id = idByRef.get(input.refLot)!
        const parentLotId =
          parent === null ? null : parent.kind === "existing" ? parent.id : idByRef.get(parent.refLot)
        batch.set(doc(db, "residences", residenceId, "lots", id), {
          ...toFirestoreLotData({ ...lotInput, order }),
          id,
          idProprietaire: [],
          ...(parentLotId ? { parentLotId, groupedWithParent: true } : {}),
        })
      }
  )
  const operations: BatchOperation[] = [...structureOperations, ...lotOperations]

  for (let i = 0; i < operations.length; i += 400) {
    const batch = writeBatch(db)
    operations.slice(i, i + 400).forEach((operation) => operation(batch))
    await batch.commit()
  }
}

// Rattache (ou détache si parentLotId est null) un lot dépendant
// (isLinkable=true, ex: parking/cave) à un lot principal (ex: appartement) -
// déclenche sync_lot_tenants côté serveur (functions_python/main.py), qui
// recopie idProprietaire du parent vers l'enfant (et idLocataire puisque
// groupedWithParent est toujours vrai ici, pas de granularité exposée côté
// BO). Action consciente, pas un simple champ descriptif - fonction séparée
// de updateLot/toFirestoreLotData à dessein.
export async function linkLot(residenceId: string, childLotId: string, parentLotId: string | null) {
  await updateDoc(doc(db, "residences", residenceId, "lots", childLotId), {
    parentLotId: parentLotId ?? deleteField(),
    groupedWithParent: parentLotId !== null,
  })
}

// Case « Masqué » (LotsSection) - fonction à part de updateLot pour n'écrire
// le champ que sur les lots réellement masqués ou démasqués.
export async function setLotHidden(residenceId: string, lotId: string, isHidden: boolean) {
  await updateDoc(doc(db, "residences", residenceId, "lots", lotId), { isHidden })
}

// Détache un lot dépendant de son lot principal ET le libère (superAdmin,
// bouton « Détacher » de LotDetailPage) : sync_lot_tenants ne retire pas de
// lui-même les propriétaires/locataires recopiés du parent quand le lien
// disparaît, ils sont donc retirés dans la même écriture (archivage de leur
// users/{uid}/lots/{lotId} sous lotsOld par sync_lot_tenants, comme
// revokeLotRole). Les uids hérités sont ceux du parent au moment du clic.
export async function detachLot(residenceId: string, childLotId: string) {
  const childRef = doc(db, "residences", residenceId, "lots", childLotId)
  const child = (await getDoc(childRef)).data() ?? {}
  const parentLotId = child.parentLotId as string | undefined
  const parent = parentLotId ? ((await getDoc(doc(db, "residences", residenceId, "lots", parentLotId))).data() ?? {}) : {}
  const inheritedOwners = ((parent.idProprietaire as string[] | undefined) ?? []).filter((uid) =>
    ((child.idProprietaire as string[] | undefined) ?? []).includes(uid)
  )
  const inheritedTenants = child.groupedWithParent
    ? ((parent.idLocataire as string[] | undefined) ?? []).filter((uid) =>
        ((child.idLocataire as string[] | undefined) ?? []).includes(uid)
      )
    : []
  await updateDoc(childRef, {
    parentLotId: deleteField(),
    groupedWithParent: false,
    ...(inheritedOwners.length ? { idProprietaire: arrayRemove(...inheritedOwners) } : {}),
    ...(inheritedTenants.length ? { idLocataire: arrayRemove(...inheritedTenants) } : {}),
  })
}

export type LotRole = "Propriétaire" | "Locataire"

// Rattache un uid comme propriétaire/locataire d'un lot depuis le BO
// (ResidentDetailPage "Ajouter un lot", LotDetailPage "Ajouter") - écrit
// directement idProprietaire/idLocataire (réservé isSuperAdmin côté
// firestore.rules, jamais ouvert à Agence/Agent sur ce champ précis,
// contrairement à isApprovedLot) plutôt que de créer users/{uid}/lots
// nous-mêmes (create y exige isOwner(uid), impossible depuis le BO). La
// Cloud Function sync_lot_tenants (functions_python/main.py) réagit à cet
// ArrayUnion et crée elle-même users/{uid}/lots/{lotId} (isApprovedLot:
// true) si besoin - même mécanisme que l'ajout d'un locataire par son
// propriétaire côté app.
export async function grantLotRole(
  residenceId: string,
  lotId: string,
  uid: string,
  role: LotRole
) {
  const field = role === "Propriétaire" ? "idProprietaire" : "idLocataire"
  await updateDoc(doc(db, "residences", residenceId, "lots", lotId), {
    [field]: arrayUnion(uid),
  })
}

// Retire un uid de idProprietaire/idLocataire (même garde côté règles que
// grantLotRole ci-dessus) - sync_lot_tenants archive alors users/{uid}/
// lots/{lotId} (et ses documents) sous lotsOld avant de le supprimer,
// exactement comme une révocation faite par le propriétaire lui-même côté
// app. Ne PAS supprimer users/{uid}/lots/{lotId} directement depuis le BO :
// ce document ne serait alors plus dans idProprietaire/idLocataire côté
// résidence, mais l'inverse resterait vrai (incohérence), et l'archivage
// lotsOld n'aurait pas lieu.
export async function revokeLotRole(
  residenceId: string,
  lotId: string,
  uid: string,
  role: LotRole
) {
  const field = role === "Propriétaire" ? "idProprietaire" : "idLocataire"
  await updateDoc(doc(db, "residences", residenceId, "lots", lotId), {
    [field]: arrayRemove(uid),
  })
}
