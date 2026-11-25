import type { ReactNode } from "react"
import { Link } from "react-router-dom"
import { toast } from "sonner"
import { FileText } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import {
  cancelProMission,
  missionStatusLine,
  openProFacture,
  PRO_MISSION_LABELS,
  type ProDevis,
  type ProMission,
} from "@/lib/proAccounts"
import { csAvisFor, csAvisSummary, devisSummary, euros } from "@/lib/sinistreProgress"
import type { MissionDetail } from "@/hooks/useMissionDetails"

const ACTIVE = new Set(["proposee", "acceptee", "planifiee"])
const FACTURE_LABELS = { envoyee: "À valider", bon_a_payer: "Bon à payer", payee: "Payée" } as const
const ENCAISSEMENT = {
  syndic: "règlement déclaré par le syndic",
  entreprise: "encaissement constaté par l'entreprise",
} as const

const day = (d: Date) => d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })
const time = (d: Date) => d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
const longDay = (d: Date) => d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "?"
}

const PILL = {
  amber: "bg-amber-100 text-amber-800",
  green: "bg-emerald-100 text-emerald-800",
  blue: "bg-sky-100 text-sky-800",
  slate: "bg-muted text-muted-foreground",
}

function Pill({ tone, children }: { tone: keyof typeof PILL; children: ReactNode }) {
  return <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap", PILL[tone])}>{children}</span>
}

function missionLine(m: ProMission): string {
  const head = m.numero ? `Demande ${m.numero}` : "Demande"
  if (m.statut === "realisee" && m.eventDate) {
    const end = m.eventEnd ? `, de ${time(m.eventDate)} à ${time(m.eventEnd)}` : ` à ${time(m.eventDate)}`
    return `${head} · passage le ${longDay(m.eventDate)}${end} · compte-rendu déposé`
  }
  if (m.eventDate) {
    const verb = m.eventDate > new Date() ? "passage prévu le" : "passage le"
    return `${head} · ${verb} ${longDay(m.eventDate)} à ${time(m.eventDate)}`
  }
  if (m.statut === "acceptee" && m.acceptedAt) return `${head} · mission acceptée le ${day(m.acceptedAt)} à ${time(m.acceptedAt)}`
  const status = missionStatusLine(m)
  return status ? `${head} · ${status.charAt(0).toLowerCase()}${status.slice(1)}` : head
}

// Prestataire de la demande en cours (Konodal Pro ou lien par mail), ses
// devis et factures, puis les demandes précédentes (refus, sans réponse,
// annulation).
export function SinistreMissionPanel({
  residenceId,
  mission,
  detail,
  previous,
  fallbackEventId,
  mandateDisabledReason,
  onMandate,
  onOpenDevis,
  onShareDevis,
  shareCsDisabledReason,
}: {
  residenceId: string
  mission: ProMission | null
  detail: MissionDetail | undefined
  previous: ProMission[]
  fallbackEventId: string | undefined
  mandateDisabledReason: string | null
  onMandate: () => void
  onOpenDevis: (devis: ProDevis) => void
  onShareDevis: (devis: ProDevis) => void
  shareCsDisabledReason: string | null
}) {
  if (!mission && previous.length === 0) return null

  async function handleCancel(m: ProMission) {
    const reason = window.prompt(`Annuler la demande faite à ${m.contactName} ? Motif (envoyé au prestataire, facultatif) :`)
    if (reason === null) return
    try {
      await cancelProMission(m.id, reason)
      toast.success("Demande annulée")
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  async function openPdf(missionId: string, factureId: string) {
    try {
      await openProFacture(missionId, factureId)
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  const finance = detail?.finance ?? null
  const devis = detail?.devis ?? []
  const eventId = mission?.currentEventId || fallbackEventId
  const statusPill = !mission ? null : devis.some((d) => d.statut === "envoye") ? (
    <Pill tone="amber">Devis reçu</Pill>
  ) : (
    <Pill tone={mission.statut === "realisee" ? "green" : mission.statut === "proposee" ? "amber" : "blue"}>
      {PRO_MISSION_LABELS[mission.statut] ?? mission.statut}
    </Pill>
  )
  const reste =
    !finance?.factureId ? null : finance.factureStatut === "payee" ? 0 : (finance.factureTTC ?? null)

  return (
    <section className="overflow-hidden rounded-[24px] border border-[oklch(93%_0.005_100)] bg-card shadow-[0_1px_2px_oklch(20%_0_0/0.03),0_14px_34px_-22px_oklch(20%_0_0/0.12)]">
      {mission && (
        <>
          <header className="flex flex-wrap items-center gap-3 px-5 py-4">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-muted text-sm font-bold text-muted-foreground">
              {initials(mission.contactName)}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="text-base font-bold">{mission.contactName || "Prestataire"}</span>
                <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                  {mission.canal === "pro" ? "Konodal Pro" : "Par mail"}
                </span>
              </span>
              <span className="text-xs text-muted-foreground">
                {missionLine(mission)}
                {mission.canal === "lien" && mission.contactMail ? ` · ${mission.contactMail}` : ""}
              </span>
            </div>
            <div className="flex items-center gap-2">
              {statusPill}
              {eventId && (
                <Button
                  variant="outline"
                  size="sm"
                  nativeButton={false}
                  render={<Link to={`/evenements/${residenceId}/${eventId}`} />}
                >
                  Voir l'intervention
                </Button>
              )}
            </div>
          </header>

          {mission.canal === "pro" && (devis.length > 0 || finance?.factureId || (finance?.avoirs.length ?? 0) > 0) && (
            <div className="border-t">
              <p className="px-5 pt-3 pb-2 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                Devis et factures
              </p>
              <ul>
                {finance?.factureId && finance.factureNumero && (
                  <PieceRow
                    title={`Facture ${finance.factureNumero}`}
                    detail={[
                      finance.factureEnvoyeeAt ? `Reçue par mail le ${day(finance.factureEnvoyeeAt)}` : "Pas encore reçue par mail",
                      finance.echeance ? `échéance le ${day(finance.echeance)}` : "",
                      finance.factureRelanceeAt ? `relance le ${day(finance.factureRelanceeAt)}` : "",
                      finance.paidAt
                        ? `payée le ${day(finance.paidAt)}${finance.encaissementSource ? ` (${ENCAISSEMENT[finance.encaissementSource]})` : ""}`
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    amount={euros(finance.factureTTC)}
                    pill={
                      finance.factureStatut && (
                        <Pill tone={finance.factureStatut === "payee" ? "green" : finance.factureStatut === "bon_a_payer" ? "blue" : "amber"}>
                          {FACTURE_LABELS[finance.factureStatut]}
                        </Pill>
                      )
                    }
                    action={{ label: "Voir le PDF", onClick: () => openPdf(mission.id, finance.factureId!) }}
                  />
                )}
                {devis.map((d) => (
                  <PieceRow
                    key={d.id}
                    title={`Devis ${d.numero}`}
                    detail={devisSummary(d)}
                    note={csAvisSummary(csAvisFor(detail, d.id))}
                    amount={euros(d.totalTTC)}
                    pill={
                      <Pill tone={d.statut === "envoye" ? "amber" : d.statut === "accepte" ? "green" : "slate"}>
                        {d.statut === "envoye" ? "À valider" : d.statut === "accepte" ? "Accepté" : "Refusé"}
                      </Pill>
                    }
                    action={{ label: "Voir le devis", onClick: () => onOpenDevis(d) }}
                    secondary={
                      d.statut === "refuse"
                        ? undefined
                        : {
                            label: "Transmettre au CS",
                            onClick: () => onShareDevis(d),
                            disabled: !!shareCsDisabledReason,
                            title: shareCsDisabledReason ?? "Demander l'avis des membres du conseil syndical",
                          }
                    }
                  />
                ))}
                {finance?.avoirs.map((a) => (
                  <PieceRow
                    key={a.avoirId}
                    cancelled
                    title={`Facture ${a.factureNumero}`}
                    detail={`Annulée par l'avoir ${a.avoirNumero}${a.totalTTC != null ? ` (−${euros(a.totalTTC)})` : ""}`}
                    amount={euros(a.totalTTC)}
                    pill={<Pill tone="slate">Annulée</Pill>}
                    action={{ label: "Voir l'avoir", onClick: () => openPdf(mission.id, a.avoirId) }}
                  />
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {previous.length > 0 && (
        <div className="border-t px-5 py-3">
          <p className="pb-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
            {mission ? "Demandes précédentes" : "Demandes d'intervention"}
          </p>
          <ul className="flex flex-col gap-1 text-xs">
            {previous.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-1.5">
                <span className="font-medium text-foreground">{m.contactName || "Prestataire"}</span>
                {m.numero && <span className="text-muted-foreground">{m.numero}</span>}
                <Pill tone="slate">{PRO_MISSION_LABELS[m.statut] ?? m.statut}</Pill>
                <span className="text-muted-foreground">{missionStatusLine(m)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/30 px-5 py-3">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={onMandate}
            disabled={!!mandateDisabledReason}
            title={mandateDisabledReason ?? undefined}
            className="text-sm font-semibold text-[oklch(42%_0.1_155)] hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
          >
            {mission ? "Mandater un autre prestataire" : "Mandater un prestataire"}
          </button>
          {mission && ACTIVE.has(mission.statut) && (
            <button
              type="button"
              onClick={() => handleCancel(mission)}
              className="text-sm text-muted-foreground hover:text-destructive hover:underline"
            >
              Annuler la demande
            </button>
          )}
        </div>
        {mission?.canal === "pro" && (
          <span className="flex items-baseline gap-2 text-sm text-muted-foreground">
            Reste à payer
            <span className="text-lg font-bold text-foreground">{reste == null ? "—" : euros(reste)}</span>
          </span>
        )}
      </footer>
    </section>
  )
}

function PieceRow({
  title,
  detail,
  amount,
  pill,
  action,
  secondary,
  note,
  cancelled,
}: {
  title: string
  detail: string
  note?: string
  amount: string
  pill: ReactNode
  action: { label: string; onClick: () => void }
  secondary?: { label: string; onClick: () => void; disabled?: boolean; title?: string }
  cancelled?: boolean
}) {
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-t px-5 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto_auto]">
      <span className="flex size-8 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <FileText className="size-4" />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className={cn("font-semibold", cancelled && "text-muted-foreground line-through")}>{title}</span>
        <span className="text-xs text-muted-foreground">{detail}</span>
        {note && <span className="pt-0.5 text-xs font-medium text-foreground">{note}</span>}
        {secondary && (
          <button
            type="button"
            onClick={secondary.onClick}
            disabled={secondary.disabled}
            title={secondary.title}
            className="w-fit pt-0.5 text-xs font-semibold text-[oklch(42%_0.1_155)] hover:underline disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
          >
            {secondary.label}
          </button>
        )}
      </span>
      <span className={cn("text-right font-bold whitespace-nowrap", cancelled && "text-muted-foreground line-through")}>
        {amount}
      </span>
      <span className="col-start-2 sm:col-start-auto">{pill}</span>
      <Button variant="outline" size="sm" onClick={action.onClick} className="justify-self-end">
        {action.label}
      </Button>
    </li>
  )
}
