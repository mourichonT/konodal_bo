import { useContext } from "react"
import { ScopedResidencesContext, type ScopedResidenceIds, type ScopedResidences } from "@/lib/accountScopeContext"

export type { ScopedResidenceIds } from "@/lib/accountScopeContext"

function useScopeContext() {
  const scope = useContext(ScopedResidencesContext)
  if (!scope) throw new Error("Périmètre demandé hors de AccountScopeProvider")
  return scope
}

// Résidences du périmètre du compte connecté (toutes pour un superAdmin, le
// portefeuille de sa gérance pour une agence/un agent syndic), lues une fois
// pour tout le BO par AccountScopeProvider (voir ce composant pour les
// règles de périmètre).
export function useScopedResidences(): ScopedResidences {
  return useScopeContext().scoped
}

// Ids du périmètre, pour filtrer ce qui ne part pas de la liste des
// résidences (utilisateurs, contacts...) : null = pas de restriction
// (superAdmin). Même Set tant que la liste ne change pas.
export function useScopedResidenceIds(): ScopedResidenceIds {
  return useScopeContext().ids
}
