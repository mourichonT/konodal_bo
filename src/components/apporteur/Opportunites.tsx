import { useEffect, useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { BTN_OUTLINE, CARD, H2, Icon } from "@/components/apporteur/ui"
import { cn } from "@/lib/utils"
import {
  EVENT_LABELS,
  fetchSyndicWatch,
  frIsoDate,
  lotsLabel,
  prettyName,
  syndicLabel,
  type SyndicWatchData,
  type SyndicWatchEvent,
} from "@/lib/veilleSyndics"

// Opportunités du tableau de bord apporteur : copropriétés qui viennent de
// changer de syndic dans le département choisi, d'après la veille du
// registre national (veille_syndics.py, données publiques). Chaque ligne
// mène au formulaire d'apport pré-rempli : le syndic qui vient d'être choisi,
// ou la copropriété qui se retrouve sans syndic professionnel.
const STORAGE_KEY = "konodal-apporteur-veille-departement"
const SHORT_LIST = 6
const LONG_LIST = 25

function apportLink(e: SyndicWatchEvent): { to: string; label: string } | null {
  const pro = e.nouveau.type === "professionnel" && (e.type === "changement" || e.type === "passage_pro")
  if (pro && e.nouveau.siret) {
    const params = new URLSearchParams({ type: "syndic", siret: e.nouveau.siret, nom: e.nouveau.nom ?? "" })
    return { to: `/apporteur/apporter?${params}`, label: "Apporter ce syndic" }
  }
  if (e.type === "passage_benevole" || e.type === "sans_syndic" || e.type === "nouvelle") {
    const params = new URLSearchParams({ type: "residence", nom: prettyName(e.nom), adresse: e.adresse })
    return { to: `/apporteur/apporter?${params}`, label: "Apporter cette résidence" }
  }
  return null
}

function hint(e: SyndicWatchEvent): string {
  switch (e.type) {
    case "changement":
      return `${syndicLabel(e.nouveau)} remplace ${syndicLabel(e.ancien)}`
    case "passage_pro":
      return `${syndicLabel(e.nouveau)} désigné (avant : ${syndicLabel(e.ancien).toLowerCase()})`
    case "passage_benevole":
      return `Gérée en bénévole, après ${syndicLabel(e.ancien)}`
    case "sans_syndic":
      return `Plus de syndic depuis ${syndicLabel(e.ancien)}`
    default:
      return "Nouvellement immatriculée"
  }
}

export function OpportunitesCard() {
  const [departement, setDepartement] = useState<string | null>(() => localStorage.getItem(STORAGE_KEY))
  const [data, setData] = useState<SyndicWatchData | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [expanded, setExpanded] = useState(false)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    fetchSyndicWatch(departement, 90)
      .then((result) => {
        if (cancelled) return
        setData(result)
        setFailed(false)
        // Département retenu absent (plus suivi) : celui que le serveur a choisi.
        if (result.departement && result.departement !== departement) setDepartement(result.departement)
      })
      .catch(() => !cancelled && setFailed(true))
      .finally(() => !cancelled && setLoading(false))
    return () => {
      cancelled = true
    }
  }, [departement])

  const events = useMemo(() => (data?.evenements ?? []).filter((e) => !e.bloc && apportLink(e)), [data])
  const current = data?.departements.find((d) => d.code === data.departement)

  if (failed) return null
  if (!loading && data && data.departements.length === 0) {
    return (
      <div className={cn(CARD, "flex items-center gap-4 px-6 py-5")}>
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-(--ap-line-2)">
          <Icon.trend size={20} color="var(--ap-sub)" />
        </span>
        <div className="text-[13.5px] leading-normal text-(--ap-muted)">
          <span className="font-bold text-(--ap-ink)">Opportunités : bientôt dans votre secteur. </span>
          Les copropriétés qui changent de syndic s'afficheront ici.
        </div>
      </div>
    )
  }

  const changements = (data?.parType?.changement ?? 0) + (data?.parType?.passage_pro ?? 0) - (data?.blocs ?? 0)
  const cells = [
    { label: "Changements de syndic", value: Math.max(changements, 0), sub: "ces 90 derniers jours" },
    { label: "Mandats à échéance", value: data?.echeances?.length ?? 0, sub: `d'ici ${data?.echeanceJours ?? 120} jours`, plus: data?.echeancesTronque },
    { label: "Sans syndic en mandat", value: data?.sansSyndic ?? 0, sub: `sur ${(current?.copros ?? 0).toLocaleString("fr-FR")} copropriétés` },
  ]
  const listed = events.slice(0, expanded ? LONG_LIST : SHORT_LIST)

  return (
    <div className={cn(CARD, "overflow-hidden")}>
      <div className="flex flex-wrap items-center gap-3 px-6 pt-5 pb-3.5">
        <div className="min-w-0 flex-1">
          <h2 className={H2}>Opportunités près de chez vous</h2>
          <p className="mt-1 mb-0 text-[13.5px] text-(--ap-muted)">
            Copropriétés qui viennent de changer de syndic, d'après le registre national des copropriétés.
          </p>
        </div>
        {data && data.departements.length > 1 && (
          <select
            aria-label="Département"
            value={data.departement ?? ""}
            onChange={(e) => {
              localStorage.setItem(STORAGE_KEY, e.target.value)
              setDepartement(e.target.value)
            }}
            className="h-9 rounded-xl border border-(--ap-input) bg-white px-3 text-[13.5px] font-bold"
          >
            {data.departements.map((d) => (
              <option key={d.code} value={d.code}>
                Département {d.code}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="flex flex-col border-y border-(--ap-line) md:flex-row">
        {cells.map((k, i) => (
          <div key={k.label} className={cn("flex flex-1 flex-col gap-0.5 px-6 py-4", i > 0 && "border-(--ap-line) max-md:border-t md:border-l")}>
            <span className="text-[13px] font-semibold text-(--ap-muted)">{k.label}</span>
            <span className="text-[24px] font-extrabold tracking-[-0.02em]">
              {loading ? "…" : k.value.toLocaleString("fr-FR")}
              {k.plus && "+"}
            </span>
            <span className="text-[12.5px] text-(--ap-muted)">{k.sub}</span>
          </div>
        ))}
      </div>

      {loading ? (
        <p className="px-6 py-5 text-sm text-(--ap-muted)">Chargement des opportunités…</p>
      ) : listed.length === 0 ? (
        <p className="px-6 py-5 text-sm text-(--ap-muted)">Aucun changement de syndic repéré ces 90 derniers jours.</p>
      ) : (
        <ul className="m-0 list-none p-0">
          {listed.map((e) => {
            const link = apportLink(e)!
            return (
              <li key={e.id} className="flex flex-wrap items-center gap-3 border-b border-(--ap-line-2) px-6 py-3.5 last:border-b-0">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-[14.5px] font-bold text-(--ap-ink)">{prettyName(e.nom) || e.numero}</span>
                    <span className="rounded-md bg-(--ap-green-soft) px-2 py-0.5 text-[11.5px] font-bold text-(--ap-green)">
                      {EVENT_LABELS[e.type]}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[12.5px] text-(--ap-muted)">
                    {e.commune} · {lotsLabel(e.nbLots, e.nbLotsHabitation)} · {hint(e)} · registre du {frIsoDate(e.dateMaj)}
                  </div>
                </div>
                <Link to={link.to} className={cn(BTN_OUTLINE, "h-9 px-3.5 text-[13px]")}>
                  {link.label}
                  <Icon.arrow size={14} width={2.4} />
                </Link>
              </li>
            )
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-(--ap-line) px-6 py-3.5 text-[12.5px] text-(--ap-muted)">
        <span>
          Données publiques (Anah, open data), mises à jour avec quelques semaines de décalage sur les AG. Votre contact
          doit être d'accord pour être présenté.
        </span>
        {events.length > SHORT_LIST && (
          <button type="button" className="font-bold text-(--ap-green)" onClick={() => setExpanded(!expanded)}>
            {expanded ? "Voir moins" : `Voir plus (${Math.min(events.length, LONG_LIST)})`}
          </button>
        )}
      </div>
    </div>
  )
}
