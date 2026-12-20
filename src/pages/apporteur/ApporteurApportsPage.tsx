import { useMemo, useState } from "react"
import { Link, Navigate, useSearchParams } from "react-router-dom"
import { toast } from "sonner"
import { useApporteurSpace } from "@/components/apporteur/ApporteurSpace"
import {
  ApportButtons,
  ApportIcon,
  BTN_GHOST,
  BTN_PRIMARY,
  CARD,
  credits,
  Icon,
  Loading,
  PageTitle,
  Progress,
  StatusPill,
} from "@/components/apporteur/ui"
import {
  apportCity,
  apportEtat,
  apportName,
  apportSteps,
  commissionLeft,
  commissionProgress,
  frDate,
  offreLabel,
  relancerApport,
  SUPPORT_EMAIL,
  type Apport,
  type ApportEtat,
} from "@/lib/apporteurs"
import { cn } from "@/lib/utils"

type Stage = "attente" | "bienvenue" | "client" | "closed"

const STAGES: { key: Stage; label: string; sub: string; test: (e: ApportEtat) => boolean }[] = [
  { key: "attente", label: "En attente de confirmation", sub: "Le prospect doit valider par mail", test: (e) => e === "attente" },
  { key: "bienvenue", label: "Offre de bienvenue", sub: "Mois offerts en cours", test: (e) => e === "bienvenue" },
  { key: "client", label: "Clients actifs", sub: "Ils vous rapportent", test: (e) => e === "client" },
  { key: "closed", label: "Non confirmés", sub: "Le lien a expiré", test: (e) => e === "non_confirme" },
]

// Écran C : la liste des apports à gauche, le suivi détaillé à droite.
export default function ApporteurApportsPage() {
  const { contratOk, loading, apports } = useApporteurSpace()
  const [params, setParams] = useSearchParams()
  const [stage, setStage] = useState<Stage | null>(null)
  const [search, setSearch] = useState("")

  const all = useMemo(() => apports.map((a) => ({ a, etat: apportEtat(a) })), [apports])
  const q = search.trim().toLowerCase()
  const test = STAGES.find((s) => s.key === stage)?.test
  const listed = all.filter(
    ({ a, etat }) =>
      (!test || test(etat)) &&
      (!q || [apportName(a), a.contact.name, apportCity(a)].some((v) => v.toLowerCase().includes(q)))
  )
  const wanted = params.get("id")
  const selected = listed.find((r) => r.a.id === wanted) ?? listed[0]

  if (loading) return <Loading />
  if (!contratOk) return <Navigate to="/apporteur" replace />

  return (
    <>
      <PageTitle
        title="Mes apports"
        subtitle="Suivez où en est chaque résidence ou syndic que vous nous avez présenté."
        actions={<ApportButtons />}
      />

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {STAGES.map((s) => {
          const on = stage === s.key
          const n = all.filter((r) => s.test(r.etat)).length
          return (
            <button
              key={s.key}
              type="button"
              aria-pressed={on}
              onClick={() => setStage(on ? null : s.key)}
              className="flex items-center gap-3 rounded-2xl border-[1.5px] px-4 py-3.5 text-left"
              style={{
                background: on ? "var(--ap-green-soft)" : "white",
                borderColor: on ? "var(--ap-accent)" : "var(--ap-border)",
              }}
            >
              <span
                className="flex size-9 shrink-0 items-center justify-center rounded-full text-base font-extrabold"
                style={{
                  background: s.key === "client" ? "var(--ap-green)" : "var(--ap-line-2)",
                  color: s.key === "client" ? "white" : "oklch(30% 0.01 150)",
                }}
              >
                {n}
              </span>
              <span className="flex min-w-0 flex-col gap-px">
                <span className="text-sm font-bold">{s.label}</span>
                <span className="text-[12.5px] text-(--ap-muted)">{s.sub}</span>
              </span>
            </button>
          )
        })}
      </div>

      <div className="flex flex-col items-start gap-6 lg:flex-row">
        <div className={cn(CARD, "w-full min-w-0 flex-1 overflow-hidden")}>
          <div className="flex items-center gap-3 border-b border-(--ap-line) px-5 py-4">
            <div className="flex h-10 flex-1 items-center gap-2.5 rounded-xl border border-(--ap-border) bg-(--ap-head) px-3.5">
              <Icon.search size={16} width={2.2} color="var(--ap-muted)" />
              <label htmlFor="search-apports" className="sr-only">
                Rechercher un apport
              </label>
              <input
                id="search-apports"
                type="search"
                placeholder="Rechercher une résidence, un syndic, un contact…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="flex-1 border-0 bg-transparent text-sm text-(--ap-ink) outline-none"
              />
            </div>
            <span className="text-[13px] font-semibold whitespace-nowrap text-(--ap-muted)">
              {listed.length} apport{listed.length > 1 ? "s" : ""}
            </span>
          </div>
          <ul className="m-0 list-none p-0">
            {listed.map(({ a, etat }) => {
              const on = a.id === selected?.a.id
              return (
                <li key={a.id} className="border-b border-(--ap-line-2)">
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => setParams({ id: a.id }, { replace: true })}
                    className="flex w-full items-center gap-3.5 px-5 py-3.5 text-left"
                    style={{
                      background: on ? "var(--ap-green-row)" : "white",
                      boxShadow: `inset 3px 0 0 ${on ? "var(--ap-accent)" : "transparent"}`,
                    }}
                  >
                    <ApportIcon kind={a.kind} size={38} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14.5px] font-bold">{apportName(a)}</span>
                      <span className="mt-px block truncate text-[12.5px] text-(--ap-muted)">
                        {a.kind === "syndic" ? "Syndic" : "Résidence"} · {a.contact.name} · le {frDate(a.createdAt)}
                      </span>
                    </span>
                    <StatusPill apport={a} etat={etat} className="max-sm:hidden" />
                    <span
                      className="w-16 text-right text-[15px] font-extrabold"
                      style={{ color: a.suivi.creditsGagnes ? "var(--ap-ink)" : "var(--ap-faint)" }}
                    >
                      {a.suivi.creditsGagnes ? credits(a.suivi.creditsGagnes) : "—"}
                    </span>
                    <Icon.chevron size={18} width={2.2} color="var(--ap-faint)" />
                  </button>
                </li>
              )
            })}
            {listed.length === 0 && (
              <li className="px-5 py-6 text-sm text-(--ap-muted)">
                {all.length === 0 ? (
                  <>
                    Aucun apport pour l'instant.{" "}
                    <Link to="/apporteur/apporter?type=residence" className="font-bold">
                      Présentez-nous une résidence
                    </Link>{" "}
                    ou un syndic pour commencer.
                  </>
                ) : (
                  "Aucun apport ne correspond."
                )}
              </li>
            )}
          </ul>
        </div>

        {selected && <ApportDetail apport={selected.a} etat={selected.etat} />}
      </div>
    </>
  )
}

function ApportDetail({ apport: a, etat }: { apport: Apport; etat: ApportEtat }) {
  const { giftOn } = useApporteurSpace()
  const [sending, setSending] = useState(false)
  const steps = apportSteps(a)
  const resend = etat === "attente" || etat === "non_confirme"
  const note =
    etat === "non_confirme"
      ? "Le prospect n’a pas confirmé sa demande à temps. Vous pouvez lui renvoyer une invitation."
      : etat === "refuse" && a.refusalReason
        ? `Motif : ${a.refusalReason}`
        : ""
  const mailto = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Apport : ${apportName(a)}`)}`

  async function handleResend() {
    setSending(true)
    try {
      await relancerApport(a.id)
      toast.success(`Mail renvoyé à ${a.contact.email}`)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSending(false)
    }
  }

  return (
    <aside aria-label="Détail de l'apport" className={cn(CARD, "w-full shrink-0 overflow-hidden lg:w-[400px]")}>
      <div className="flex flex-col gap-3 border-b border-(--ap-line) px-6 pt-[22px] pb-[18px]">
        <div className="flex items-center gap-3.5">
          <ApportIcon kind={a.kind} size={46} />
          <div className="min-w-0 flex-1">
            <h2 className="m-0 text-lg font-extrabold">{apportName(a)}</h2>
            <div className="mt-0.5 text-[13px] text-(--ap-muted)">
              {a.kind === "syndic" ? "Syndic" : "Résidence"} · {apportCity(a)}
            </div>
          </div>
        </div>
        <StatusPill apport={a} etat={etat} className="self-start" />
        <div className="flex items-center gap-2.5 rounded-xl bg-(--ap-soft) px-3 py-2.5">
          <Icon.user size={16} color="var(--ap-sub)" />
          <span className="text-[13.5px] text-(--ap-text-2)">
            Contact : <strong>{a.contact.name}</strong>
            {a.contact.role ? ` · ${a.contact.role}` : ""}
          </span>
        </div>
        <div className="flex items-center gap-2.5 rounded-xl bg-(--ap-soft) px-3 py-2.5">
          <Icon.gift size={16} color="var(--ap-sub)" />
          <span className="text-[13.5px] text-(--ap-text-2)">
            Offre de bienvenue : <strong>{offreLabel(a.offreMois)}</strong>
          </span>
        </div>
      </div>

      <div className="px-6 pt-[18px] pb-1.5">
        <h3 className="m-0 mb-3 text-sm font-extrabold">Où en est cet apport ?</h3>
        <ol className="m-0 list-none p-0">
          {steps.map((t, i) => {
            const last = i === steps.length - 1
            const done = t.state === "done"
            const refused = t.state === "refused"
            const current = t.state === "current"
            return (
              <li key={t.label} className="flex gap-3">
                <span className="flex shrink-0 flex-col items-center">
                  <span
                    className="box-border flex size-[22px] items-center justify-center rounded-full border-2"
                    style={{
                      background: refused ? "var(--ap-faint)" : done ? "var(--ap-accent)" : "white",
                      borderColor: refused
                        ? "var(--ap-faint)"
                        : done || current
                          ? "var(--ap-accent)"
                          : "oklch(85% 0.006 100)",
                    }}
                  >
                    {done && <Icon.check size={12} width={3.4} color="white" />}
                  </span>
                  <span
                    className="min-h-3.5 w-0.5 flex-1"
                    style={{ background: last ? "transparent" : done ? "var(--ap-accent)" : "var(--ap-border)" }}
                  />
                </span>
                <span className="pb-3.5">
                  <span className="flex flex-wrap items-center gap-2">
                    <span
                      className="text-sm"
                      style={{
                        fontWeight: current || done ? 700 : 600,
                        color: current || done || refused ? "var(--ap-ink)" : "var(--ap-muted)",
                      }}
                    >
                      {t.label}
                    </span>
                    {current && (
                      <span className="inline-flex h-5 items-center rounded-[10px] bg-(--ap-green-soft) px-2 text-[11.5px] font-extrabold text-(--ap-green-ink)">
                        En cours
                      </span>
                    )}
                  </span>
                  <span className="mt-px block text-[12.5px] text-(--ap-muted)">{t.when}</span>
                </span>
              </li>
            )
          })}
        </ol>
      </div>

      {etat === "client" && (
        <div className="mx-6 mb-[18px] rounded-[14px] bg-(--ap-green-soft) p-4">
          <div className="flex items-baseline justify-between">
            <span className="text-[13.5px] font-bold text-(--ap-green-ink)">Gagné sur cet apport</span>
            <span className="text-[22px] font-extrabold text-(--ap-green-ink)">{credits(a.suivi.creditsGagnes)} crédits</span>
          </div>
          <div className="mt-2.5">
            <Progress value={commissionProgress(a)} track="white" bar="var(--ap-accent)" />
          </div>
          <div className="mt-1.5 text-[12.5px] text-(--ap-green-ink)">{commissionLeft(a)}</div>
          {giftOn && (
            <Link
              to="/apporteur/credits/echanger"
              className="mt-3 flex h-[38px] items-center justify-center gap-2 rounded-[10px] bg-(--ap-green) text-[13.5px] font-bold text-white"
            >
              <Icon.gift size={15} />
              Échanger mes crédits
            </Link>
          )}
        </div>
      )}
      {note && (
        <div className="mx-6 mb-[18px] rounded-xl bg-(--ap-soft) px-3.5 py-3 text-[13.5px] leading-normal text-(--ap-text)">
          {note}
        </div>
      )}

      <div className="flex flex-col gap-2.5 px-6 pb-[22px]">
        {resend && (
          <button type="button" className={cn(BTN_PRIMARY, "w-full")} disabled={sending} onClick={handleResend}>
            <Icon.send size={16} />
            {etat === "non_confirme" ? "Renvoyer une invitation" : "Renvoyer le mail au prospect"}
          </button>
        )}
        <a href={mailto} className={cn(BTN_GHOST, "w-full")}>
          <Icon.message size={16} />
          Écrire à Konodal sur cet apport
        </a>
      </div>
    </aside>
  )
}
