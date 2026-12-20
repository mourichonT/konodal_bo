import { useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { toast } from "sonner"
import { useApporteurSpace } from "@/components/apporteur/ApporteurSpace"
import { OpportunitesCard } from "@/components/apporteur/Opportunites"
import {
  ApportButtons,
  ApportIcon,
  BTN_OUTLINE,
  BTN_PRIMARY,
  CARD,
  credits,
  ExchangeLink,
  GiftPromo,
  H2,
  Icon,
  KWatermark,
  Loading,
  PageTitle,
  Progress,
  StatusPill,
  TH,
} from "@/components/apporteur/ui"
import {
  acceptApporteurContrat,
  apportEtat,
  apportName,
  commissionHint,
  commissionLeft,
  commissionProgress,
  ETATS,
  frDate,
  type Apport,
  type ApportGroupe,
  thisMonthCommissions,
} from "@/lib/apporteurs"
import { CONTRAT_ARTICLES, CONTRAT_TITRE } from "@/lib/apporteurContrat"
import { cn } from "@/lib/utils"

// Accueil de l'espace apporteur (maquette, écrans A et B) : contrat à la
// première connexion, puis « Comment ça marche » tant qu'il n'a rien
// apporté, ensuite le tableau de bord.
export default function ApporteurHomePage() {
  const { apporteur, contratOk, loading, apports } = useApporteurSpace()

  if (loading) return <Loading />
  if (!apporteur) {
    return <p className="text-sm text-(--ap-muted)">Votre fiche d'apporteur est introuvable : contactez Konodal.</p>
  }
  if (apporteur.statut === "suspendu") {
    return (
      <div className={cn(CARD, "p-6 text-sm")}>
        Votre compte d'apporteur est suspendu. Pour toute question : support@konodal.com.
      </div>
    )
  }
  if (!contratOk) return <ContratCard prenom={apporteur.prenom} />
  return apports.length === 0 ? <Welcome prenom={apporteur.prenom} /> : <Dashboard prenom={apporteur.prenom} />
}

function ContratCard({ prenom }: { prenom: string }) {
  const [read, setRead] = useState(false)
  const [saving, setSaving] = useState(false)

  async function handleAccept() {
    setSaving(true)
    try {
      await acceptApporteurContrat()
      toast.success("Bienvenue dans le programme apporteurs d'affaires")
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <PageTitle
        title={`Bienvenue ${prenom}`}
        subtitle="Avant de commencer, prenez connaissance des conditions du programme et acceptez-les."
      />
      <div className={cn(CARD, "flex flex-col gap-4 p-7 text-sm leading-relaxed")}>
        <h2 className={H2}>{CONTRAT_TITRE}</h2>
        {CONTRAT_ARTICLES.map((article) => (
          <div key={article.titre}>
            <p className="m-0 font-bold text-(--ap-ink)">{article.titre}</p>
            <p className="m-0 text-(--ap-sub)">{article.texte}</p>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-4 border-t border-(--ap-line) pt-5">
          <label className="flex flex-1 cursor-pointer items-start gap-2.5 text-[13.5px] text-(--ap-text)">
            <input
              type="checkbox"
              className="mt-px size-[18px] shrink-0 accent-(--ap-green)"
              checked={read}
              onChange={(e) => setRead(e.target.checked)}
            />
            J'ai lu ces conditions et je les accepte
          </label>
          <button type="button" className={BTN_PRIMARY} disabled={!read || saving} onClick={handleAccept}>
            Accepter et commencer
          </button>
        </div>
      </div>
    </>
  )
}

const STEPS = [
  { n: "1", title: "Saisissez la résidence ou le syndic", text: "Son nom et le contact de la personne qui décide." },
  { n: "2", title: "Ajoutez une offre de bienvenue", text: "Jusqu’à 3 mois offerts pour l’aider à se lancer." },
  { n: "3", title: "Le prospect confirme", text: "Il reçoit un mail et valide sa demande en un clic." },
  { n: "4", title: "Vous gagnez des crédits", text: "Dès le premier euro payé, 15 % vous reviennent." },
]

// Écran A : premier accès, on explique puis deux choix clairs.
function Welcome({ prenom }: { prenom: string }) {
  const { giftOn } = useApporteurSpace()
  return (
    <>
      <div>
        <h1 className="m-0 text-[30px] font-extrabold tracking-[-0.02em]">Bonjour {prenom}</h1>
        <p className="mt-1.5 mb-0 text-[15.5px] text-(--ap-sub)">
          Présentez Konodal autour de vous et gagnez des crédits à chaque paiement de vos clients.
        </p>
      </div>

      <div className={cn(CARD, "flex flex-col gap-7 p-7 lg:flex-row")}>
        <div className="flex flex-1 flex-col gap-[18px]">
          <h2 className={H2}>Comment ça marche</h2>
          <ol className="m-0 grid list-none grid-cols-1 gap-5 p-0 sm:grid-cols-2 xl:grid-cols-4">
            {STEPS.map((s) => (
              <li key={s.n} className="flex flex-col gap-2.5">
                <span className="flex size-[34px] items-center justify-center rounded-[10px] bg-(--ap-green-soft) text-[15px] font-extrabold text-(--ap-green)">
                  {s.n}
                </span>
                <span className="text-[15px] font-bold">{s.title}</span>
                <span className="text-[13.5px] leading-normal text-(--ap-sub)">{s.text}</span>
              </li>
            ))}
          </ol>
        </div>
        <div className="ap-gradient relative flex shrink-0 flex-col justify-center gap-1.5 overflow-hidden rounded-2xl p-6 lg:w-[280px]">
          <KWatermark className="right-[-50px] bottom-[-50px] w-[180px] opacity-[0.08]" />
          <span className="relative text-[13px] font-bold text-(--ap-on-dark)">Votre commission</span>
          <span className="relative text-[52px] leading-none font-extrabold tracking-[-0.03em]">15 %</span>
          <span className="relative text-sm leading-normal text-(--ap-on-dark-2)">
            de chaque paiement de votre client, dès le premier euro et pendant 12 mois.
          </span>
          <span className="relative mt-2.5 self-start rounded-lg bg-white/15 px-2.5 py-1 text-[13px] font-bold">
            1 crédit = 1 €
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-3.5">
        <h2 className={H2}>Qui voulez-vous nous présenter ?</h2>
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <ChoiceCard
            kind="residence"
            title="Une résidence"
            sub="La vôtre, celle d'un proche, d'un client…"
            text="Saisissez la résidence et la personne qui décide (président du conseil syndical, copropriétaire…). Elle recevra un mail pour confirmer sa demande."
            cta="Apporter une résidence"
          />
          <ChoiceCard
            kind="syndic"
            title="Un syndic"
            sub="Un cabinet qui gère des copropriétés"
            text="Saisissez le cabinet et son gérant. Il recevra un mail pour confirmer sa demande, avec l'offre de bienvenue que vous aurez choisie."
            cta="Apporter un syndic"
          />
        </div>
      </div>

      <OpportunitesCard />

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        <div className={cn(CARD, "flex items-center gap-4 px-6 py-5")}>
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-(--ap-line-2)">
            <Icon.coins size={22} color="var(--ap-sub)" />
          </span>
          <div>
            <div className="text-[15px] font-bold">Vos crédits : 0</div>
            <div className="text-[13.5px] leading-normal text-(--ap-muted)">
              Ils arrivent dès le premier paiement d'un client que vous avez apporté.
            </div>
          </div>
        </div>
        <div className="flex items-center gap-4 rounded-[20px] bg-(--ap-amber-bg) px-6 py-5">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-white">
            <Icon.gift size={22} color="var(--ap-amber)" />
          </span>
          <div>
            <div className="text-[15px] font-bold text-(--ap-amber-title)">
              {giftOn ? "Des cartes cadeaux à la clé" : "Bientôt : des cartes cadeaux"}
            </div>
            <div className="text-[13.5px] leading-normal text-(--ap-amber-text)">
              {giftOn
                ? "Dès vos premiers crédits, échangez-les contre des cartes cadeaux depuis l’onglet Mes crédits."
                : "Échangez vos crédits contre des cartes cadeaux, directement depuis cet espace."}
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

function ChoiceCard({
  kind,
  title,
  sub,
  text,
  cta,
}: {
  kind: Apport["kind"]
  title: string
  sub: string
  text: string
  cta: string
}) {
  const res = kind === "residence"
  return (
    <div className={cn(CARD, "flex flex-col gap-3.5 p-6")}>
      <div className="flex items-center gap-3.5">
        <ApportIcon kind={kind} size={48} />
        <div>
          <h3 className="m-0 text-[17px] font-extrabold">{title}</h3>
          <span className="text-[13.5px] text-(--ap-muted)">{sub}</span>
        </div>
      </div>
      <p className="m-0 text-sm leading-[1.55] text-(--ap-text)">{text}</p>
      <Link
        to={`/apporteur/apporter?type=${kind}`}
        className={cn(res ? cn(BTN_PRIMARY, "text-white") : BTN_OUTLINE, "self-start px-[18px]")}
      >
        {cta}
        <Icon.arrow size={16} width={2.4} />
      </Link>
    </div>
  )
}

const FILTERS: { key: "all" | ApportGroupe; label: string }[] = [
  { key: "all", label: "Tous" },
  { key: "client", label: "Clients" },
  { key: "progress", label: "En cours" },
  { key: "closed", label: "Non confirmés" },
]

// Écran B : apporteur actif, un solde clair et le suivi de chaque apport.
function Dashboard({ prenom }: { prenom: string }) {
  const { apporteur, apports, mouvements, giftOn } = useApporteurSpace()
  const [filter, setFilter] = useState<"all" | ApportGroupe>("all")
  const balance = apporteur?.credits.solde ?? 0

  const rows = useMemo(() => apports.map((a) => ({ a, etat: apportEtat(a) })), [apports])
  const count = (g: ApportGroupe) => rows.filter((r) => ETATS[r.etat].groupe === g).length
  const listed = filter === "all" ? rows : rows.filter((r) => ETATS[r.etat].groupe === filter)
  const thisMonth = thisMonthCommissions(mouvements)
  const month = new Date().toLocaleDateString("fr-FR", { month: "long" })
  const waiting = rows.filter((r) => r.etat === "attente").length
  const feed = mouvements.filter((m) => m.type === "commission").slice(0, 4)

  const cells = [
    { label: "Ce mois-ci", value: `+${credits(thisMonth)}`, sub: `crédits gagnés en ${month}` },
    { label: "Clients qui rapportent", value: String(count("client")), sub: `sur ${rows.length} apport${rows.length > 1 ? "s" : ""}` },
    { label: "En cours", value: String(count("progress")), sub: `dont ${waiting} en attente de confirmation` },
  ]

  return (
    <>
      <PageTitle
        title={`Bonjour ${prenom}`}
        subtitle="15 % de chaque paiement de vos clients, dès le premier euro et pendant 12 mois. 1 crédit = 1 €."
        actions={<ApportButtons />}
      />

      <div className={cn(CARD, "flex flex-col overflow-hidden md:flex-row")}>
        <div className="ap-gradient relative flex shrink-0 flex-col gap-1 overflow-hidden px-[26px] py-[22px] md:w-[340px]">
          <KWatermark className="right-[-40px] bottom-[-60px] w-[170px] opacity-[0.08]" />
          <span className="relative text-[13px] font-bold text-(--ap-on-dark)">Vos crédits</span>
          <span className="relative text-[40px] leading-[1.1] font-extrabold tracking-[-0.03em]">{credits(balance)}</span>
          <span className="relative text-[13.5px] text-(--ap-on-dark-2)">
            soit {credits(balance)} €{!giftOn && " · échange bientôt disponible"}
          </span>
          {giftOn && <ExchangeLink />}
        </div>
        {cells.map((k, i) => (
          <div
            key={k.label}
            className={cn("flex flex-1 flex-col gap-1 px-6 py-[22px]", i > 0 && "border-(--ap-line) max-md:border-t md:border-l")}
          >
            <span className="text-[13px] font-semibold text-(--ap-muted)">{k.label}</span>
            <span className="text-[28px] font-extrabold tracking-[-0.02em]">{k.value}</span>
            <span className="text-[13px] text-(--ap-muted)">{k.sub}</span>
          </div>
        ))}
      </div>

      <div className="flex flex-col items-start gap-6 lg:flex-row">
        <div className={cn(CARD, "w-full min-w-0 flex-1 overflow-hidden")}>
          <div className="flex flex-wrap items-center gap-3 px-6 pt-5 pb-3.5">
            <h2 className={cn(H2, "flex-1")}>Mes apports</h2>
            <div role="group" aria-label="Filtrer les apports" className="flex max-w-full gap-1.5 overflow-x-auto rounded-xl bg-(--ap-line-2) p-1">
              {FILTERS.map((f) => {
                const on = filter === f.key
                const n = f.key === "all" ? rows.length : count(f.key)
                return (
                  <button
                    key={f.key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setFilter(f.key)}
                    className={cn(
                      "h-[30px] rounded-[9px] px-3 text-[13px] font-bold whitespace-nowrap",
                      on ? "bg-white text-(--ap-ink) shadow-[0_1px_3px_oklch(20%_0_0/0.12)]" : "text-(--ap-sub)"
                    )}
                  >
                    {f.label} · {n}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="border-y border-(--ap-line) bg-(--ap-head)">
                  <th scope="col" className={cn(TH, "px-6")}>Apport</th>
                  <th scope="col" className={TH}>Statut</th>
                  <th scope="col" className={TH}>Commission</th>
                  <th scope="col" className={cn(TH, "px-6 text-right")}>Crédits gagnés</th>
                </tr>
              </thead>
              <tbody>
                {listed.map(({ a, etat }) => (
                  <tr key={a.id} className="ap-row border-b border-(--ap-line-2)">
                    <td className="px-6 py-3.5">
                      <Link to={`/apporteur/apports?id=${a.id}`} className="flex items-center gap-3">
                        <ApportIcon kind={a.kind} />
                        <div>
                          <div className="text-[14.5px] font-bold text-(--ap-ink)">{apportName(a)}</div>
                          <div className="mt-px text-[12.5px] text-(--ap-muted)">
                            {a.kind === "syndic" ? "Syndic" : "Résidence"} · apporté le {frDate(a.createdAt)}
                          </div>
                        </div>
                      </Link>
                    </td>
                    <td className="px-3 py-3.5">
                      <StatusPill apport={a} etat={etat} />
                    </td>
                    <td className="w-[190px] px-3 py-3.5">
                      {etat === "client" ? (
                        <div className="flex flex-col gap-1.5">
                          <Progress value={commissionProgress(a)} title={`${a.suivi.moisCommission} mois de commission sur 12`} />
                          <span className="text-[12.5px] text-(--ap-sub)">{commissionLeft(a)}</span>
                        </div>
                      ) : (
                        <span className="text-[13px] text-(--ap-muted)">{commissionHint(a, etat)}</span>
                      )}
                    </td>
                    <td
                      className="px-6 py-3.5 text-right text-[15px] font-extrabold whitespace-nowrap"
                      style={{ color: a.suivi.creditsGagnes ? "var(--ap-ink)" : "var(--ap-faint)" }}
                    >
                      {a.suivi.creditsGagnes ? credits(a.suivi.creditsGagnes) : "—"}
                    </td>
                  </tr>
                ))}
                {listed.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-6 py-6 text-sm text-(--ap-muted)">
                      Aucun apport dans cette catégorie.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="flex w-full shrink-0 flex-col gap-5 lg:w-[340px]">
          <div className={cn(CARD, "px-[22px] py-5")}>
            <h2 className={cn(H2, "mb-1.5")}>Derniers gains</h2>
            {feed.length === 0 ? (
              <p className="my-3 text-[13.5px] leading-normal text-(--ap-muted)">
                Vos gains s'afficheront ici dès le premier paiement d'un client que vous avez apporté.
              </p>
            ) : (
              <ul className="m-0 list-none p-0">
                {feed.map((g, i) => (
                  <li key={g.id} className={cn("flex items-center gap-3 py-3", i > 0 && "border-t border-(--ap-line-2)")}>
                    <span className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-(--ap-green-soft)">
                      <Icon.trend size={16} width={2.4} color="var(--ap-green)" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold">{g.apportName || g.libelle}</div>
                      <div className="text-[12.5px] text-(--ap-muted)">
                        {frDate(g.createdAt)}
                        {g.periode ? ` · ${g.periode}` : ""}
                      </div>
                    </div>
                    <span className="text-[15px] font-extrabold text-(--ap-green)">+{credits(g.montant)}</span>
                  </li>
                ))}
              </ul>
            )}
            <Link to="/apporteur/credits" className="mt-1.5 inline-block text-[13.5px] font-bold">
              Voir tout l'historique
            </Link>
          </div>
          <GiftPromo on={giftOn} balance={balance} variant="dashboard" />
        </div>
      </div>

      <OpportunitesCard />
    </>
  )
}
