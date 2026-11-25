import { useEffect, useMemo, useState, type FormEvent } from "react"
import { toast } from "sonner"
import {
  AlertTriangle,
  Calendar,
  Check,
  FileText,
  Info,
  MessageSquare,
  Receipt,
  Send,
  XCircle,
  type LucideIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/lib/auth-context"
import { cn, PRIMARY_CTA_CLASS } from "@/lib/utils"
import { markProMissionRead, sendProMessage, type ProMessageIcon, type ProMission } from "@/lib/proAccounts"
import { declarantName, type SinistreDeclarant } from "@/hooks/useSinistreDeclarants"
import type { MissionDetail } from "@/hooks/useMissionDetails"
import type { Sinistre } from "@/types/sinistre"
import { TEXTAREA_CLASS } from "@/components/sinistre/SinistreDialogs"

type Tone = "green" | "amber" | "blue" | "slate"
type HistoryEvent = { key: string; at: Date; icon: LucideIcon; tone: Tone; text: string }

const MESSAGE_ICONS: Record<ProMessageIcon, { icon: LucideIcon; tone: Tone }> = {
  info: { icon: Info, tone: "slate" },
  file: { icon: FileText, tone: "slate" },
  check: { icon: Check, tone: "green" },
  alert: { icon: AlertTriangle, tone: "amber" },
  receipt: { icon: Receipt, tone: "slate" },
  calendar: { icon: Calendar, tone: "blue" },
}

const TONES: Record<Tone, string> = {
  green: "bg-emerald-100 text-emerald-700",
  amber: "bg-amber-100 text-amber-700",
  blue: "bg-sky-100 text-sky-700",
  slate: "bg-muted text-muted-foreground",
}

const VISIBLE = 4

const stamp = (d: Date) =>
  `${d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })} · ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`

// Historique du sinistre, le plus récent en haut : déclarations, prise en
// charge, demandes d'intervention et fil de la mission Konodal Pro
// (événements et messages), avec l'envoi d'un message à l'entreprise.
export function SinistreHistoryCard({
  sinistre,
  signalements,
  declarants,
  missions,
  details,
  current,
}: {
  sinistre: Sinistre
  signalements: Sinistre[]
  declarants: Record<string, SinistreDeclarant>
  missions: ProMission[]
  details: Record<string, MissionDetail>
  current: ProMission | null
}) {
  const { user } = useAuth()
  const [showAll, setShowAll] = useState(false)
  const [text, setText] = useState("")
  const [sending, setSending] = useState(false)

  // Fil ouvert : messages de l'entreprise lus côté syndic.
  const unreadKey = missions
    .filter((m) => m.canal === "pro" && m.unreadSyndic > 0)
    .map((m) => m.id)
    .join(",")
  useEffect(() => {
    if (!unreadKey) return
    for (const id of unreadKey.split(",")) void markProMissionRead(id).catch(() => undefined)
  }, [unreadKey])

  const events = useMemo(() => {
    const list: HistoryEvent[] = []
    const name = (uid: string) => declarantName(declarants[uid]) || "un résident"
    if (sinistre.creationDate) {
      const media = sinistre.pathImage ? (sinistre.isVideo ? ", avec 1 vidéo" : ", avec 1 photo") : ""
      list.push({ key: "declare", at: sinistre.creationDate, icon: AlertTriangle, tone: "amber", text: `Sinistre déclaré par ${name(sinistre.user)}${media}` })
    }
    for (const s of signalements) {
      if (!s.creationDate) continue
      list.push({ key: `sig-${s.id}`, at: s.creationDate, icon: AlertTriangle, tone: "amber", text: `Signalement de ${name(s.user)} : « ${s.title || "Sans titre"} »` })
    }
    if (sinistre.inProgressDate) {
      list.push({ key: "pris", at: sinistre.inProgressDate, icon: Check, tone: "green", text: "Sinistre pris en charge" })
    }
    if (sinistre.closedDate) {
      list.push({ key: "clos", at: sinistre.closedDate, icon: Check, tone: "green", text: "Sinistre clôturé" })
    }
    for (const m of missions) {
      const who = m.contactName || "le prestataire"
      if (m.createdAt) {
        list.push({
          key: `mission-${m.id}`,
          at: m.createdAt,
          icon: Send,
          tone: "blue",
          text: `Demande d'intervention ${m.numero ? `${m.numero} ` : ""}envoyée à ${who}${m.canal === "lien" ? " par mail" : ""}${m.createdByName ? ` par ${m.createdByName}` : ""}`,
        })
      }
      if (m.statut === "annulee" && m.updatedAt) {
        list.push({ key: `annule-${m.id}`, at: m.updatedAt, icon: XCircle, tone: "slate", text: `Demande ${m.numero ? `${m.numero} ` : ""}annulée${m.cancelReason ? ` : ${m.cancelReason}` : ""}` })
      }
      // Demande par lien : pas de fil, réponse lue sur la mission.
      if (m.canal === "lien") {
        if (m.acceptedAt) list.push({ key: `ok-${m.id}`, at: m.acceptedAt, icon: Check, tone: "green", text: `${who} a accepté la demande` })
        if (m.statut === "refusee" && m.updatedAt) {
          list.push({ key: `ko-${m.id}`, at: m.updatedAt, icon: AlertTriangle, tone: "amber", text: `${who} a refusé la demande${m.refusalReason ? ` : ${m.refusalReason}` : ""}` })
        }
      }
      for (const msg of details[m.id]?.messages ?? []) {
        if (!msg.createdAt) continue
        if (msg.side === "system") {
          const look = MESSAGE_ICONS[msg.icon ?? "info"] ?? MESSAGE_ICONS.info
          list.push({ key: `msg-${msg.id}`, at: msg.createdAt, icon: look.icon, tone: look.tone, text: msg.text })
        } else {
          const author = msg.authorName || (msg.side === "syndic" ? "Le syndic" : who)
          list.push({ key: `msg-${msg.id}`, at: msg.createdAt, icon: MessageSquare, tone: msg.side === "syndic" ? "green" : "blue", text: `${author} : « ${msg.text} »` })
        }
      }
    }
    return list.sort((a, b) => b.at.getTime() - a.at.getTime())
  }, [sinistre, signalements, declarants, missions, details])

  const shown = showAll ? events : events.slice(0, VISIBLE)
  const canWrite = current?.canal === "pro" && current.statut !== "annulee"

  async function handleSend(e: FormEvent) {
    e.preventDefault()
    if (!user || !current || !text.trim()) return
    setSending(true)
    try {
      await sendProMessage(current.id, user.uid, user.displayName || user.email || "Syndic", text.trim())
      setText("")
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSending(false)
    }
  }

  return (
    <section className="rounded-[24px] border border-[oklch(93%_0.005_100)] bg-card px-5 py-4 shadow-[0_1px_2px_oklch(20%_0_0/0.03),0_14px_34px_-22px_oklch(20%_0_0/0.12)]">
      <header className="flex items-center justify-between gap-3 pb-3">
        <h2 className="p-0 text-base font-bold">Historique</h2>
        <span className="text-xs text-muted-foreground">Le plus récent en haut</span>
      </header>
      <ol className="flex flex-col">
        {shown.map((event, i) => (
          <li key={event.key} className="grid grid-cols-[84px_28px_minmax(0,1fr)] gap-x-3">
            <span className="pt-1 text-right text-xs whitespace-nowrap text-muted-foreground">{stamp(event.at)}</span>
            <span className="relative flex justify-center">
              {i < shown.length - 1 && <span className="absolute top-7 bottom-0 w-px bg-border" />}
              <span className={cn("relative flex size-6 items-center justify-center rounded-full", TONES[event.tone])}>
                <event.icon className="size-3.5" />
              </span>
            </span>
            <span className="pt-0.5 pb-3 text-sm whitespace-pre-line">{event.text}</span>
          </li>
        ))}
      </ol>
      {events.length > VISIBLE && (
        <button
          type="button"
          onClick={() => setShowAll(!showAll)}
          className="ml-[124px] text-sm font-semibold text-[oklch(42%_0.1_155)] hover:underline"
        >
          {showAll
            ? "Masquer les événements précédents"
            : `Voir les ${events.length - VISIBLE} événement${events.length - VISIBLE > 1 ? "s" : ""} précédent${events.length - VISIBLE > 1 ? "s" : ""}`}
        </button>
      )}
      {canWrite && (
        <form onSubmit={handleSend} className="mt-4 flex items-end gap-3">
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
            placeholder={`Écrire à ${current.contactName || "l'entreprise"}…`}
            className={cn(TEXTAREA_CLASS, "min-h-14 flex-1 rounded-xl px-3 py-2")}
          />
          <Button type="submit" disabled={sending || !text.trim()} className={PRIMARY_CTA_CLASS}>
            <Send />
            Envoyer
          </Button>
        </form>
      )}
    </section>
  )
}
