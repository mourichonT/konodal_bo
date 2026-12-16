import { useContext } from "react"
import { AccountRoleContext, type AccountRole } from "@/lib/accountScopeContext"

export type { AccountRole } from "@/lib/accountScopeContext"

// Rôle du compte connecté (superAdmin, agence, agent), calculé une fois pour
// tout le BO par AccountScopeProvider (main.tsx) : plus une écoute de
// users/{uid} et des gérances par composant.
export function useAccountRole(): AccountRole {
  const role = useContext(AccountRoleContext)
  if (!role) throw new Error("useAccountRole doit être utilisé sous AccountScopeProvider")
  return role
}
