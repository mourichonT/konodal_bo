import { useState, type KeyboardEvent } from "react"
import { ChevronLeft, ChevronRight, ImageOff, Mail, Maximize2, Phone } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { SinistreMediaViewer } from "@/components/SinistreMediaViewer"
import { DeclarantAvatar, SignalementBadges, SignalementFields } from "@/components/sinistre/SignalementParts"
import { cn } from "@/lib/utils"
import { declarantBuilding, declarantName, type SinistreDeclarant } from "@/hooks/useSinistreDeclarants"
import type { Sinistre } from "@/types/sinistre"

const dateTime = (d: Date) =>
  `le ${d.toLocaleDateString("fr-FR")} à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`

const ARROW =
  "flex size-8 items-center justify-center rounded-full border bg-white text-foreground shadow-sm hover:bg-muted"
const OVERLAY_ARROW =
  "absolute top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-foreground shadow-sm hover:bg-white"

// « Signalements » (en haut de la fiche, sous la frise) : un signalement à
// la fois, sa photo ou sa vidéo et ses informations côte à côte, sans
// dépliage ; plusieurs signalements (déclaration principale puis celles des
// voisins, posts/{id}/signalements) défilent en carrousel (flèches,
// vignettes, clavier). La photo s'agrandit avec le détail du signalement.
export function SinistreSignalementsCard({
  items,
  declarants,
  onWrite,
}: {
  items: Sinistre[]
  declarants: Record<string, SinistreDeclarant>
  onWrite: (uid: string) => void
}) {
  const [position, setPosition] = useState(0)
  const [zoomed, setZoomed] = useState(false)
  const at = Math.min(position, Math.max(items.length - 1, 0))
  const item = items[at]
  const many = items.length > 1
  const go = (step: number) => setPosition((at + step + items.length) % items.length)

  function onKeyDown(e: KeyboardEvent) {
    if (!many) return
    if (e.key === "ArrowLeft") go(-1)
    if (e.key === "ArrowRight") go(1)
  }

  if (!item) return null
  const declarant = declarants[item.user]
  const name = declarantName(declarant) || "Résident"
  const building = declarantBuilding(declarant)
  const phone = declarant?.user?.phone ?? ""
  const email = declarant?.user?.email ?? ""
  const meta = [
    declarant?.refLot ? `Lot ${declarant.refLot}` : "",
    building ? `Bât. ${building}` : "",
    item.creationDate ? dateTime(item.creationDate) : "",
  ].filter(Boolean)
  const nameOf = (s: Sinistre) => declarantName(declarants[s.user]) || "Résident"

  return (
    <section
      onKeyDown={onKeyDown}
      className="overflow-hidden rounded-[24px] border border-[oklch(93%_0.005_100)] bg-card shadow-[0_1px_2px_oklch(20%_0_0/0.03),0_14px_34px_-22px_oklch(20%_0_0/0.12)]"
    >
      <header className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="flex items-center gap-2 p-0 text-base font-bold">
            Signalements
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
              {items.length}
            </span>
          </h2>
          <span className="text-xs text-muted-foreground">Ce que chaque résident a déclaré dans l'app</span>
        </div>
        {many && (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => go(-1)} className={ARROW} title="Signalement précédent">
              <ChevronLeft className="size-4" />
            </button>
            <span className="min-w-12 text-center text-sm font-medium tabular-nums">
              {at + 1} / {items.length}
            </span>
            <button type="button" onClick={() => go(1)} className={ARROW} title="Signalement suivant">
              <ChevronRight className="size-4" />
            </button>
          </div>
        )}
      </header>

      <div className="grid gap-5 px-5 pb-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="relative overflow-hidden rounded-xl bg-muted">
          {item.pathImage ? (
            <>
              <button type="button" onClick={() => setZoomed(true)} className="block w-full cursor-zoom-in" title="Agrandir">
                <SinistreMediaViewer key={item.id} pathImage={item.pathImage} preview className="aspect-video w-full" />
              </button>
              <button
                type="button"
                onClick={() => setZoomed(true)}
                className="absolute top-2 right-2 flex size-8 items-center justify-center rounded-lg bg-white/90 shadow-sm hover:bg-white"
                title="Agrandir"
              >
                <Maximize2 className="size-4" />
              </button>
            </>
          ) : (
            <div className="flex aspect-video flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
              <ImageOff className="size-5" />
              Sans photo
            </div>
          )}
          {many && (
            <>
              <button type="button" onClick={() => go(-1)} className={cn(OVERLAY_ARROW, "left-2")} title="Précédent">
                <ChevronLeft className="size-5" />
              </button>
              <button type="button" onClick={() => go(1)} className={cn(OVERLAY_ARROW, "right-2")} title="Suivant">
                <ChevronRight className="size-5" />
              </button>
            </>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-4 text-sm">
          <div className="flex items-start gap-3">
            <DeclarantAvatar name={name} index={at} />
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold">{name}</span>
                <SignalementBadges item={item} declarant={declarant} first={at === 0} />
              </span>
              <span className="text-base font-semibold">« {item.title || "Sans titre"} »</span>
              <span className="text-xs text-muted-foreground">{meta.join(" · ")}</span>
            </div>
          </div>
          <SignalementFields item={item} declarant={declarant} />
          <div className="mt-auto flex flex-wrap items-center justify-between gap-3">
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
                <Button variant="outline" size="sm" onClick={() => onWrite(item.user)}>
                  <Mail />
                  Écrire
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>

      {many && (
        <div className="flex gap-2 overflow-x-auto border-t px-5 py-3">
          {items.map((s, i) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setPosition(i)}
              title={`${nameOf(s)} · « ${s.title || "Sans titre"} »`}
              className={cn(
                "shrink-0 overflow-hidden rounded-lg ring-2 ring-offset-1 transition",
                i === at ? "ring-[oklch(45%_0.1_155)]" : "ring-transparent opacity-70 hover:opacity-100"
              )}
            >
              {s.pathImage ? (
                <SinistreMediaViewer pathImage={s.pathImage} preview className="size-14" />
              ) : (
                <DeclarantAvatar name={nameOf(s)} index={i} className="size-14 rounded-lg" />
              )}
            </button>
          ))}
        </div>
      )}

      {zoomed && (
        <Dialog open={zoomed} onOpenChange={setZoomed}>
          <DialogContent
            onKeyDown={onKeyDown}
            className="max-h-[92vh] gap-0 overflow-hidden p-0 sm:max-w-6xl lg:grid-cols-[minmax(0,1fr)_340px]"
          >
            <div className="relative flex h-[50vh] items-center justify-center bg-black lg:h-[86vh]">
              {item.pathImage ? (
                <SinistreMediaViewer key={item.id} pathImage={item.pathImage} fit="contain" className="size-full" />
              ) : (
                <span className="flex items-center gap-2 text-sm text-white/70">
                  <ImageOff className="size-5" />
                  Sans photo
                </span>
              )}
              {many && (
                <>
                  <button type="button" onClick={() => go(-1)} className={cn(OVERLAY_ARROW, "left-3")} title="Précédent">
                    <ChevronLeft className="size-5" />
                  </button>
                  <button type="button" onClick={() => go(1)} className={cn(OVERLAY_ARROW, "right-3")} title="Suivant">
                    <ChevronRight className="size-5" />
                  </button>
                  <span className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-2.5 py-0.5 text-xs font-semibold text-white">
                    {at + 1} / {items.length}
                  </span>
                </>
              )}
            </div>
            <div className="flex max-h-[42vh] flex-col gap-4 overflow-y-auto p-5 pr-14 text-sm lg:max-h-[86vh]">
              <div className="flex items-center gap-3">
                <DeclarantAvatar name={name} index={at} />
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="font-semibold">{name}</span>
                  <span className="flex flex-wrap gap-1.5">
                    <SignalementBadges item={item} declarant={declarant} first={at === 0} />
                  </span>
                </div>
              </div>
              <div className="flex flex-col gap-0.5">
                <DialogTitle className="p-0 text-lg">« {item.title || "Sans titre"} »</DialogTitle>
                {item.creationDate && (
                  <span className="text-xs text-muted-foreground">Signalé {dateTime(item.creationDate)}</span>
                )}
              </div>
              <SignalementFields item={item} declarant={declarant} compact />
            </div>
          </DialogContent>
        </Dialog>
      )}
    </section>
  )
}
