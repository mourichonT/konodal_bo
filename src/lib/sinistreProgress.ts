import type { MissionDetail } from "@/hooks/useMissionDetails"
import { declarantBuilding, type SinistreDeclarant } from "@/hooks/useSinistreDeclarants"
import type { ProDevis, ProMission, ProMissionFinance } from "@/lib/proAccounts"
import { latestAvisByMember, type DevisAvis } from "@/lib/messages"
import type { Sinistre } from "@/types/sinistre"

// Avis du CS sur un devis : la dernière demande de chaque membre.
export function csAvisFor(detail: MissionDetail | undefined, devisId: string): DevisAvis[] {
  return latestAvisByMember((detail?.avisCs ?? []).filter((a) => a.devisId === devisId))
}

// « Avis du CS : 2 favorables · 1 défavorable · 1 en attente » ; vide si le
// devis n'a pas été transmis au CS.
export function csAvisSummary(list: DevisAvis[]): string {
  if (!list.length) return ""
  const favorable = list.filter((a) => a.avis === "favorable").length
  const defavorable = list.filter((a) => a.avis === "defavorable").length
  const pending = list.length - favorable - defavorable
  const parts = [
    favorable ? `${favorable} favorable${favorable > 1 ? "s" : ""}` : "",
    defavorable ? `${defavorable} défavorable${defavorable > 1 ? "s" : ""}` : "",
    pending ? `${pending} en attente` : "",
  ].filter(Boolean)
  return `Avis du CS : ${parts.join(" · ")}`
}

// Avancement d'un sinistre (maquette « Sinistre Detail BO », étapes 1 à 6) :
// statut du ticket, mission en cours (Konodal Pro ou lien), devis et facture.

// Demande qui ne compte plus : refusée, sans réponse, annulée.
const ENDED = new Set(["refusee", "sans_reponse", "annulee"])

export function currentMission(missions: ProMission[]): ProMission | null {
  return missions.find((m) => !ENDED.has(m.statut)) ?? null
}

export type SinistreStage =
  | "non_transmis" // brouillon du résident
  | "a_prendre" // transmis, pas encore pris en charge
  | "a_mandater"
  | "a_remandater" // dernière demande refusée ou sans réponse
  | "attente_reponse"
  | "acceptee" // devis ou date de passage à venir
  | "devis_a_valider"
  | "planifiee"
  | "cr_attendu" // passage prévu dépassé, pas de compte-rendu
  | "facture_attendue"
  | "facture_a_valider"
  | "a_regler" // bon à payer donné
  | "intervention_directe" // programmée par la gérance, sans demande
  | "a_cloturer"
  | "cloture"

export type StepState = "done" | "current" | "todo" | "skipped"
export type ProgressStep = { label: string; state: StepState; detail: string }
export type StageTone = "slate" | "blue" | "amber" | "green"

export type SinistreProgress = {
  stage: SinistreStage
  mission: ProMission | null
  // Dernière demande close (refus, sans réponse, annulation) quand aucune
  // n'est en cours.
  lastEnded: ProMission | null
  devisAValider: ProDevis | null
  devisAccepte: ProDevis | null
  finance: ProMissionFinance | null
  eventDate: Date | null
  eventEnd: Date | null
  steps: ProgressStep[]
  badge: { label: string; tone: StageTone }
}

const day = (d: Date) => d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })
const fullDay = (d: Date) => d.toLocaleDateString("fr-FR")
const time = (d: Date) => d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })

// « Martin Services Bâtiment » -> « Martin Services » dans la frise.
function shortName(name: string): string {
  const words = name.trim().split(/\s+/)
  return words.length > 2 ? words.slice(0, 2).join(" ") : name.trim()
}

function stageOf(
  s: Sinistre,
  mission: ProMission | null,
  lastEnded: ProMission | null,
  devisAValider: ProDevis | null,
  finance: ProMissionFinance | null,
  eventDate: Date | null,
  now: Date
): SinistreStage {
  if (s.statut === "Terminé") {
    // Le compte-rendu final clôt le sinistre (interventions.write_rapport) :
    // la facture Konodal Pro arrive après, et reste à traiter.
    if (mission?.canal === "pro" && finance?.factureId && finance.factureStatut !== "payee") {
      return finance.factureStatut === "bon_a_payer" ? "a_regler" : "facture_a_valider"
    }
    if (mission?.canal === "pro" && mission.statut === "realisee" && !finance?.factureId) return "facture_attendue"
    return "cloture"
  }
  if (s.statut === "Non envoyé") return "non_transmis"
  // Une demande envoyée vaut prise en charge (le serveur ne passe le
  // sinistre « En cours » qu'à l'acceptation).
  if (s.statut === "Transmis" && !s.inProgressDate && !mission) return "a_prendre"
  if (!mission) {
    if (s.interventionDate) return s.interventionDate > now ? "intervention_directe" : "a_cloturer"
    return lastEnded && lastEnded.statut !== "annulee" ? "a_remandater" : "a_mandater"
  }
  if (mission.statut === "proposee") return "attente_reponse"
  if (mission.canal === "pro" && finance?.factureId) {
    if (finance.factureStatut === "payee") return "a_cloturer"
    if (finance.factureStatut === "bon_a_payer") return "a_regler"
    return "facture_a_valider"
  }
  if (devisAValider) return "devis_a_valider"
  if (mission.statut === "realisee") return mission.canal === "pro" ? "facture_attendue" : "a_cloturer"
  if (eventDate) return eventDate > now ? "planifiee" : "cr_attendu"
  return "acceptee"
}

const BADGES: Record<SinistreStage, { label: string; tone: StageTone }> = {
  non_transmis: { label: "Non transmis", tone: "slate" },
  a_prendre: { label: "Nouveau", tone: "blue" },
  a_mandater: { label: "Pris en charge", tone: "blue" },
  a_remandater: { label: "Pris en charge · prestataire à trouver", tone: "amber" },
  attente_reponse: { label: "En cours · réponse attendue", tone: "blue" },
  acceptee: { label: "En cours · mission acceptée", tone: "blue" },
  devis_a_valider: { label: "En cours · devis à valider", tone: "amber" },
  planifiee: { label: "En cours · intervention prévue", tone: "blue" },
  intervention_directe: { label: "En cours · intervention prévue", tone: "blue" },
  cr_attendu: { label: "En cours · compte-rendu attendu", tone: "blue" },
  facture_attendue: { label: "Travaux terminés · facture attendue", tone: "blue" },
  facture_a_valider: { label: "Travaux terminés · paiement en attente", tone: "amber" },
  a_regler: { label: "Travaux terminés · paiement en attente", tone: "amber" },
  a_cloturer: { label: "À clôturer", tone: "amber" },
  cloture: { label: "Clôturé", tone: "green" },
}

export function sinistreProgress(
  s: Sinistre,
  missions: ProMission[],
  details: Record<string, MissionDetail>,
  now = new Date()
): SinistreProgress {
  const mission = currentMission(missions)
  const lastEnded = mission ? null : (missions[0] ?? null)
  const detail = mission ? details[mission.id] : undefined
  const finance = detail?.finance ?? null
  const devisAValider = detail?.devis.find((d) => d.statut === "envoye") ?? null
  const devisAccepte = detail?.devis.find((d) => d.statut === "accepte") ?? null
  // Sans demande, la date programmée directement par la gérance.
  const eventDate = mission ? mission.eventDate : s.interventionDate
  const eventEnd = mission ? mission.eventEnd : null
  const stage = stageOf(s, mission, lastEnded, devisAValider, finance, eventDate, now)
  const closed = stage === "cloture"
  const taken = !!s.inProgressDate || s.statut === "En cours" || closed || !!mission
  const pro = mission?.canal === "pro"
  const done = mission?.statut === "realisee" || (!mission && !!s.interventionDate && s.interventionDate <= now)
  // Facture et paiement ne passent par Konodal qu'avec Konodal Pro.
  const outsidePro = (!!mission && !pro) || (!mission && (!!s.interventionDate || closed))

  const step = (label: string, state: StepState, detail: string): ProgressStep => ({ label, state, detail })
  const declared = s.declaredDate ?? s.creationDate
  const steps: ProgressStep[] = [
    s.statut === "Non envoyé"
      ? step("Déclaré", "current", "non transmis")
      : step("Déclaré", "done", declared ? fullDay(declared) : ""),
    taken
      ? step("Pris en charge", "done", s.inProgressDate ? fullDay(s.inProgressDate) : "")
      : step("Pris en charge", stage === "a_prendre" ? "current" : "todo", stage === "a_prendre" ? "à faire" : "à venir"),
    mission && mission.statut !== "proposee"
      ? step(
          "Prestataire mandaté",
          "done",
          [mission.acceptedAt ?? mission.createdAt].filter(Boolean).map((d) => day(d!))
            .concat(mission.contactName ? [shortName(mission.contactName)] : [])
            .join(" · ")
        )
      : mission
        ? step("Prestataire mandaté", "current", "réponse attendue")
        : s.interventionDate
          ? step("Prestataire mandaté", "done", "intervention programmée")
          : closed
            ? step("Prestataire mandaté", "skipped", "—")
            : step("Prestataire mandaté", taken ? "current" : "todo", taken ? "à faire" : "à venir"),
    done && eventDate
      ? step(
          "Intervention réalisée",
          "done",
          `${day(eventDate)} · ${time(eventDate)}${eventEnd ? ` – ${time(eventEnd)}` : ""}`
        )
      : done
        ? step("Intervention réalisée", "done", "faite")
        : stage === "devis_a_valider"
          ? step("Intervention réalisée", "current", "devis à valider")
          : eventDate && eventDate > now
            ? step("Intervention réalisée", "current", `prévue le ${day(eventDate)} · ${time(eventDate)}`)
            : eventDate
              ? step("Intervention réalisée", "current", "compte-rendu attendu")
              : mission && mission.statut !== "proposee"
                ? step("Intervention réalisée", "current", "à planifier")
                : closed
                  ? step("Intervention réalisée", "skipped", "—")
                  : step("Intervention réalisée", "todo", "à venir"),
    finance?.factureId
      ? step(
          "Facture reçue",
          "done",
          finance.factureEnvoyeeAt ? fullDay(finance.factureEnvoyeeAt) : (finance.factureNumero ?? "reçue")
        )
      : outsidePro
        ? step("Facture reçue", "skipped", "hors Konodal")
        : done && pro
          ? step("Facture reçue", "current", "attendue")
          : step("Facture reçue", "todo", "à venir"),
    finance?.factureStatut === "payee"
      ? step("Payé", "done", finance.paidAt ? fullDay(finance.paidAt) : "")
      : finance?.factureId
        ? step("Payé", "current", finance.factureStatut === "bon_a_payer" ? "bon à payer donné" : "à valider")
        : outsidePro
          ? step("Payé", "skipped", "hors Konodal")
          : step("Payé", "todo", "à venir"),
  ]

  const badge =
    stage === "a_cloturer" && finance?.factureStatut === "payee"
      ? { label: "Payé · à clôturer", tone: "amber" as const }
      : BADGES[stage]
  return { stage, mission, lastEnded, devisAValider, devisAccepte, finance, eventDate, eventEnd, steps, badge }
}

// « Débouchage haute pression · 1 forfait · 280,00 € HT + TVA 10 % »
export function devisSummary(d: ProDevis): string {
  const euros = (v: number) => v.toLocaleString("fr-FR", { style: "currency", currency: "EUR" })
  if (d.lignes.length === 1) {
    const l = d.lignes[0]
    return `${l.designation} · ${l.qte} ${l.unite} · ${euros(l.totalHT)} HT + TVA ${String(l.tva).replace(".", ",")} %`
  }
  const head = d.objet || d.lignes[0]?.designation || ""
  return [head, `${d.lignes.length} lignes`, `${euros(d.totalHT)} HT`].filter(Boolean).join(" · ")
}

export const euros = (value: number | null | undefined) =>
  value == null ? "—" : value.toLocaleString("fr-FR", { style: "currency", currency: "EUR" })

// Bâtiments des déclarants (« C-11 », « C-12 »), sans doublon.
export function sinistreBuildings(items: Sinistre[], declarants: Record<string, SinistreDeclarant>): string[] {
  return [...new Set(items.map((i) => declarantBuilding(declarants[i.user])).filter(Boolean))]
}
