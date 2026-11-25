import { EyeOff } from "lucide-react"
import { cn } from "@/lib/utils"
import { declarantBuilding, type SinistreDeclarant } from "@/hooks/useSinistreDeclarants"
import type { Sinistre } from "@/types/sinistre"

const AVATAR_TONES = [
  "bg-emerald-100 text-emerald-800",
  "bg-sky-100 text-sky-800",
  "bg-violet-100 text-violet-800",
  "bg-amber-100 text-amber-800",
]

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?"
}

// Morceaux d'un signalement, partagés par la liste et la visionneuse.
export function DeclarantAvatar({ name, index, className }: { name: string; index: number; className?: string }) {
  return (
    <span
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-bold",
        AVATAR_TONES[index % AVATAR_TONES.length],
        className
      )}
    >
      {initials(name)}
    </span>
  )
}

// Statut du résident, « 1re déclaration », « Publié anonymement ».
export function SignalementBadges({
  item,
  declarant,
  first,
}: {
  item: Sinistre
  declarant: SinistreDeclarant | undefined
  first: boolean
}) {
  const statut = declarant?.lot?.statutResident ?? ""
  return (
    <>
      {statut && (
        <span
          className={cn(
            "rounded-md px-1.5 py-0.5 text-[11px] font-semibold",
            statut.toLowerCase().startsWith("locataire") ? "bg-sky-100 text-sky-800" : "bg-emerald-100 text-emerald-800"
          )}
        >
          {statut}
        </span>
      )}
      {first && (
        <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
          1re déclaration
        </span>
      )}
      {item.hideUser && (
        <span className="flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
          <EyeOff className="size-3" />
          Publié anonymement
        </span>
      )}
    </>
  )
}

// Localisation, élément, référence et description d'un signalement.
export function SignalementFields({
  item,
  declarant,
  compact,
}: {
  item: Sinistre
  declarant: SinistreDeclarant | undefined
  compact?: boolean
}) {
  const building = declarantBuilding(declarant)
  const where = [building ? `Bâtiment ${building}` : "", item.locationFloor].filter(Boolean).join(" — ")
  return (
    <>
      <div className={cn("grid gap-3", compact ? "grid-cols-2" : "sm:grid-cols-3")}>
        <Field label="Localisation" value={where} />
        <Field label="Élément concerné" value={item.locationElement} />
        <Field label="Référence" value={item.id.slice(0, 13)} />
      </div>
      <Field label="Description" value={item.description || "Aucune description."} multiline />
    </>
  )
}

function Field({ label, value, multiline }: { label: string; value: string; multiline?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{label}</span>
      <span className={cn("font-medium", multiline ? "font-normal whitespace-pre-line" : "truncate")}>
        {value || "—"}
      </span>
    </div>
  )
}
