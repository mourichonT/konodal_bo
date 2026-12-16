import { useEffect, useMemo, useState, type ReactNode } from "react"
import { useAuth } from "@/lib/auth-context"
import { subscribeToUserDoc } from "@/lib/users"
import { subscribeToGerances } from "@/lib/gerances"
import { subscribeToResidences, subscribeToResidencesForGerance } from "@/lib/residences"
import { idsKey } from "@/hooks/usePerResidence"
import {
  AccountRoleContext,
  ScopedResidencesContext,
  type AccountRole,
  type ScopedResidenceIds,
  type ScopedResidences,
} from "@/lib/accountScopeContext"
import type { Gerance, ServiceType } from "@/types/gerance"
import type { Residence } from "@/types/residence"

// Chaque donnée chargée garde la clé de ce qui l'a demandée (compte,
// gérance) : « en chargement » se déduit de cette clé, sans délai. Avec un
// simple booléen remis à vrai dans un effect, le rendu qui suit une
// connexion voyait encore « chargé, pas superAdmin », et RequireSuperAdmin
// renvoyait à l'accueil (les anciens hooks, montés après la connexion,
// partaient de « en chargement »).
type UserState = { uid: string; accountType: string | null; proResidenceIds: string[] }
type GerancesState = { uid: string; gerances: Gerance[] }
type ResidencesState = { key: string; residences: Residence[] }

// Rôle et périmètre du compte connecté, pour tout le BO (cf.
// lib/accountScopeContext.ts) : une écoute de users/{uid}, une des gérances
// (agence/agent) et une des résidences du périmètre, partagées par
// useAccountRole, useIsSuperAdmin, useScopedResidences et
// useScopedResidenceIds.
export function AccountScopeProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const uid = user?.uid ?? null
  const [userState, setUserState] = useState<UserState | null>(null)
  const [gerancesState, setGerancesState] = useState<GerancesState | null>(null)
  const [residencesState, setResidencesState] = useState<ResidencesState | null>(null)

  // Fiche du compte sans la sous-fiche d'identité : seuls accountType et
  // proResidenceIds servent ici.
  useEffect(() => {
    if (!uid) return
    return subscribeToUserDoc(
      uid,
      (konodalUser) => {
        // Même tableau tant que la liste ne change pas : la fiche du compte
        // bouge souvent (lastSeen, préférences…) et un nouveau tableau à
        // chaque instantané relançait les écoutes qui en dépendent.
        const next = konodalUser?.proResidenceIds ?? []
        setUserState((prev) => ({
          uid,
          accountType: konodalUser?.accountType ?? null,
          proResidenceIds: prev?.uid === uid && idsKey(prev.proResidenceIds) === idsKey(next) ? prev.proResidenceIds : next,
        }))
      },
      () => setUserState({ uid, accountType: null, proResidenceIds: [] })
    )
  }, [uid])

  const currentUser = uid && userState?.uid === uid ? userState : null
  const userLoading = !!uid && !currentUser
  const accountType = currentUser?.accountType ?? null
  const proResidenceIds = currentUser?.proResidenceIds ?? EMPTY_IDS
  const isSuperAdmin = accountType === "superAdmin"
  const isAgence = accountType === "agence"
  const isAgent = accountType === "agent"
  const needsGerance = !!uid && (isAgence || isAgent)

  // Peu de gérances au total (annuaire agences) : un seul subscribeToGerances
  // déjà utilisé par AgencesPage, pas besoin d'une requête where() dédiée
  // pour retrouver celle qui référence cet uid.
  useEffect(() => {
    if (!needsGerance || !uid) return
    return subscribeToGerances(
      (gerances) => setGerancesState({ uid, gerances }),
      () => setGerancesState((prev) => ({ uid, gerances: prev?.uid === uid ? prev.gerances : [] }))
    )
  }, [needsGerance, uid])

  const gerances = needsGerance && gerancesState?.uid === uid ? gerancesState.gerances : null
  const gerancesLoading = needsGerance && !gerances

  const { geranceId, serviceType } = useMemo(() => {
    if (!uid || !gerances) return { geranceId: null, serviceType: null }
    for (const g of gerances) {
      if (g.serviceSyndicAgentUids?.includes(uid)) {
        return { geranceId: g.id, serviceType: "serviceSyndic" as ServiceType }
      }
      if (g.geranceLocativeAgentUids?.includes(uid)) {
        return { geranceId: g.id, serviceType: "geranceLocative" as ServiceType }
      }
    }
    return { geranceId: null, serviceType: null }
  }, [gerances, uid])

  const roleLoading = userLoading || gerancesLoading
  const role = useMemo<AccountRole>(
    () => ({
      accountType: accountType ?? "utilisateur",
      isSuperAdmin,
      isAgence,
      isAgent,
      geranceId,
      serviceType,
      proResidenceIds,
      loading: roleLoading,
    }),
    [accountType, isSuperAdmin, isAgence, isAgent, geranceId, serviceType, proResidenceIds, roleLoading]
  )

  // Résidences du périmètre, lues à la source : toute la collection pour un
  // superAdmin, uniquement le portefeuille de sa gérance pour un compte
  // agence/agent syndic - une résidence hors portefeuille n'est jamais lue,
  // ni a fortiori ses sous-collections (sinistres, events, lots...) par les
  // hooks cross-résidence qui partent de cette liste. Aucune lecture tant que
  // le rôle n'est pas connu : sans ça, le fan-out partait sur TOUTES les
  // résidences le temps du chargement, et chaque résidence hors portefeuille
  // levait un "permission denied". geranceLocative (accès par LOT, cf.
  // isProfessionnelLot côté firestore.rules) n'est pas couvert : ces comptes
  // n'ont pas de vue résidence-large - limitation assumée pour cette
  // première itération du RBAC.
  const isSyndicProfessional = (isAgence || isAgent) && serviceType === "serviceSyndic"
  // "*" = toute la collection (superAdmin), sinon l'id de la gérance.
  const residencesSource =
    roleLoading || !uid ? null : isSuperAdmin ? "*" : isSyndicProfessional && geranceId ? geranceId : null
  const residencesKey = residencesSource ? `${uid}|${residencesSource}` : null
  useEffect(() => {
    if (!residencesKey || !residencesSource) return
    const onData = (residences: Residence[]) => setResidencesState({ key: residencesKey, residences })
    const onError = () =>
      setResidencesState((prev) => ({
        key: residencesKey,
        residences: prev?.key === residencesKey ? prev.residences : [],
      }))
    return residencesSource === "*"
      ? subscribeToResidences(onData, onError)
      : subscribeToResidencesForGerance(residencesSource, onData, onError)
  }, [residencesKey, residencesSource])

  const loadedResidences = residencesKey && residencesState?.key === residencesKey ? residencesState.residences : null
  const residences = loadedResidences ?? EMPTY_RESIDENCES
  const scopeLoading = roleLoading || (!!residencesKey && !loadedResidences)
  const scoped = useMemo<ScopedResidences>(
    () => ({ residences, isUnrestricted: isSuperAdmin, proResidenceIds, loading: scopeLoading }),
    [residences, isSuperAdmin, proResidenceIds, scopeLoading]
  )

  // Ids du périmètre, pour filtrer ce qui ne part pas de la liste des
  // résidences (utilisateurs, contacts...). Agence/agent : limités aux
  // résidences de proResidenceIds, seules que firestore.rules lui laisse
  // interroger dans users - une seule résidence hors liste ferait refuser
  // toute la requête array-contains-any. Clé texte des ids (null = pas de
  // restriction) : le Set ne change que si la liste change, pas à chaque
  // instantané de la collection residences (totalLot, csmembers…).
  let scopedKey: string | null = null
  if (!isSuperAdmin || scopeLoading) {
    const allowed = new Set(proResidenceIds)
    scopedKey = idsKey(residences.map((r) => r.id).filter((id) => allowed.has(id)))
  }
  const ids = useMemo<ScopedResidenceIds>(
    () => ({
      scopedResidenceIds: scopedKey === null ? null : new Set(scopedKey ? scopedKey.split(",") : []),
      loading: scopeLoading,
    }),
    [scopedKey, scopeLoading]
  )

  const scopeValue = useMemo(() => ({ scoped, ids }), [scoped, ids])

  return (
    <AccountRoleContext.Provider value={role}>
      <ScopedResidencesContext.Provider value={scopeValue}>{children}</ScopedResidencesContext.Provider>
    </AccountRoleContext.Provider>
  )
}

const EMPTY_IDS: string[] = []
const EMPTY_RESIDENCES: Residence[] = []
