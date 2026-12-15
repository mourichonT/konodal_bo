import { Component, type ErrorInfo, type ReactNode } from "react"
import { RefreshCw, TriangleAlert } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { isStaleBuildError, reloadForNewVersion } from "@/lib/staleBuild"

// Écran d'erreur à la place d'une page blanche (audit du 15/12/2026). Posé
// autour de toute l'app (main.tsx) et autour du contenu des pages
// (AppLayout, resetKey = chemin : le menu reste affiché et changer de page
// efface l'erreur). Une version périmée (fichier JS d'une mise en prod
// remplacée) recharge la page d'elle-même, une fois.
type Props = { children: ReactNode; resetKey?: string; fullPage?: boolean }
type State = { error: unknown; resetKey?: string }

export class AppErrorBoundary extends Component<Props, State> {
  state: State = { error: null, resetKey: this.props.resetKey }

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error }
  }

  // Nouvelle page (resetKey) : l'erreur de la page précédente est effacée.
  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey !== state.resetKey ? { error: null, resetKey: props.resetKey } : null
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    if (isStaleBuildError(error) && reloadForNewVersion()) return
    console.error("Erreur d'affichage", error, info.componentStack)
  }

  render() {
    if (!this.state.error) return this.props.children
    const stale = isStaleBuildError(this.state.error)
    return (
      <div
        role="alert"
        className={cn(
          "flex flex-col items-center justify-center gap-3 p-8 text-center",
          this.props.fullPage ? "min-h-svh" : "min-h-[50vh]"
        )}
      >
        <TriangleAlert className="size-8 text-amber-600" />
        <p className="text-lg font-semibold text-[oklch(25%_0.01_150)]">
          {stale ? "Une nouvelle version du portail est en ligne" : "Cette page n'a pas pu s'afficher"}
        </p>
        <p className="max-w-md text-sm text-muted-foreground">
          {stale
            ? "Rechargez la page pour l'utiliser."
            : "Rechargez la page. Si le problème continue, prévenez l'équipe Konodal."}
        </p>
        <Button onClick={() => window.location.reload()}>
          <RefreshCw />
          Recharger la page
        </Button>
      </div>
    )
  }
}
