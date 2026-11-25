import { useEffect, useRef, useState, type FormEvent } from "react"
import { toast } from "sonner"
import { MessageSquare, Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/lib/auth-context"
import { cn, PRIMARY_CTA_CLASS } from "@/lib/utils"
import { sendProMessage, type ProMission } from "@/lib/proAccounts"
import type { MissionDetail } from "@/hooks/useMissionDetails"
import { TEXTAREA_CLASS } from "@/components/sinistre/SinistreDialogs"

const stamp = (d: Date) =>
  `${d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })} à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`

// « Échanges avec l'entreprise » : les messages du fil de la mission Konodal
// Pro en cours (entreprise et techniciens, syndic), sans les événements
// automatiques, qui restent dans l'historique ; envoi d'un message. Le fil
// est marqué lu à l'ouverture de la fiche (SinistreHistoryCard) : les
// messages de l'entreprise non lus à ce moment, et ceux reçus ensuite,
// restent marqués « Nouveau » tant que la fiche est ouverte.
export function SinistreMessagesCard({ mission, detail }: { mission: ProMission; detail: MissionDetail | undefined }) {
  const { user } = useAuth()
  const [text, setText] = useState("")
  const [sending, setSending] = useState(false)
  // Lu une seule fois, au montage (une clé par mission côté page).
  const [opened] = useState(() => ({ at: Date.now(), unread: mission.unreadSyndic }))
  const listRef = useRef<HTMLDivElement>(null)

  const thread = (detail?.messages ?? []).filter((m) => m.side !== "system" && m.text.trim())
  const fromPro = thread.filter((m) => m.side === "pro")
  const freshIds = new Set([
    ...fromPro.slice(Math.max(fromPro.length - opened.unread, 0)).map((m) => m.id),
    ...fromPro.filter((m) => (m.createdAt?.getTime() ?? 0) > opened.at).map((m) => m.id),
  ])
  const who = mission.contactName || "l'entreprise"

  // Dernier message visible, à l'ouverture comme à chaque nouveau message.
  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [thread.length])

  async function handleSend(e: FormEvent) {
    e.preventDefault()
    if (!user || !text.trim()) return
    setSending(true)
    try {
      await sendProMessage(mission.id, user.uid, user.displayName || user.email || "Syndic", text.trim())
      setText("")
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSending(false)
    }
  }

  return (
    <section
      className={cn(
        "overflow-hidden rounded-[24px] border bg-card shadow-[0_1px_2px_oklch(20%_0_0/0.03),0_14px_34px_-22px_oklch(20%_0_0/0.12)]",
        freshIds.size ? "border-amber-300" : "border-[oklch(93%_0.005_100)]"
      )}
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b px-5 py-4">
        <h2 className="flex items-center gap-2 p-0 text-base font-bold">
          <MessageSquare className="size-4 text-muted-foreground" />
          Échanges avec {who}
        </h2>
        {freshIds.size > 0 && (
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
            {freshIds.size} nouveau{freshIds.size > 1 ? "x" : ""} message{freshIds.size > 1 ? "s" : ""}
          </span>
        )}
      </header>

      {thread.length === 0 ? (
        <p className="px-5 py-4 text-sm text-muted-foreground">
          Aucun message pour l'instant. Votre message arrive chez {who}, dans Konodal Pro.
        </p>
      ) : (
        <div ref={listRef} className="flex max-h-[380px] flex-col gap-3 overflow-y-auto px-5 py-4">
          {thread.map((msg) => {
            const mine = msg.side === "syndic"
            const fresh = freshIds.has(msg.id)
            return (
              <div key={msg.id} className={cn("flex flex-col gap-1", mine ? "items-end" : "items-start")}>
                <span className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
                  <span className="font-semibold text-foreground">{msg.authorName || (mine ? "Syndic" : who)}</span>
                  {msg.createdAt && <span>{stamp(msg.createdAt)}</span>}
                  {fresh && (
                    <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
                      Nouveau
                    </span>
                  )}
                </span>
                <p
                  className={cn(
                    "max-w-[85%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-line",
                    mine ? "rounded-br-md bg-emerald-50 text-emerald-950" : "rounded-bl-md bg-muted",
                    fresh && "ring-2 ring-amber-300"
                  )}
                >
                  {msg.text}
                </p>
              </div>
            )
          })}
        </div>
      )}

      <form onSubmit={handleSend} className="flex items-end gap-3 border-t px-5 py-4">
        <textarea
          rows={2}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault()
              e.currentTarget.form?.requestSubmit()
            }
          }}
          placeholder={`Écrire à ${who}…`}
          className={cn(TEXTAREA_CLASS, "min-h-14 flex-1 rounded-xl px-3 py-2")}
        />
        <Button type="submit" disabled={sending || !text.trim()} className={PRIMARY_CTA_CLASS}>
          <Send />
          Envoyer
        </Button>
      </form>
    </section>
  )
}
