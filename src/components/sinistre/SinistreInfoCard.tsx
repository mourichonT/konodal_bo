import { ChevronDown } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { SinistrePriorityIcon } from "@/components/SinistrePriorityIcon"
import { cn } from "@/lib/utils"
import { sinistreBuildings } from "@/lib/sinistreProgress"
import type { SinistreDeclarant } from "@/hooks/useSinistreDeclarants"
import {
  SINISTRE_PRIORITIES,
  SINISTRE_STATUSES,
  sinistrePriorityLabels,
  sinistreStatusDotClass,
  sinistreStatusLabels,
  sinistreStatusTextClass,
  type Sinistre,
  type SinistrePriority,
  type SinistreStatus,
} from "@/types/sinistre"

const TRIGGER =
  "flex w-fit items-center gap-2 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm font-medium outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"

const unique = (values: string[]) => [...new Set(values.map((v) => v.trim()).filter(Boolean))]
const day = (d: Date) => d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })

// « C-11 et C-12 », « A, B et C ».
function joinFr(values: string[]): string {
  return values.length <= 1 ? (values[0] ?? "") : `${values.slice(0, -1).join(", ")} et ${values[values.length - 1]}`
}

// Carte « Informations » : type, résidence, où, éléments, signalements,
// statut (le cycle de l'app, gardé pour les cas hors parcours) et priorité.
export function SinistreInfoCard({
  sinistre,
  items,
  declarants,
  residenceName,
  residenceAddress,
  updatingStatus,
  updatingPriority,
  onStatusChange,
  onPriorityChange,
}: {
  sinistre: Sinistre
  items: Sinistre[]
  declarants: Record<string, SinistreDeclarant>
  residenceName: string | null
  residenceAddress: string
  updatingStatus: boolean
  updatingPriority: boolean
  onStatusChange: (statut: SinistreStatus) => void
  onPriorityChange: (priority: SinistrePriority) => void
}) {
  const buildings = sinistreBuildings(items, declarants)
  const floors = unique(items.map((i) => i.locationFloor))
  const where = [buildings.length ? `Bât. ${joinFr(buildings)}` : "", floors.join(", ")].filter(Boolean).join(" · ")
  const elements = unique(items.map((i) => i.locationElement)).join(", ")
  const dates = items.map((i) => i.creationDate).filter((d): d is Date => !!d).sort((a, b) => a.getTime() - b.getTime())
  const span =
    dates.length === 0
      ? ""
      : day(dates[0]) === day(dates[dates.length - 1])
        ? ` · le ${day(dates[0])}`
        : ` · du ${day(dates[0])} au ${day(dates[dates.length - 1])}`
  const statut = sinistre.statut as SinistreStatus

  return (
    <section className="rounded-[24px] border border-[oklch(93%_0.005_100)] bg-card px-5 py-4 shadow-[0_1px_2px_oklch(20%_0_0/0.03),0_14px_34px_-22px_oklch(20%_0_0/0.12)]">
      <h2 className="p-0 pb-3 text-base font-bold">Informations</h2>
      <dl className="grid grid-cols-[96px_minmax(0,1fr)] items-baseline gap-x-3 gap-y-2.5 text-sm">
        <dt className="text-muted-foreground">Type</dt>
        <dd className="font-medium">Sinistre</dd>
        <dt className="text-muted-foreground">Résidence</dt>
        <dd className="font-medium">{[residenceName, residenceAddress].filter(Boolean).join(", ") || "—"}</dd>
        <dt className="text-muted-foreground">Où</dt>
        <dd className="font-medium">{where || "—"}</dd>
        <dt className="text-muted-foreground">Éléments</dt>
        <dd className="font-medium">{elements || "—"}</dd>
        <dt className="text-muted-foreground">Signalements</dt>
        <dd className="font-medium">
          {items.length}
          {span}
        </dd>
        <dt className="self-center text-muted-foreground">Statut</dt>
        <dd>
          <DropdownMenu>
            <DropdownMenuTrigger disabled={updatingStatus} className={TRIGGER}>
              <span className={cn("size-2 shrink-0 rounded-full", sinistreStatusDotClass[statut])} />
              <span className={sinistreStatusTextClass[statut]}>{sinistreStatusLabels[statut] ?? sinistre.statut}</span>
              <ChevronDown className="size-4 text-muted-foreground" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48">
              <DropdownMenuRadioGroup value={sinistre.statut} onValueChange={(value) => onStatusChange(value as SinistreStatus)}>
                <DropdownMenuLabel>Statut</DropdownMenuLabel>
                {SINISTRE_STATUSES.map((s) => (
                  <DropdownMenuRadioItem
                    key={s}
                    value={s}
                    disabled={s === "Non envoyé" && !!sinistre.declaredDate}
                    className="gap-2"
                  >
                    <span className={cn("size-2 shrink-0 rounded-full", sinistreStatusDotClass[s])} />
                    {sinistreStatusLabels[s]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </dd>
        <dt className="self-center text-muted-foreground">Priorité</dt>
        <dd>
          <DropdownMenu>
            <DropdownMenuTrigger disabled={updatingPriority} className={TRIGGER}>
              <SinistrePriorityIcon priority={sinistre.priority} className="size-3.5" />
              {sinistrePriorityLabels[sinistre.priority]}
              <ChevronDown className="size-4 text-muted-foreground" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-48">
              <DropdownMenuRadioGroup
                value={sinistre.priority}
                onValueChange={(value) => onPriorityChange(value as SinistrePriority)}
              >
                <DropdownMenuLabel>Priorité</DropdownMenuLabel>
                {SINISTRE_PRIORITIES.map((priority) => (
                  <DropdownMenuRadioItem key={priority} value={priority} className="gap-2">
                    <SinistrePriorityIcon priority={priority} className="size-3.5" />
                    {sinistrePriorityLabels[priority]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </dd>
      </dl>
    </section>
  )
}
