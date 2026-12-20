import { useState } from "react"
import { Link, Navigate } from "react-router-dom"
import { useApporteurSpace } from "@/components/apporteur/ApporteurSpace"
import {
  CARD,
  credits,
  ExchangeLink,
  GiftPromo,
  H2,
  Icon,
  KWatermark,
  Loading,
  Progress,
  TH,
} from "@/components/apporteur/ui"
import {
  apportEtat,
  apportName,
  commissionLeft,
  commissionProgress,
  frDate,
  thisMonthCommissions,
  type Mouvement,
} from "@/lib/apporteurs"
import { cn } from "@/lib/utils"

const MONTHS = ["Janv.", "Févr.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."]
const PAGE = 8

function describe(m: Mouvement): { name: string; what: string; paid: string } {
  switch (m.type) {
    case "commission":
      return {
        name: m.apportName || m.libelle,
        what: m.periode || "commission",
        paid: m.paiement == null ? "—" : `${credits(m.paiement)} €`,
      }
    case "carte":
      return { name: m.libelle, what: "échange de crédits", paid: "—" }
    case "remboursement":
      return { name: m.libelle, what: "crédits rendus", paid: "—" }
    default:
      return { name: m.libelle, what: "ajustement Konodal", paid: "—" }
  }
}

function exportCsv(mouvements: Mouvement[]) {
  const quote = (v: string) => `"${v.replace(/"/g, '""')}"`
  const lines = [["Date", "Origine", "Détail", "Paiement du client (€)", "Crédits"].map(quote).join(";")]
  for (const m of mouvements) {
    const d = describe(m)
    lines.push(
      [frDate(m.createdAt), d.name, d.what, m.paiement == null ? "" : String(m.paiement).replace(".", ","), String(m.montant).replace(".", ",")]
        .map(quote)
        .join(";")
    )
  }
  const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = `credits-konodal-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

// Écran E : le solde, d'où viennent les crédits, l'historique.
export default function ApporteurCreditsPage() {
  const { apporteur, contratOk, loading, apports, mouvements, giftOn } = useApporteurSpace()
  const [shown, setShown] = useState(PAGE)

  if (loading) return <Loading />
  if (!contratOk) return <Navigate to="/apporteur" replace />

  const balance = apporteur?.credits.solde ?? 0
  const now = new Date()
  const months = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - 6 + i, 1)
    const v = mouvements
      .filter(
        (m) =>
          m.type === "commission" &&
          m.createdAt &&
          m.createdAt.getMonth() === d.getMonth() &&
          m.createdAt.getFullYear() === d.getFullYear()
      )
      .reduce((s, m) => s + m.montant, 0)
    return { l: MONTHS[d.getMonth()], v: Math.round(v * 100) / 100, last: i === 6 }
  })
  const max = Math.max(1, ...months.map((m) => m.v))
  const clients = apports.filter((a) => apportEtat(a) === "client")

  return (
    <>
      <div>
        <h1 className="m-0 text-[30px] font-extrabold tracking-[-0.02em]">Mes crédits</h1>
        <p className="mt-1.5 mb-0 text-[15px] text-(--ap-sub)">
          1 crédit = 1 €. Vous gagnez 15 % de chaque paiement de vos clients, dès le premier euro et pendant 12 mois.
        </p>
      </div>

      <div className="flex flex-col items-stretch gap-6 lg:flex-row">
        <div className="ap-gradient relative flex shrink-0 flex-col gap-1.5 overflow-hidden rounded-[20px] px-7 py-[26px] lg:w-[380px]">
          <KWatermark className="right-[-50px] bottom-[-70px] w-[200px] opacity-[0.08]" />
          <span className="relative text-[13.5px] font-bold text-(--ap-on-dark)">Votre solde</span>
          <span className="relative text-[52px] leading-[1.05] font-extrabold tracking-[-0.03em]">{credits(balance)}</span>
          <span className="relative text-[14.5px] text-(--ap-on-dark-2)">crédits, soit {credits(balance)} €</span>
          <div className="relative mt-4 flex items-center gap-2.5">
            {giftOn ? (
              <ExchangeLink size="md" />
            ) : (
              <>
                <button
                  type="button"
                  disabled
                  className="flex h-[42px] cursor-default items-center gap-2 rounded-xl bg-white/15 px-4 text-sm font-bold text-white"
                >
                  <Icon.gift size={16} />
                  Échanger mes crédits
                </button>
                <span className="rounded-lg bg-(--ap-amber-bg) px-[9px] py-[3px] text-xs font-extrabold text-[oklch(38%_0.1_70)]">
                  Bientôt
                </span>
              </>
            )}
          </div>
        </div>

        <div className={cn(CARD, "flex min-w-0 flex-1 flex-col gap-3.5 px-6 py-[22px]")}>
          <div className="flex items-baseline gap-3">
            <h2 className={cn(H2, "flex-1")}>Crédits gagnés par mois</h2>
            <span className="text-[13px] text-(--ap-muted)">
              Ce mois-ci : <strong className="text-(--ap-ink)">+{credits(thisMonthCommissions(mouvements))}</strong>
            </span>
          </div>
          <div
            role="img"
            aria-label={`Crédits gagnés par mois : ${months.map((m) => `${m.l} ${m.v}`).join(", ")}`}
            className="flex min-h-[150px] flex-1 items-end gap-3.5 border-b border-(--ap-input)"
          >
            {months.map((m) => (
              <div key={m.l} className="flex h-full flex-[1_1_0] flex-col items-center justify-end gap-1.5">
                <span className="text-[12.5px] text-[oklch(25%_0.02_150)]" style={{ fontWeight: m.last ? 800 : 600 }}>
                  {credits(m.v)}
                </span>
                <div
                  title={`${m.l} : ${credits(m.v)} crédits`}
                  className="w-full max-w-14 rounded-t-md"
                  style={{
                    height: Math.max(2, Math.round((m.v / max) * 120)),
                    background: m.last ? "var(--ap-green)" : "oklch(78% 0.07 158)",
                  }}
                />
              </div>
            ))}
          </div>
          <div aria-hidden="true" className="-mt-1.5 flex gap-3.5">
            {months.map((m) => (
              <span key={m.l} className="flex-[1_1_0] text-center text-[12.5px] text-(--ap-muted)">
                {m.l}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-col items-start gap-6 lg:flex-row">
        <div className={cn(CARD, "w-full min-w-0 flex-1 overflow-hidden")}>
          <div className="flex items-center gap-3 px-6 pt-5 pb-3.5">
            <h2 className={cn(H2, "flex-1")}>Historique</h2>
            <button
              type="button"
              disabled={mouvements.length === 0}
              onClick={() => exportCsv(mouvements)}
              className="flex h-[34px] items-center gap-1.5 rounded-[10px] border border-(--ap-border) px-3 text-[13px] font-bold text-(--ap-text-2) disabled:opacity-50"
            >
              <Icon.download size={15} />
              Exporter
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-y border-(--ap-line) bg-(--ap-head)">
                  <th scope="col" className={cn(TH, "px-6")}>Date</th>
                  <th scope="col" className={TH}>Origine</th>
                  <th scope="col" className={cn(TH, "text-right")}>Paiement du client</th>
                  <th scope="col" className={cn(TH, "px-6 text-right")}>Crédits</th>
                </tr>
              </thead>
              <tbody>
                {mouvements.slice(0, shown).map((m) => {
                  const d = describe(m)
                  return (
                    <tr key={m.id} className="ap-row border-b border-(--ap-line-2)">
                      <td className="px-6 py-[13px] text-[13.5px] whitespace-nowrap text-(--ap-sub)">{frDate(m.createdAt)}</td>
                      <td className="px-3 py-[13px]">
                        <div className="text-sm font-bold">{d.name}</div>
                        <div className="text-[12.5px] text-(--ap-muted)">{d.what}</div>
                      </td>
                      <td className="px-3 py-[13px] text-right text-[13.5px] whitespace-nowrap text-(--ap-sub)">{d.paid}</td>
                      <td
                        className="px-6 py-[13px] text-right text-[15px] font-extrabold whitespace-nowrap"
                        style={{ color: m.montant >= 0 ? "var(--ap-green)" : "oklch(45% 0.13 25)" }}
                      >
                        {m.montant >= 0 ? "+" : "−"}
                        {credits(Math.abs(m.montant))}
                      </td>
                    </tr>
                  )
                })}
                {mouvements.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-6 py-6 text-sm text-(--ap-muted)">
                      Aucun mouvement pour l'instant : vos crédits arrivent dès le premier paiement d'un client apporté.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          {mouvements.length > shown && (
            <div className="px-6 py-3.5">
              <button type="button" onClick={() => setShown(shown + 24)} className="text-[13.5px] font-bold text-(--ap-accent)">
                Voir les mois précédents
              </button>
            </div>
          )}
        </div>

        <div className="flex w-full shrink-0 flex-col gap-5 lg:w-[380px]">
          <div className={cn(CARD, "px-[22px] py-5")}>
            <h2 className={cn(H2, "mb-1")}>Par client</h2>
            {clients.length === 0 ? (
              <p className="my-3 text-[13.5px] leading-normal text-(--ap-muted)">
                Vos clients apparaîtront ici dès leur premier paiement.{" "}
                <Link to="/apporteur/apports" className="font-bold">
                  Voir mes apports
                </Link>
              </p>
            ) : (
              <ul className="m-0 list-none p-0">
                {clients.map((a, i) => (
                  <li key={a.id} className={cn("flex flex-col gap-2 py-3.5", i > 0 && "border-t border-(--ap-line-2)")}>
                    <div className="flex items-baseline gap-2">
                      <span className="flex-1 text-[14.5px] font-bold">{apportName(a)}</span>
                      <span className="text-[15px] font-extrabold">{credits(a.suivi.creditsGagnes)} crédits</span>
                    </div>
                    <Progress value={commissionProgress(a)} title={`${a.suivi.moisCommission} mois de commission sur 12`} />
                    <span className="text-[12.5px] text-(--ap-muted)">{commissionLeft(a)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <GiftPromo on={giftOn} balance={balance} variant="credits" />
        </div>
      </div>
    </>
  )
}
