import type { ReactNode } from "react"
import { Link } from "react-router-dom"
import kWhite from "@/assets/logo-k-white.png"
import { cn } from "@/lib/utils"
import { ETATS, etatLabel, type Apport, type ApportEtat } from "@/lib/apporteurs"

// Briques de l'espace apporteur, d'après la maquette « Apporteurs Affaires
// BO Konodal » (couleurs : apporteur.css).

export const CARD = "rounded-[20px] border border-(--ap-border) bg-white"
export const BTN_PRIMARY =
  "inline-flex h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl bg-(--ap-green) px-4 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50"
export const BTN_OUTLINE =
  "inline-flex h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl border-[1.5px] border-(--ap-green) px-4 text-sm font-bold text-(--ap-green) disabled:cursor-not-allowed disabled:opacity-50"
export const BTN_GHOST =
  "inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-(--ap-border) bg-white px-3 text-[13.5px] font-bold text-(--ap-text-2) disabled:cursor-not-allowed disabled:opacity-50"
export const INPUT =
  "h-11 w-full rounded-xl border border-(--ap-input) bg-white px-3.5 text-sm text-(--ap-ink) shadow-none placeholder:text-(--ap-faint) focus-visible:ring-0 md:text-sm"
export const LABEL = "text-[13px] font-bold text-(--ap-text-2)"
export const H2 = "m-0 text-[17px] font-extrabold text-(--ap-ink)"
export const TH = "px-3 py-2.5 text-left text-xs font-bold tracking-[0.04em] text-(--ap-muted) uppercase"

type IconProps = { size?: number; color?: string; width?: number; className?: string }

function Svg({ size = 16, color = "currentColor", width = 2, className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("shrink-0", className)}
    >
      {children}
    </svg>
  )
}

const path = (d: string) => (props: IconProps) => (
  <Svg {...props}>
    <path d={d} />
  </Svg>
)

export const Icon = {
  residence: path("M4 21V5l8-2v18M12 8l8 2v11M3 21h18M7 8h2M7 12h2M7 16h2M15 13h2M15 17h2"),
  syndic: (p: IconProps) => (
    <Svg {...p}>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M9 7V5a2 2 0 012-2h2a2 2 0 012 2v2M3 13h18" />
    </Svg>
  ),
  gift: (p: IconProps) => (
    <Svg {...p}>
      <rect x="3" y="8" width="18" height="4" rx="1" />
      <path d="M12 8v13M19 12v7a2 2 0 01-2 2H7a2 2 0 01-2-2v-7M7.5 8a2.5 2.5 0 010-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 010 5" />
    </Svg>
  ),
  coins: (p: IconProps) => (
    <Svg {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M15 9.5a3 3 0 00-5.6 1.5 3 3 0 005.6 1.5M8 11h5M8 13.5h5" />
    </Svg>
  ),
  search: (p: IconProps) => (
    <Svg {...p}>
      <circle cx="11" cy="11" r="7" />
      <path d="M20 20l-4-4" />
    </Svg>
  ),
  user: (p: IconProps) => (
    <Svg {...p}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0116 0" />
    </Svg>
  ),
  trend: path("M3 17l6-6 4 4 8-8M15 7h6v6"),
  plus: path("M12 5v14M5 12h14"),
  arrow: path("M5 12h14M13 6l6 6-6 6"),
  back: path("M15 18l-6-6 6-6"),
  chevron: path("M9 6l6 6-6 6"),
  logout: path("M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"),
  send: path("M22 2L11 13M22 2l-7 20-4-9-9-4z"),
  message: path("M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"),
  download: path("M12 3v12M7 10l5 5 5-5M5 21h14"),
  check: path("M5 12.5l4.5 4.5L19 7.5"),
  mail: path("M4 4h16v16H4zM4 7l8 6 8-6"),
  file: path("M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9zM14 3v6h6"),
  x: path("M6 6l12 12M18 6L6 18"),
  copy: (p: IconProps) => (
    <Svg {...p}>
      <rect x="9" y="9" width="12" height="12" rx="2" />
      <path d="M5 15V5a2 2 0 012-2h10" />
    </Svg>
  ),
  // Catégories de cartes cadeaux (maquette).
  multi: path("M3 9a2 2 0 012-2h14a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2zM3 11h18M7 15h4"),
  maison: path("M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6"),
  culture: path("M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2zM4 19V5"),
  courses: path("M3 4h2l2.4 11h11L21 7H6.2M9 20h.01M18 20h.01"),
  mode: path("M8 3l-5 3 2 4 2-1v12h10V9l2 1 2-4-5-3c0 2-2 3-4 3s-4-1-4-3z"),
  voyages: path(
    "M10 14L3 11l1-2 8 1 4-6h2l-2 7 4 1 1-2h2l-1 4 1 4h-2l-1-2-4 1 2 7h-2l-4-6-8 1-1-2z"
  ),
}

// Filigrane du K blanc sur les blocs verts.
export function KWatermark({ className }: { className: string }) {
  return <img src={kWhite} alt="" aria-hidden="true" className={cn("pointer-events-none absolute", className)} />
}

export function ApportIcon({ kind, size = 36 }: { kind: Apport["kind"]; size?: number }) {
  const res = kind === "residence"
  const I = res ? Icon.residence : Icon.syndic
  return (
    <span
      className="flex shrink-0 items-center justify-center"
      style={{
        width: size,
        height: size,
        borderRadius: size >= 46 ? 13 : 10,
        background: res ? "var(--ap-green-soft)" : "var(--ap-blue-bg)",
      }}
    >
      <I size={Math.round(size / 2)} color={res ? "var(--ap-green)" : "var(--ap-blue)"} />
    </span>
  )
}

export function StatusPill({ apport, etat, className }: { apport: Apport; etat: ApportEtat; className?: string }) {
  const meta = ETATS[etat]
  return (
    <span
      className={cn(
        "inline-flex h-[26px] items-center gap-1.5 rounded-[13px] px-2.5 text-[12.5px] font-bold whitespace-nowrap",
        className
      )}
      style={{ background: meta.bg, color: meta.fg }}
    >
      <span aria-hidden="true" className="size-[7px] rounded-full" style={{ background: meta.fg }} />
      {etatLabel(apport, etat)}
    </span>
  )
}

export function Progress({ value, title, track = "var(--ap-line)", bar = "var(--ap-bar)" }: {
  value: number
  title?: string
  track?: string
  bar?: string
}) {
  return (
    <div className="h-1.5 rounded-[3px]" style={{ background: track }}>
      <div title={title} className="h-full rounded-[3px]" style={{ width: `${value}%`, background: bar }} />
    </div>
  )
}

export function PageTitle({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-end">
      <div className="min-w-0 flex-1">
        <h1 className="m-0 text-[30px] font-extrabold tracking-[-0.02em] text-(--ap-ink)">{title}</h1>
        {subtitle && <p className="mt-1.5 mb-0 text-[15px] text-(--ap-sub)">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
    </div>
  )
}

export function Numbered({ n, children, className }: { n: number; children: ReactNode; className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5 text-base font-extrabold text-(--ap-ink)", className)}>
      <span className="inline-flex size-[26px] items-center justify-center rounded-lg bg-(--ap-green-soft) text-[13px] font-extrabold text-(--ap-green)">
        {n}
      </span>
      {children}
    </span>
  )
}

export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="flex items-center gap-1.5 self-start text-[13.5px] font-bold">
      <Icon.back size={16} width={2.4} />
      {children}
    </Link>
  )
}

export function ApportButtons() {
  return (
    <>
      <Link to="/apporteur/apporter?type=syndic" className={BTN_OUTLINE}>
        <Icon.plus size={16} width={2.4} />
        Apporter un syndic
      </Link>
      <Link to="/apporteur/apporter?type=residence" className={cn(BTN_PRIMARY, "text-white")}>
        <Icon.plus size={16} width={2.4} />
        Apporter une résidence
      </Link>
    </>
  )
}

export const credits = (value: number) => value.toLocaleString("fr-FR", { maximumFractionDigits: 2 })

// Encart cartes cadeaux (maquette : « g.title / g.textB / g.textE »), selon
// que l'échange est ouvert ou « bientôt ».
export function GiftPromo({ on, balance, variant }: { on: boolean; balance: number; variant: "dashboard" | "credits" }) {
  const title = on ? "Échangez vos crédits" : "Bientôt : des cartes cadeaux"
  const text =
    variant === "dashboard"
      ? on
        ? `Vos ${credits(balance)} crédits peuvent devenir une carte cadeau, envoyée par mail.`
        : `Vous pourrez échanger vos ${credits(balance)} crédits contre des cartes cadeaux, directement ici.`
      : on
        ? "Multi-enseignes, bricolage, culture, supermarchés… la carte arrive par mail."
        : "Échangez vos crédits contre des cartes cadeaux (Amazon et d’autres enseignes), directement ici."
  return (
    <div className="flex items-start gap-3.5 rounded-[20px] bg-(--ap-amber-bg) px-[22px] py-5">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white">
        <Icon.gift size={20} color="var(--ap-amber)" />
      </span>
      <div>
        <div className="text-[14.5px] font-bold text-(--ap-amber-title)">{title}</div>
        <div className="mt-0.5 text-[13.5px] leading-normal text-(--ap-amber-text)">{text}</div>
        {on && (
          <Link
            to="/apporteur/credits/echanger"
            className="mt-2.5 inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-(--ap-amber) px-3.5 text-[13.5px] font-bold text-white"
          >
            Choisir une carte cadeau
            <Icon.arrow size={15} width={2.4} />
          </Link>
        )}
      </div>
    </div>
  )
}

// Bouton « Échanger mes crédits » des blocs verts (lien blanc).
export function ExchangeLink({ className, size = "sm" }: { className?: string; size?: "sm" | "md" }) {
  return (
    <Link
      to="/apporteur/credits/echanger"
      className={cn(
        "relative inline-flex items-center self-start font-extrabold text-(--ap-green-ink)",
        size === "sm" ? "mt-2 h-8 gap-1.5 rounded-[9px] bg-white px-3 text-[13px]" : "h-[42px] gap-2 rounded-xl bg-white px-4 text-sm",
        className
      )}
    >
      <Icon.gift size={size === "sm" ? 14 : 16} width={2.2} />
      Échanger mes crédits
    </Link>
  )
}

export function Loading() {
  return <p className="text-sm text-(--ap-muted)">Chargement…</p>
}
