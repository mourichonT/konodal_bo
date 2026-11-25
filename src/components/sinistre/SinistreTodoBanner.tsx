import { Link } from "react-router-dom"
import { CalendarDays, CheckCircle2, Hourglass, ListChecks, type LucideIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn, PRIMARY_CTA_CLASS } from "@/lib/utils"
import type { SinistreProgress } from "@/lib/sinistreProgress"
import type { Sinistre } from "@/types/sinistre"
import { euros } from "@/lib/sinistreProgress"

type Action =
  | { label: string; primary?: boolean; onClick: () => void; disabled?: boolean; title?: string }
  | { label: string; primary?: boolean; to: string }

type Banner = { tone: "todo" | "info" | "done"; icon: LucideIcon; title: string; text: string; actions: Action[] }

const day = (d: Date) => d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })
const time = (d: Date) => d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
const longDate = (d: Date) => `le ${d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })} à ${time(d)}`

export type BannerHandlers = {
  declarant: string
  busy: boolean
  mandateDisabledReason: string | null
  interventionPath: string | null
  onTake: () => void
  onMandate: () => void
  onCancelDemand: () => void
  onOpenDevis: () => void
  onShareDevis: () => void
  shareCsDisabledReason: string | null
  // Résumé des avis du CS sur le devis à valider (vide sans transmission).
  csAvis: string
  onAcceptDevis: () => void
  onOpenFacture: () => void
  onBonAPayer: () => void
  onPay: () => void
  onClose: () => void
  onWriteDeclarant: () => void
}

function bannerFor(s: Sinistre, p: SinistreProgress, h: BannerHandlers): Banner {
  const m = p.mission
  const who = m?.contactName || "Le prestataire"
  const f = p.finance
  const voirIntervention: Action[] = h.interventionPath ? [{ label: "Voir l'intervention", to: h.interventionPath }] : []
  const mandate: Action = {
    label: "Mandater un prestataire",
    primary: true,
    onClick: h.onMandate,
    disabled: !!h.mandateDisabledReason,
    title: h.mandateDisabledReason ?? undefined,
  }
  switch (p.stage) {
    case "non_transmis":
      return {
        tone: "info",
        icon: Hourglass,
        title: "Pas encore transmis par le résident",
        text: "Le résident n'a pas encore envoyé cette déclaration au syndic. Vous pouvez la prendre en charge sans attendre.",
        actions: [{ label: "Prendre en charge", primary: true, onClick: h.onTake, disabled: h.busy }],
      }
    case "a_prendre":
      return {
        tone: "todo",
        icon: ListChecks,
        title: "À faire : prendre en charge ce sinistre",
        text: `Déclaré${s.creationDate ? ` le ${day(s.creationDate)} à ${time(s.creationDate)}` : ""}${h.declarant ? ` par ${h.declarant}` : ""}. Regardez les photos, ajustez la priorité si besoin, puis prenez-le en charge.`,
        actions: [{ label: "Prendre en charge", primary: true, onClick: h.onTake, disabled: h.busy }],
      }
    case "a_mandater":
      return {
        tone: "todo",
        icon: ListChecks,
        title: "À faire : mandater un prestataire",
        text: "Une entreprise Konodal Pro reçoit la demande, l'accepte et vous envoie son devis ici. Un autre prestataire la reçoit par mail, avec un lien pour répondre.",
        actions: [mandate],
      }
    case "a_remandater": {
      const last = p.lastEnded
      const why =
        last?.statut === "refusee"
          ? `${last.contactName || "Le prestataire"} a refusé la demande${last.refusalReason ? ` : ${last.refusalReason}` : ""}.`
          : `${last?.contactName || "Le prestataire"} n'a pas répondu à temps.`
      return { tone: "todo", icon: ListChecks, title: "À faire : mandater un autre prestataire", text: why, actions: [mandate] }
    }
    case "attente_reponse":
      return {
        tone: "info",
        icon: Hourglass,
        title: `Demande envoyée à ${who}`,
        text: `${m?.repondreAvant ? `Réponse attendue avant ${longDate(m.repondreAvant)}. ` : ""}Rien à faire pour l'instant : vous serez prévenu de sa réponse.`,
        actions: [{ label: "Annuler la demande", onClick: h.onCancelDemand }],
      }
    case "acceptee":
      return {
        tone: "info",
        icon: Hourglass,
        title: p.devisAccepte ? `Devis ${p.devisAccepte.numero} accepté : ${who} planifie son passage` : `${who} a accepté la mission`,
        text:
          m?.canal === "pro" && !p.devisAccepte
            ? "Rien à faire pour l'instant : son devis ou sa date de passage arriveront ici."
            : "Rien à faire pour l'instant : sa date de passage arrivera ici.",
        actions: voirIntervention,
      }
    case "devis_a_valider": {
      const d = p.devisAValider!
      return {
        tone: "todo",
        icon: ListChecks,
        title: `À faire : valider le devis ${d.numero}`,
        text: `${d.objet || d.lignes[0]?.designation || "Devis"}, ${euros(d.totalTTC)} TTC. ${h.csAvis ? `${h.csAvis}. ` : ""}Une fois le devis accepté, l'entreprise planifie son passage.`,
        actions: [
          { label: "Voir le devis", onClick: h.onOpenDevis },
          {
            label: "Transmettre au CS",
            onClick: h.onShareDevis,
            disabled: !!h.shareCsDisabledReason,
            title: h.shareCsDisabledReason ?? "Demander l'avis des membres du conseil syndical",
          },
          { label: "Accepter le devis", primary: true, onClick: h.onAcceptDevis, disabled: h.busy },
        ],
      }
    }
    case "planifiee":
    case "intervention_directe":
      return {
        tone: "info",
        icon: CalendarDays,
        title: `Intervention prévue ${p.eventDate ? longDate(p.eventDate) : ""}`,
        text:
          m?.canal === "pro"
            ? "Rien à faire pour l'instant : le compte-rendu puis la facture arriveront ici après le passage."
            : "Rien à faire pour l'instant : le compte-rendu arrivera ici après le passage.",
        actions: [{ label: "Prévenir le résident", onClick: h.onWriteDeclarant }, ...voirIntervention.map((a) => ({ ...a, primary: true }))],
      }
    case "cr_attendu":
      return {
        tone: "info",
        icon: Hourglass,
        title: "Passage effectué : compte-rendu attendu",
        text: `${who} devait passer ${p.eventDate ? longDate(p.eventDate) : ""} et n'a pas encore déposé son compte-rendu.`,
        actions: voirIntervention,
      }
    case "facture_attendue":
      return {
        tone: "info",
        icon: Hourglass,
        title: "Travaux terminés : facture attendue",
        text: `Le compte-rendu est déposé. La facture de ${who} arrivera ici.`,
        actions: voirIntervention,
      }
    case "facture_a_valider":
      return {
        tone: "todo",
        icon: ListChecks,
        title: `À faire : valider la facture ${f?.factureNumero ?? ""}`,
        text: [
          `${euros(f?.factureTTC)} TTC`,
          f?.factureEnvoyeeAt ? `reçue le ${day(f.factureEnvoyeeAt)}` : "",
          f?.echeance ? `échéance le ${day(f.echeance)}` : "",
        ]
          .filter(Boolean)
          .join(", ")
          .concat(". Les travaux sont terminés et le compte-rendu est déposé."),
        actions: [
          { label: "Voir la facture", onClick: h.onOpenFacture },
          { label: "Donner le bon à payer", primary: true, onClick: h.onBonAPayer, disabled: h.busy },
        ],
      }
    case "a_regler":
      return {
        tone: "todo",
        icon: ListChecks,
        title: `À faire : régler la facture ${f?.factureNumero ?? ""}`,
        text: `Bon à payer donné. Une fois les ${euros(f?.factureTTC)} réglés, déclarez le règlement (l'entreprise peut aussi constater l'encaissement).`,
        actions: [
          { label: "Voir la facture", onClick: h.onOpenFacture },
          { label: "Marquer payée", primary: true, onClick: h.onPay },
        ],
      }
    case "a_cloturer":
      return {
        tone: "todo",
        icon: ListChecks,
        title: "À faire : clôturer le sinistre",
        text:
          f?.factureStatut === "payee"
            ? `Facture de ${euros(f.factureTTC)} payée${f.paidAt ? ` le ${day(f.paidAt)}` : ""}. Clôturez le sinistre pour le passer en « Terminé ».`
            : m
              ? "Les travaux sont terminés et le compte-rendu est déposé."
              : `L'intervention${p.eventDate ? ` du ${day(p.eventDate)}` : ""} est passée.`,
        actions: [...voirIntervention, { label: "Clôturer le sinistre", primary: true, onClick: h.onClose, disabled: h.busy }],
      }
    case "cloture":
      return {
        tone: "done",
        icon: CheckCircle2,
        title: "Sinistre clôturé",
        text:
          f?.factureStatut === "payee"
            ? `Facture de ${euros(f.factureTTC)} payée${f.paidAt ? ` le ${day(f.paidAt)}` : ""}. Rien d'autre à faire.`
            : `${s.closedDate ? `Clôturé le ${day(s.closedDate)}. ` : ""}Rien d'autre à faire.`,
        actions: [{ label: "Prévenir le déclarant", onClick: h.onWriteDeclarant }],
      }
  }
}

const TONES = {
  todo: { box: "bg-amber-50 border-amber-200", icon: "text-amber-700" },
  info: { box: "bg-sky-50 border-sky-200", icon: "text-sky-700" },
  done: { box: "bg-emerald-50 border-emerald-200", icon: "text-emerald-700" },
}

// Bandeau « À faire » : la prochaine action du syndic selon l'avancement.
export function SinistreTodoBanner({
  sinistre,
  progress,
  handlers,
}: {
  sinistre: Sinistre
  progress: SinistreProgress
  handlers: BannerHandlers
}) {
  const banner = bannerFor(sinistre, progress, handlers)
  const tone = TONES[banner.tone]
  return (
    <div className={cn("flex flex-wrap items-center gap-4 rounded-[20px] border px-5 py-4", tone.box)}>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white">
        <banner.icon className={cn("size-5", tone.icon)} />
      </span>
      <div className="flex min-w-[220px] flex-1 flex-col gap-0.5">
        <span className="font-bold">{banner.title}</span>
        <span className="text-sm text-muted-foreground">{banner.text}</span>
      </div>
      {banner.actions.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {banner.actions.map((action) =>
            "to" in action ? (
              <Button
                key={action.label}
                variant={action.primary ? "default" : "outline"}
                className={cn("h-9 px-4", action.primary ? PRIMARY_CTA_CLASS : "bg-white")}
                nativeButton={false}
                render={<Link to={action.to} />}
              >
                {action.label}
              </Button>
            ) : (
              <Button
                key={action.label}
                variant={action.primary ? "default" : "outline"}
                className={cn("h-9 px-4", action.primary ? PRIMARY_CTA_CLASS : "bg-white")}
                onClick={action.onClick}
                disabled={action.disabled}
                title={action.title}
              >
                {action.label}
              </Button>
            )
          )}
        </div>
      )}
    </div>
  )
}
