import { collection, query, where } from "firebase/firestore"
import { db } from "@/firebase"

// Requêtes des pastilles du menu : seuls les éléments à traiter, filtrés par
// Firestore sur un champ simple (index automatique, aucun index composite à
// déployer). Le statut est toujours posé à la création (app, functions,
// règles), un document sans statut n'existe donc pas.

/** Demandes de résidence (formulaire public), superAdmin. */
export const pendingResidenceRequestsQuery = query(
  collection(db, "residenceRequests"),
  where("status", "==", "pending")
)

/** Demandes de retrait d'un résident (CS), superAdmin. */
export const pendingRemovalRequestsQuery = query(
  collection(db, "residentRemovalRequests"),
  where("status", "==", "pending")
)

/** Paires de comptes en doublon à valider (unificateur), superAdmin. */
export const pendingAccountPairsQuery = query(
  collection(db, "accountDuplicates"),
  where("status", "==", "A_VALIDER")
)

/** Contenus signalés à traiter (modération), superAdmin. */
export const pendingModerationReportsQuery = query(
  collection(db, "moderationReports"),
  where("status", "==", "A_TRAITER")
)

/**
 * Prestataires pas encore approuvés. isApproved est toujours posé à la
 * création (règle contacts : false depuis l'app, true depuis le BO et le
 * serveur).
 */
export const pendingContactsQuery = query(collection(db, "contacts"), where("isApproved", "==", false))
