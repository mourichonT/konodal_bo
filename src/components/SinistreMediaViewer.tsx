import { ImageOff, Play } from "lucide-react"
import { cn } from "@/lib/utils"
import { useSinistreMedia } from "@/hooks/useSinistreMedia"

// fit : recadrée (cover) ou entière (contain). preview : vignette, la vidéo
// n'est pas lisible et porte un pictogramme lecture.
export function SinistreMediaViewer({
  pathImage,
  className,
  fit = "cover",
  preview = false,
}: {
  pathImage: string
  className?: string
  fit?: "cover" | "contain"
  preview?: boolean
}) {
  const state = useSinistreMedia(pathImage)

  if (!pathImage || state.status === "error") {
    return (
      <div className={cn("flex items-center justify-center bg-muted text-muted-foreground", className)}>
        <ImageOff className="size-6" />
      </div>
    )
  }

  if (state.status === "loading") {
    return <div className={cn("animate-pulse bg-muted", className)} />
  }

  if (state.isVideo && preview) {
    return (
      <div className={cn("relative overflow-hidden bg-black", className)}>
        <video src={`${state.url}#t=0.1`} muted playsInline preload="metadata" className="size-full object-cover" />
        <span className="absolute inset-0 flex items-center justify-center">
          <span className="flex size-6 items-center justify-center rounded-full bg-black/55 text-white">
            <Play className="size-3 fill-current" />
          </span>
        </span>
      </div>
    )
  }

  return state.isVideo ? (
    <video src={state.url} controls className={cn("bg-black object-contain", className)} />
  ) : (
    <img src={state.url} alt="" className={cn(fit === "contain" ? "object-contain" : "object-cover", className)} />
  )
}
