import { useState } from "react"
import { ChevronDown, ChevronUp, Mail, Phone } from "lucide-react"
import { Button } from "@/components/ui/button"
import { SinistreSignalementsGallery } from "@/components/sinistre/SinistreSignalementsGallery"
import { DeclarantAvatar, SignalementBadges, SignalementFields } from "@/components/sinistre/SignalementParts"
import { cn } from "@/lib/utils"
import { declarantBuilding, declarantName, type SinistreDeclarant } from "@/hooks/useSinistreDeclarants"
import type { Sinistre } from "@/types/sinistre"

const dateTime = (d: Date) =>
  `le ${d.toLocaleDateString("fr-FR")} à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`

// « Signalements » (colonne de gauche) : les photos et vidéos de tous les
// signalements, puis la déclaration principale et celles des voisins
// rattachées au même sinistre (posts/{id}/signalements), chacune avec son
// auteur, son lot et ses coordonnées.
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
      <header className="flex flex-col gap-0.5 px-5 pt-4 pb-3">
        <h2 className="flex items-center gap-2 p-0 text-base font-bold">
          Signalements
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
            {items.length}
          </span>
        </h2>
        <span className="text-xs text-muted-foreground">Ce que chaque résident a déclaré dans l'app</span>
      </header>
      <div className="px-5 pb-4">
        <SinistreSignalementsGallery items={items} declarants={declarants} />
      </div>
      <ul className="border-t">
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
  const phone = declarant?.user?.phone ?? ""
  const email = declarant?.user?.email ?? ""
  const media = item.pathImage ? (item.isVideo ? "1 vidéo" : "1 photo") : "sans photo"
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
        className={cn("flex w-full items-start gap-3 px-5 py-3 text-left hover:bg-muted/40", open && "bg-muted/30")}
      >
        <DeclarantAvatar name={name} index={index} className="size-9" />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold">{name}</span>
            <SignalementBadges item={item} declarant={declarant} first={index === 0} />
          </span>
          <span className="truncate text-sm">« {item.title || "Sans titre"} »</span>
          <span className="text-xs text-muted-foreground">{meta.join(" · ")}</span>
        </span>
        {open ? (
          <ChevronUp className="mt-1 size-4 shrink-0 text-muted-foreground" />
        ) : (
          <ChevronDown className="mt-1 size-4 shrink-0 text-muted-foreground" />
        )}
      </button>
      {open && (
        <div className="flex flex-col gap-4 px-5 pt-1 pb-4 text-sm">
          <SignalementFields item={item} declarant={declarant} compact />
          <div className="flex flex-col gap-2">
            <span className="text-xs break-all text-muted-foreground">
              {[phone, email].filter(Boolean).join(" · ") || "Coordonnées non visibles"}
            </span>
            <div className="flex flex-wrap gap-2">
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
