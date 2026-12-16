import { createContext } from "react"
import type { Residence } from "@/types/residence"
import type { ServiceType } from "@/types/gerance"

export type AccountRole = {
  accountType: string
  isSuperAdmin: boolean
  // Deux "sièges" vendus par licence à une gérance (une adresse mail = un
  // compte) - même périmètre de résidences, mais seule 'agence' a accès aux
  // actions sensibles/destructrices (cf. isAgenceAccount côté
  // firestore.rules, matrice de droits BO).
  isAgence: boolean
  isAgent: boolean
  // Résolus uniquement pour agence/agent : la gérance où cet uid apparaît
  // dans serviceSyndicAgentUids/geranceLocativeAgentUids (posé par
  // invite_agency_account). null tant que non résolu ou compte non lié.
  geranceId: string | null
  serviceType: ServiceType | null
  // Résidences dont ce compte est le syndic (users/{uid}.proResidenceIds,
  // écrit par le serveur) : seul périmètre où firestore.rules lui laisse
  // lister des comptes. Vide hors agence/agent.
  proResidenceIds: string[]
  loading: boolean
}

export type ScopedResidences = {
  residences: Residence[]
  isUnrestricted: boolean
  proResidenceIds: string[]
  loading: boolean
}

export type ScopedResidenceIds = {
  // null = pas de restriction (superAdmin) ; Set<string> = uniquement ces
  // résidences (agence/agent, vide pour un rôle non concerné et tant que le
  // rôle/le portefeuille se charge - jamais "tout" par défaut).
  scopedResidenceIds: Set<string> | null
  loading: boolean
}

// Rôle et périmètre du compte connecté, calculés une seule fois pour tout le
// BO (AccountScopeProvider) : avant, chaque composant qui les demandait
// ouvrait ses propres écoutes (une douzaine sur users/{uid}, sept sur les
// résidences au tableau de bord) et chaque page réservée réaffichait
// « Chargement… » (audit du 15/12/2026, L4). Deux contextes : un changement
// de résidence (totalLot, csmembers…) ne redessine pas ceux qui ne lisent
// que le rôle.
export const AccountRoleContext = createContext<AccountRole | null>(null)
export const ScopedResidencesContext = createContext<{
  scoped: ScopedResidences
  ids: ScopedResidenceIds
} | null>(null)
