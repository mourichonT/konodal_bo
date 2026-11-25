import { useState } from "react"
import { ChevronDown, ChevronUp, EyeOff, Mail, Phone } from "lucide-react"
import { Button } from "@/components/ui/button"
import { SinistreMediaViewer } from "@/components/SinistreMediaViewer"
import { cn } from "@/lib/utils"
import {
  declarantBuilding,
  declarantName,
  type SinistreDeclarant,
} from "@/hooks/useSinistreDeclarants"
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

const dateTime = (d: Date) =>
  `le ${d.toLocaleDateString("fr-FR")} à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`

// « Signalements » : la déclaration principale puis celles des voisins
// rattachées au même sinistre (posts/{id}/signalements), chacune avec son
// auteur, son lot, sa photo et ses coordonnées.
export function SinistreSignalementsCard({
  items,
  declarants,
  defaultOpen,
  onWrite,
}: {
  items: Sinistre[]
  declarants: Record<string, SinistreDeclarant>
  defaultOpen: boolean
  onWrite: (uid: string) => void
}) {
  return (
    <section className="overflow-hidden rounded-[24px] border border-[oklch(93%_0.005_100)] bg-card shadow-[0_1px_2px_oklch(20%_0_0/0.03),0_14px_34px_-22px_oklch(20%_0_0/0.12)]">
      <header className="flex items-center justify-between gap-3 border-b px-5 py-4">
        <h2 className="flex items-center gap-2 p-0 text-base font-bold">
          Signalements
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
            {items.length}
          </span>
        </h2>
        <span className="text-xs text-muted-foreground">Ce que chaque résident a déclaré dans l'app</span>
      </header>
      <ul>
        {items.map((item, i) => (
          <SignalementRow
            key={item.id}
            item={item}
            index={i}
            declarant={declarants[item.user]}
            defaultOpen={defaultOpen}
            onWrite={() => onWrite(item.user)}
          />
        ))}
      </ul>
    </section>
  )
}

function SignalementRow({
  item,
  index,
  declarant,
  defaultOpen,
  onWrite,
}: {
  item: Sinistre
  index: number
  declarant: SinistreDeclarant | undefined
  defaultOpen: boolean
  onWrite: () => void
}) {
  const [open, setOpen] = useState(defaultOpen)
  const name = declarantName(declarant) || "Résident"
  const building = declarantBuilding(declarant)
  const statut = declarant?.lot?.statutResident ?? ""
  const phone = declarant?.user?.phone ?? ""
  const email = declarant?.user?.email ?? ""
  const media = item.pathImage ? (item.isVideo ? "1 vidéo" : "1 photo") : "sans photo"
  const where = [building ? `Bâtiment ${building}` : "", item.locationFloor].filter(Boolean).join(" — ")
  const meta = [
    declarant?.refLot ? `Lot ${declarant.refLot}` : "",
    building ? `Bât. ${building}` : "",
    item.creationDate ? dateTime(item.creationDate) : "",
    media,
  ].filter(Boolean)

  return (
    <li className="border-b last:border-0">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className={cn("flex w-full items-center gap-3 px-5 py-3 text-left hover:bg-muted/40", open && "bg-muted/30")}
      >
        <span
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-bold",
            AVATAR_TONES[index % AVATAR_TONES.length]
          )}
        >
          {initials(name)}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold">{name}</span>
            {statut && (
              <span
                className={cn(
                  "rounded-md px-1.5 py-0.5 text-[11px] font-semibold",
                  statut.toLowerCase().startsWith("locataire")
                    ? "bg-sky-100 text-sky-800"
                    : "bg-emerald-100 text-emerald-800"
                )}
              >
                {statut}
              </span>
            )}
            {index === 0 && (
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
          </span>
          <span className="truncate text-sm">« {item.title || "Sans titre"} »</span>
          <span className="text-xs text-muted-foreground">{meta.join(" · ")}</span>
        </span>
        {item.pathImage && (
          <SinistreMediaViewer pathImage={item.pathImage} className="size-10 shrink-0 rounded-lg" />
        )}
        {open ? (
          <ChevronUp className="size-4 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
        )}
      </button>
      {open && (
        <div className="flex flex-col gap-4 py-4 pr-5 pl-[72px] text-sm">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Localisation" value={where} />
            <Field label="Élément concerné" value={item.locationElement} />
            <Field label="Référence" value={item.id.slice(0, 13)} />
          </div>
          <Field label="Description" value={item.description || "Aucune description."} multiline />
          {item.pathImage && (
            <SinistreMediaViewer pathImage={item.pathImage} className="aspect-[4/3] w-56 rounded-xl" />
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">
              {[phone, email].filter(Boolean).join(" · ") || "Coordonnées non visibles"}
            </span>
            <div className="flex gap-2">
              {phone && (
                <Button variant="outline" size="sm" render={<a href={`tel:${phone.replace(/\s+/g, "")}`} />} nativeButton={false}>
                  <Phone />
                  Appeler
                </Button>
              )}
              {(email || declarant?.lot) && (
                <Button variant="outline" size="sm" onClick={onWrite}>
                  <Mail />
                  Écrire
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </li>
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
