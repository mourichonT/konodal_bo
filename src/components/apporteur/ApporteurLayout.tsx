import { NavLink, Outlet, useLocation } from "react-router-dom"
import logoWhite from "@/assets/logo-horizontal-white.png"
import { useAuth } from "@/lib/auth-context"
import { cn } from "@/lib/utils"
import { ApporteurSpaceProvider } from "./ApporteurSpace"
import { Icon, KWatermark } from "./ui"
import "./apporteur.css"

const TABS = [
  { to: "/apporteur", label: "Tableau de bord", end: true },
  { to: "/apporteur/apports", label: "Mes apports", end: false },
  { to: "/apporteur/credits", label: "Mes crédits", end: false },
]

export const AP_CONTAINER = "mx-auto w-full max-w-[1280px] px-5 lg:px-20"

// En-tête vert et onglets de l'espace apporteur (maquette), sans le menu
// du BO. La saisie d'un apport s'affiche sans les onglets.
export function ApporteurLayout() {
  const { user, logout } = useAuth()
  const { pathname } = useLocation()
  const withTabs = !pathname.startsWith("/apporteur/apporter")

  return (
    <ApporteurSpaceProvider>
      <div className="ap-root flex min-h-svh flex-col">
        <header className="ap-header relative overflow-hidden">
          <KWatermark className="top-[-90px] right-[120px] w-[260px] opacity-[0.07]" />
          <div className={cn(AP_CONTAINER, "relative flex h-16 items-center gap-4")}>
            <img src={logoWhite} alt="Konodal" className="block h-[22px]" />
            <span aria-hidden="true" className="h-5 w-px bg-white/30" />
            <span className="text-[13px] font-bold tracking-[0.06em] text-(--ap-on-dark) uppercase max-sm:hidden">
              Apporteurs d'affaires
            </span>
            <span className="ml-auto truncate text-[13.5px] text-(--ap-on-dark) max-md:hidden">{user?.email}</span>
            <button
              type="button"
              onClick={() => logout()}
              className="flex h-[34px] shrink-0 items-center gap-2 rounded-[10px] border border-white/30 px-3.5 text-[13.5px] font-bold text-white max-md:ml-auto"
            >
              <Icon.logout size={15} />
              Se déconnecter
            </button>
          </div>
        </header>
        {withTabs && (
          <nav aria-label="Navigation" className="border-b border-(--ap-border) bg-white">
            <div className={cn(AP_CONTAINER, "flex gap-7 overflow-x-auto")}>
              {TABS.map((tab) => (
                <NavLink
                  key={tab.to}
                  to={tab.to}
                  end={tab.end}
                  className={({ isActive }) =>
                    cn(
                      "shrink-0 px-0.5 text-sm",
                      isActive
                        ? "border-b-[3px] border-(--ap-accent) pt-4 pb-[13px] font-bold text-(--ap-ink)"
                        : "py-4 font-semibold text-(--ap-muted)"
                    )
                  }
                >
                  {tab.label}
                </NavLink>
              ))}
            </div>
          </nav>
        )}
        <main className={cn(AP_CONTAINER, "flex flex-1 flex-col gap-6 pt-9 pb-14")}>
          <Outlet />
        </main>
      </div>
    </ApporteurSpaceProvider>
  )
}
