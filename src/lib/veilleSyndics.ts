import { httpsCallable } from "firebase/functions"
import { functions } from "@/firebase"

// Veille des changements de syndic (functions_python/veille_syndics.py,
// 08/12/2026) : le serveur suit, département par département, les
// copropriétés du registre national d'immatriculation (RNIC, Anah, open
// data quotidien) et repère chaque changement de syndic. Lue par la page
// « Veille syndics » du BO (superAdmin) et le tableau de bord de l'espace
// apporteur. Fichier identique dans les deux worktrees (feat/konodal-pro,
// feat/apporteurs).

export type SyndicWatchEventType = "changement" | "passage_pro" | "passage_benevole" | "sans_syndic" | "nouvelle"

export const EVENT_LABELS: Record<SyndicWatchEventType, string> = {
  changement: "Changement de syndic",
  passage_pro: "Syndic professionnel désigné",
  passage_benevole: "Passage en syndic bénévole",
  sans_syndic: "Plus de syndic",
  nouvelle: "Nouvelle copropriété",
}

export type SyndicRef = {
  type: string | null
  nom: string | null
  siret: string | null
  mandat?: string | null
  finMandat?: string | null
}

export type SyndicWatchEvent = {
  id: string
  type: SyndicWatchEventType
  numero: string
  nom: string
  adresse: string
  commune: string
  codeInsee: string
  codePostal: string
  nbLots: number | null
  nbLotsHabitation: number | null
  lat: number | null
  lng: number | null
  ancien: SyndicRef | null
  nouveau: SyndicRef
  // Date de mise à jour de la fiche au registre (AAAA-MM-JJ).
  dateMaj: string | null
  // Cession de portefeuille ou fusion probable : même passage d'un syndic à
  // un autre sur au moins 10 copropriétés le même jour.
  bloc: boolean
  detecteLe: number | null
}

export type SyndicWatchDepartement = {
  code: string
  actif: boolean
  // Copie de départ terminée : les changements sont suivis.
  pret: boolean
  copros: number
  derniereMaj: string | null
  derniereExecution: number | null
  // superAdmin seulement.
  curseur?: string | null
  dernierBilan?: { lus: number | null; evenements: number | null; le: number | null }
  erreur?: string | null
  erreurLe?: number | null
}

export type SyndicRanking = { nom: string; gains: number; pertes: number; solde: number }

export type SyndicEcheance = {
  numero: string
  nom: string
  adresse: string
  commune: string
  nbLots: number | null
  nbLotsHabitation: number | null
  syndicNom: string | null
  syndicSiret: string | null
  finMandat: string
}

export type SyndicWatchData = {
  departements: SyndicWatchDepartement[]
  departement: string | null
  jours?: number
  depuis?: string
  evenements?: SyndicWatchEvent[]
  tronque?: boolean
  parType?: Record<SyndicWatchEventType, number>
  blocs?: number
  communes?: { commune: string; evenements: number }[]
  gagnants?: SyndicRanking[]
  perdants?: SyndicRanking[]
  echeances?: SyndicEcheance[]
  echeancesTronque?: boolean
  echeanceJours?: number
  sansSyndic?: number | null
}

export async function fetchSyndicWatch(departement?: string | null, jours = 90): Promise<SyndicWatchData> {
  const call = httpsCallable<{ departement?: string | null; jours: number }, SyndicWatchData>(functions, "syndic_watch_data")
  return (await call({ departement, jours })).data
}

// superAdmin : suivre un département, arrêter de le suivre (données
// gardées) ou relancer le suivi tout de suite.
export async function adminSyndicWatch(
  action: "ajouter" | "retirer" | "lancer",
  departement: string
): Promise<SyndicWatchDepartement> {
  const call = httpsCallable<{ action: string; departement: string }, SyndicWatchDepartement>(
    functions,
    "syndic_watch_admin",
    { timeout: 540_000 }
  )
  return (await call({ action, departement })).data
}

export function frIsoDate(iso?: string | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "")
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "—"
}

export function syndicLabel(ref: SyndicRef | null | undefined): string {
  if (!ref) return "—"
  if (ref.type === "professionnel") return ref.nom || "Syndic professionnel"
  if (ref.type === "bénévole") return "Syndic bénévole"
  if (ref.type === "coopératif") return "Syndic coopératif"
  return "Non renseigné"
}

export function lotsLabel(nbLots: number | null, nbLotsHabitation: number | null): string {
  if (nbLots == null) return "—"
  return nbLotsHabitation ? `${nbLots} lots (${nbLotsHabitation} logements)` : `${nbLots} lots`
}

// Libellé lisible d'un nom d'usage du registre (souvent en majuscules) :
// première lettre de chaque mot en capitale.
export function prettyName(raw: string): string {
  const s = raw.trim()
  if (!s || s !== s.toUpperCase()) return s
  const small = new Set(["de", "du", "des", "la", "le", "les", "et", "à", "a", "au", "aux", "en", "sur"])
  return s
    .toLowerCase()
    .split(" ")
    .map((w, i) => (i > 0 && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ")
}
