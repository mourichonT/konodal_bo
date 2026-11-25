import { useEffect, useRef, useState, type FormEvent } from "react"
import { toast } from "sonner"
import { Send, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/lib/auth-context"
import { cn, PRIMARY_CTA_CLASS } from "@/lib/utils"
import {
  markSinistreGroupRead,
  sendSinistreGroupMessage,
  subscribeToSinistreGroup,
  subscribeToSinistreGroupMessages,
  type SinistreGroup,
  type SinistreGroupMessage,
} from "@/lib/sinistreGroup"
import { declarantName, useSinistreDeclarants } from "@/hooks/useSinistreDeclarants"
import type { ProMission } from "@/lib/proAccounts"
import { TEXTAREA_CLASS } from "@/components/sinistre/SinistreDialogs"

const stamp = (d: Date) =>
  `${d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })} à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`

const MEDIA_LABELS: Record<string, string> = { image: "Photo", video: "Vidéo", pdf: "Document", audio: "Message vocal" }

// « Discussion du sinistre » : le groupe ouvert depuis Konodal Pro par le
// technicien assigné avec le CS désigné et le syndic (groupe de l'app
// résident). Seuls ses membres le lisent : un autre compte du BO voit
// seulement qu'il existe. Non lus à l'ouverture (msgNum) marqués
// « Nouveau », puis remis à zéro.
export function SinistreGroupCard({
  residenceId,
  mission,
  csMemberIds,
}: {
  residenceId: string
  mission: ProMission
  csMemberIds: string[]
}) {
  const { user } = useAuth()
  const uid = user?.uid ?? ""
  const [group, setGroup] = useState<SinistreGroup | null>(null)
  const [messages, setMessages] = useState<SinistreGroupMessage[]>([])
  const [denied, setDenied] = useState(false)
  const [text, setText] = useState("")
  const [sending, setSending] = useState(false)
  const [opened] = useState(() => ({ at: Date.now() }))
  const [unreadAtOpen, setUnreadAtOpen] = useState<number | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const names = useSinistreDeclarants(residenceId, group?.members ?? [])

  useEffect(() => {
    const onError = () => setDenied(true)
    const unsubscribers = [
      subscribeToSinistreGroup(residenceId, mission.csGroupId, setGroup, onError),
      subscribeToSinistreGroupMessages(residenceId, mission.csGroupId, setMessages, onError),
    ]
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
  }, [residenceId, mission.csGroupId])

  // Fiche ouverte : non-lus du syndic remis à zéro, en gardant le nombre
  // d'origine pour la mise en avant.
  const myUnread = group?.msgNum[uid] ?? 0
  useEffect(() => {
    if (!group || !uid || !group.members.includes(uid)) return
    setUnreadAtOpen((current) => current ?? myUnread)
    if (myUnread > 0) void markSinistreGroupRead(residenceId, group.id, uid).catch(() => undefined)
  }, [group, uid, myUnread, residenceId])

  useEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = list.scrollHeight
  }, [messages.length])

  const others = messages.filter((m) => m.userIdFrom !== uid)
  const freshIds = new Set([
    ...others.slice(Math.max(others.length - (unreadAtOpen ?? 0), 0)).map((m) => m.id),
    ...others.filter((m) => (m.timestamp?.getTime() ?? 0) > opened.at).map((m) => m.id),
  ])

  const role = (memberUid: string) =>
    memberUid === mission.assigneeUid ? "Technicien" : csMemberIds.includes(memberUid) ? "CS" : "Syndic"
  const nameOf = (memberUid: string) => declarantName(names[memberUid]) || role(memberUid)

  async function handleSend(e: FormEvent) {
    e.preventDefault()
    if (!group || !uid || !text.trim()) return
    setSending(true)
    try {
      await sendSinistreGroupMessage(residenceId, group, uid, text.trim())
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
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="flex items-center gap-2 p-0 text-base font-bold">
            <Users className="size-4 text-muted-foreground" />
            Discussion avec le CS
          </h2>
          <span className="text-xs text-muted-foreground">
            {group && !denied
              ? group.members.map((m) => `${nameOf(m)} (${role(m)})`).join(" · ")
              : "Ouverte par le technicien avec le CS désigné et le syndic"}
          </span>
        </div>
        {freshIds.size > 0 && (
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
            {freshIds.size} nouveau{freshIds.size > 1 ? "x" : ""} message{freshIds.size > 1 ? "s" : ""}
          </span>
        )}
      </header>

      {denied ? (
        <p className="px-5 py-4 text-sm text-muted-foreground">
          Seuls les membres de la discussion la lisent : le technicien, les membres du CS désignés et le syndic qui a
          mandaté l'entreprise.
        </p>
      ) : (
        <>
          <div ref={listRef} className="flex max-h-[380px] flex-col gap-3 overflow-y-auto px-5 py-4">
            {messages.length === 0 && <p className="text-sm text-muted-foreground">Aucun message.</p>}
            {messages.map((msg) => {
              const mine = msg.userIdFrom === uid
              const fresh = freshIds.has(msg.id)
              const media = MEDIA_LABELS[msg.type]
              return (
                <div key={msg.id} className={cn("flex flex-col gap-1", mine ? "items-end" : "items-start")}>
                  <span className="flex items-center gap-1.5 px-1 text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">{mine ? "Vous" : nameOf(msg.userIdFrom)}</span>
                    {!mine && <span>{role(msg.userIdFrom)}</span>}
                    {msg.timestamp && <span>· {stamp(msg.timestamp)}</span>}
                    {fresh && (
                      <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
                        Nouveau
                      </span>
                    )}
                  </span>
                  <div
                    className={cn(
                      "max-w-[85%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-line",
                      mine ? "rounded-br-md bg-emerald-50 text-emerald-950" : "rounded-bl-md bg-muted",
                      fresh && "ring-2 ring-amber-300"
                    )}
                  >
                    {media && msg.mediaUrl ? (
                      <a href={msg.mediaUrl} target="_blank" rel="noreferrer" className="font-medium underline">
                        {msg.fileName || media}
                      </a>
                    ) : null}
                    {msg.message && <p>{msg.message}</p>}
                  </div>
                </div>
              )
            })}
          </div>
          {group?.members.includes(uid) && (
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
                placeholder="Écrire au technicien et au CS…"
                className={cn(TEXTAREA_CLASS, "min-h-14 flex-1 rounded-xl px-3 py-2")}
              />
              <Button type="submit" disabled={sending || !text.trim()} className={PRIMARY_CTA_CLASS}>
                <Send />
                Envoyer
              </Button>
            </form>
          )}
        </>
      )}
    </section>
  )
}
