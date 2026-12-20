import type { ReactNode } from "react"
import { Navigate } from "react-router-dom"
import { useAuth } from "@/lib/auth-context"
import { useAccountRole } from "@/hooks/useAccountRole"

// Porte de l'espace apporteur d'affaires (/apporteur) : tout autre compte
// repart vers le BO, où ProtectedRoute décide.
export function RequireApporteur({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth()
  const { isApporteur, loading: roleLoading } = useAccountRole()

  if (authLoading || (user && roleLoading)) {
    return (
      <div className="flex min-h-svh items-center justify-center text-sm text-muted-foreground">Chargement…</div>
    )
  }
  if (!user) return <Navigate to="/login" replace />
  if (!isApporteur) return <Navigate to="/" replace />
  return children
}
