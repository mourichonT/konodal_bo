import { useMemo, useState } from "react"
import {
  AlertTriangle,
  Calendar,
  CalendarClock,
  Check,
  FileText,
  Info,
  Receipt,
  Send,
  ThumbsDown,
  ThumbsUp,
  UserCheck,
  Users,
  XCircle,
  type LucideIcon,
} from "lucide-react"
import { cn } from "@/lib/utils"
import type { ProMission } from "@/lib/proAccounts"
import { declarantName, type SinistreDeclarant } from "@/hooks/useSinistreDeclarants"
import type { MissionDetail } from "@/hooks/useMissionDetails"
import type { Sinistre } from "@/types/sinistre"

type Tone = "green" | "amber" | "blue" | "slate"
type HistoryEvent = { key: string; at: Date; icon: LucideIcon; tone: Tone; text: string }
type Look = { icon: LucideIcon; tone: Tone; label: string }

// Pictogramme et libellé de repli (texte vide) par code du journal de la
// mission ; « devis » et « facture » : anciennes entrées.
const JOURNAL_LOOKS: Record<string, Look> = {
  creation: { icon: Send, tone: "blue", label: "Demande d'intervention envoyée" },
  sans_reponse: { icon: AlertTriangle, tone: "amber", label: "Pas de réponse dans le délai" },
  acceptation: { icon: Check, tone: "green", label: "Mission acceptée" },
  refus: { icon: XCircle, tone: "amber", label: "Mission refusée" },
  affectation: { icon: UserCheck, tone: "slate", label: "Technicien affecté" },
  planification: { icon: Calendar, tone: "blue", label: "Passage planifié" },
  reprogrammation: { icon: CalendarClock, tone: "amber", label: "Passage reprogrammé" },
  compte_rendu: { icon: FileText, tone: "green", label: "Compte-rendu déposé" },
  annulation: { icon: XCircle, tone: "slate", label: "Demande annulée" },
  devis_envoye: { icon: FileText, tone: "slate", label: "Devis envoyé" },
  devis_accepte: { icon: Check, tone: "green", label: "Devis accepté" },
  devis_refuse: { icon: XCircle, tone: "amber", label: "Devis refusé" },
  devis: { icon: FileText, tone: "slate", label: "Devis" },
  facture_emise: { icon: Receipt, tone: "slate", label: "Facture émise" },
  facture_envoyee: { icon: Receipt, tone: "slate", label: "Facture envoyée" },
  facture_relance: { icon: AlertTriangle, tone: "amber", label: "Facture relancée" },
  facture_statut: { icon: Receipt, tone: "green", label: "Statut de la facture" },
  facture: { icon: Receipt, tone: "slate", label: "Facture" },
  avoir: { icon: Receipt, tone: "slate", label: "Avoir" },
}
const DEFAULT_LOOK: Look = { icon: Info, tone: "slate", label: "Mission" }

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
// charge, événements de chaque demande d'intervention (journal de la
// mission), transmission du devis au CS et avis. Les messages sont dans la
// discussion de la mission (SinistreGroupCard).
export function SinistreHistoryCard({
  sinistre,
  signalements,
  declarants,
  missions,
  details,
}: {
  sinistre: Sinistre
  signalements: Sinistre[]
  declarants: Record<string, SinistreDeclarant>
  missions: ProMission[]
  details: Record<string, MissionDetail>
}) {
  const [showAll, setShowAll] = useState(false)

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
      const journal = details[m.id]?.journal ?? []
      for (const entry of journal) {
        if (!entry.at) continue
        const look = JOURNAL_LOOKS[entry.action] ?? DEFAULT_LOOK
        list.push({ key: `journal-${entry.id}`, at: entry.at, icon: look.icon, tone: look.tone, text: entry.text || look.label })
      }
      // Sans journal (demande antérieure) : événements lus sur la mission.
      if (journal.length === 0 && m.createdAt) {
        list.push({
          key: `mission-${m.id}`,
          at: m.createdAt,
          icon: Send,
          tone: "blue",
          text: `Demande d'intervention ${m.numero ? `${m.numero} ` : ""}envoyée à ${who}${m.canal === "lien" ? " par mail" : ""}${m.createdByName ? ` par ${m.createdByName}` : ""}`,
        })
      }
      if (journal.length === 0 && m.statut === "annulee" && m.updatedAt) {
        list.push({ key: `annule-${m.id}`, at: m.updatedAt, icon: XCircle, tone: "slate", text: `Demande ${m.numero ? `${m.numero} ` : ""}annulée${m.cancelReason ? ` : ${m.cancelReason}` : ""}` })
      }
      if (journal.length === 0 && m.canal === "lien") {
        if (m.acceptedAt) list.push({ key: `ok-${m.id}`, at: m.acceptedAt, icon: Check, tone: "green", text: `${who} a accepté la demande` })
        if (m.statut === "refusee" && m.updatedAt) {
          list.push({ key: `ko-${m.id}`, at: m.updatedAt, icon: AlertTriangle, tone: "amber", text: `${who} a refusé la demande${m.refusalReason ? ` : ${m.refusalReason}` : ""}` })
        }
      }
      // Devis transmis au CS (un envoi = tous les membres de la même minute)
      // puis l'avis de chaque membre.
      const sends = new Map<string, { at: Date; numero: string; count: number }>()
      for (const a of details[m.id]?.avisCs ?? []) {
        if (a.sentAt) {
          const key = `${a.devisId}-${Math.floor(a.sentAt.getTime() / 60000)}`
          const current = sends.get(key)
          sends.set(key, { at: current?.at ?? a.sentAt, numero: a.numero, count: (current?.count ?? 0) + 1 })
        }
        if (a.avis && a.answeredAt) {
          list.push({
            key: `avis-${a.mailId}`,
            at: a.answeredAt,
            icon: a.avis === "favorable" ? ThumbsUp : ThumbsDown,
            tone: a.avis === "favorable" ? "green" : "amber",
            text: `Avis ${a.avis === "favorable" ? "favorable" : "défavorable"} de ${name(a.uid)} (CS) sur le devis ${a.numero}${a.comment ? ` : « ${a.comment} »` : ""}`,
          })
        }
      }
      for (const [key, s] of sends) {
        list.push({
          key: `cs-${key}`,
          at: s.at,
          icon: Users,
          tone: "blue",
          text: `Devis ${s.numero} transmis au CS (${s.count} membre${s.count > 1 ? "s" : ""})`,
        })
      }
    }
    return list.sort((a, b) => b.at.getTime() - a.at.getTime())
  }, [sinistre, signalements, declarants, missions, details])

  const shown = showAll ? events : events.slice(0, VISIBLE)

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
    </section>
  )
}
