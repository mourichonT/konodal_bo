import { useState, type KeyboardEvent } from "react"
import { ChevronLeft, ChevronRight, ImageOff, Maximize2 } from "lucide-react"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { SinistreMediaViewer } from "@/components/SinistreMediaViewer"
import { cn } from "@/lib/utils"
import { declarantName, type SinistreDeclarant } from "@/hooks/useSinistreDeclarants"
import { DeclarantAvatar, SignalementBadges, SignalementFields } from "@/components/sinistre/SignalementParts"
import type { Sinistre } from "@/types/sinistre"

type Media = { item: Sinistre; index: number }

const dateTime = (d: Date) =>
  `le ${d.toLocaleDateString("fr-FR")} à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`

const ARROW =
  "absolute top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-foreground shadow-sm hover:bg-white"

// Photos et vidéos de tous les signalements du sinistre, en tête de la carte
// « Signalements » : à faire défiler, et à agrandir avec le détail du
// signalement.
export function SinistreSignalementsGallery({
  items,
  declarants,
}: {
  items: Sinistre[]
  declarants: Record<string, SinistreDeclarant>
}) {
  const media: Media[] = items.flatMap((item, index) => (item.pathImage ? [{ item, index }] : []))
  const [position, setPosition] = useState(0)
  const [zoomed, setZoomed] = useState(false)
  const at = Math.min(position, Math.max(media.length - 1, 0))
  const current = media[at]
  const many = media.length > 1
  const go = (step: number) => setPosition((at + step + media.length) % media.length)

  function onKeyDown(e: KeyboardEvent) {
    if (!many) return
    if (e.key === "ArrowLeft") go(-1)
    if (e.key === "ArrowRight") go(1)
  }

  const author = (m: Media) => declarantName(declarants[m.item.user]) || "Résident"

  return (
    <>
      {!current ? (
        <div className="flex items-center justify-center gap-2 rounded-xl bg-muted/50 py-4 text-sm text-muted-foreground">
          <ImageOff className="size-4" />
          Aucune photo ni vidéo
        </div>
      ) : (
        <div className="flex flex-col gap-3" onKeyDown={onKeyDown}>
          <div className="group relative overflow-hidden rounded-xl bg-muted">
            <button
              type="button"
              onClick={() => setZoomed(true)}
              className="block w-full cursor-zoom-in"
              title="Agrandir"
            >
              <SinistreMediaViewer key={current.item.id} pathImage={current.item.pathImage} preview className="aspect-video w-full" />
            </button>
            <button
              type="button"
              onClick={() => setZoomed(true)}
              className="absolute top-2 right-2 flex size-8 items-center justify-center rounded-lg bg-white/90 shadow-sm hover:bg-white"
              title="Agrandir"
            >
              <Maximize2 className="size-4" />
            </button>
            {many && (
              <>
                <button type="button" onClick={() => go(-1)} className={cn(ARROW, "left-2")} title="Précédente">
                  <ChevronLeft className="size-5" />
                </button>
                <button type="button" onClick={() => go(1)} className={cn(ARROW, "right-2")} title="Suivante">
                  <ChevronRight className="size-5" />
                </button>
              </>
            )}
          </div>

          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">
              <span className="font-semibold">{author(current)}</span>
              <span className="text-muted-foreground"> · « {current.item.title || "Sans titre"} »</span>
            </span>
            {many && (
              <span className="shrink-0 text-xs text-muted-foreground">
                {at + 1} / {media.length}
              </span>
            )}
          </div>

          {many && (
            <div className="-m-1 flex gap-2 overflow-x-auto p-1">
              {media.map((m, i) => (
                <button
                  key={m.item.id}
                  type="button"
                  onClick={() => setPosition(i)}
                  title={author(m)}
                  className={cn(
                    "shrink-0 overflow-hidden rounded-lg ring-2 ring-offset-1 transition",
                    i === at ? "ring-[oklch(45%_0.1_155)]" : "ring-transparent opacity-70 hover:opacity-100"
                  )}
                >
                  <SinistreMediaViewer pathImage={m.item.pathImage} preview className="size-14" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {current && (
        <Dialog open={zoomed} onOpenChange={setZoomed}>
          <DialogContent
            onKeyDown={onKeyDown}
            className="max-h-[92vh] gap-0 overflow-hidden p-0 sm:max-w-6xl lg:grid-cols-[minmax(0,1fr)_340px]"
          >
            <div className="relative flex h-[50vh] items-center justify-center bg-black lg:h-[86vh]">
              <SinistreMediaViewer
                key={current.item.id}
                pathImage={current.item.pathImage}
                fit="contain"
                className="size-full"
              />
              {many && (
                <>
                  <button type="button" onClick={() => go(-1)} className={cn(ARROW, "left-3")} title="Précédente">
                    <ChevronLeft className="size-5" />
                  </button>
                  <button type="button" onClick={() => go(1)} className={cn(ARROW, "right-3")} title="Suivante">
                    <ChevronRight className="size-5" />
                  </button>
                  <span className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-2.5 py-0.5 text-xs font-semibold text-white">
                    {at + 1} / {media.length}
                  </span>
                </>
              )}
            </div>

            <div className="flex max-h-[42vh] flex-col gap-4 overflow-y-auto p-5 pr-14 text-sm lg:max-h-[86vh]">
              <div className="flex items-center gap-3">
                <DeclarantAvatar name={author(current)} index={current.index} />
                <div className="flex min-w-0 flex-col gap-1">
                  <span className="font-semibold">{author(current)}</span>
                  <span className="flex flex-wrap gap-1.5">
                    <SignalementBadges item={current.item} declarant={declarants[current.item.user]} first={current.index === 0} />
                  </span>
                </div>
              </div>
              <div className="flex flex-col gap-0.5">
                <DialogTitle className="p-0 text-lg">« {current.item.title || "Sans titre"} »</DialogTitle>
                {current.item.creationDate && (
                  <span className="text-xs text-muted-foreground">Signalé {dateTime(current.item.creationDate)}</span>
                )}
              </div>
              <SignalementFields item={current.item} declarant={declarants[current.item.user]} compact />
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}
