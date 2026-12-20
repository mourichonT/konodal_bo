import { useState } from "react"
import { Navigate } from "react-router-dom"
import { toast } from "sonner"
import { useApporteurSpace } from "@/components/apporteur/ApporteurSpace"
import { BackLink, BTN_OUTLINE, BTN_PRIMARY, CARD, credits, H2, Icon, KWatermark, Loading, Numbered } from "@/components/apporteur/ui"
import { useAuth } from "@/lib/auth-context"
import {
  CARTE_CATEGORIES,
  CARTE_MONTANTS,
  demanderCarte,
  frDate,
  type CarteCadeau,
  type CarteCategorie,
  type CarteStatut,
} from "@/lib/apporteurs"
import { cn } from "@/lib/utils"

// Écran F : choisir une carte cadeau et un montant, échanger, recevoir la
// carte par mail avec son code.
export default function ApporteurEchangePage() {
  const { user } = useAuth()
  const { apporteur, contratOk, loading, cartes, giftOn } = useApporteurSpace()
  const balance = apporteur?.credits.solde ?? 0
  const [categorie, setCategorie] = useState<CarteCategorie>("multi")
  const [picked, setPicked] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState<{ label: string; montant: number; statut: CarteStatut } | null>(null)

  if (loading) return <Loading />
  if (!contratOk) return <Navigate to="/apporteur" replace />

  const affordable = CARTE_MONTANTS.filter((v) => v <= balance)
  // Par défaut (maquette) : 100 €, ou le plus grand montant possible.
  const montant = picked ?? (affordable.includes(100) ? 100 : (affordable[affordable.length - 1] ?? 20))
  const label = CARTE_CATEGORIES.find((c) => c.id === categorie)?.label ?? ""
  const canExchange = giftOn && montant <= balance

  async function handleExchange() {
    setSaving(true)
    try {
      const res = await demanderCarte(categorie, montant)
      setDone({ label, montant, statut: res.statut })
      setPicked(null)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <BackLink to="/apporteur/credits">Mes crédits</BackLink>
      <div className="-mt-1 flex flex-wrap items-center gap-4">
        <h1 className="m-0 flex-1 text-[30px] font-extrabold tracking-[-0.02em]">Échanger mes crédits</h1>
        <span className="flex h-9 items-center gap-2 rounded-[18px] bg-(--ap-green-soft) px-3.5 text-sm font-extrabold text-(--ap-green-ink)">
          <Icon.coins size={16} />
          {credits(balance)} crédits disponibles
        </span>
      </div>

      {!giftOn ? (
        <div className={cn(CARD, "flex items-center gap-4 p-6")}>
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-(--ap-amber-bg)">
            <Icon.gift size={22} color="var(--ap-amber)" />
          </span>
          <p className="m-0 text-sm text-(--ap-text)">
            L'échange de crédits contre des cartes cadeaux arrive bientôt. Vos crédits restent acquis d'ici là.
          </p>
        </div>
      ) : done ? (
        <div
          role="status"
          className={cn(CARD, "flex flex-col items-center gap-3 p-10 text-center")}
        >
          <span className="flex size-16 items-center justify-center rounded-full bg-(--ap-green-soft)">
            <Icon.check size={30} width={2.6} color="var(--ap-green)" />
          </span>
          <h2 className="m-0 text-[22px] font-extrabold">C'est fait !</h2>
          <p className="m-0 max-w-[460px] text-[15px] leading-[1.55] text-(--ap-text)">
            {done.statut === "envoyee" ? (
              <>
                Votre carte cadeau <strong>{done.label}</strong> de <strong>{done.montant} €</strong> vient d'être envoyée
                à {user?.email}. Vous la retrouvez aussi ci-dessous.
              </>
            ) : (
              <>
                Votre carte cadeau <strong>{done.label}</strong> de <strong>{done.montant} €</strong> est commandée : elle
                vous sera envoyée à {user?.email} avec son code. Vous la retrouverez aussi ci-dessous.
              </>
            )}
          </p>
          <button type="button" onClick={() => setDone(null)} className={cn(BTN_OUTLINE, "mt-1.5 px-[18px]")}>
            Faire un autre échange
          </button>
        </div>
      ) : (
        <div className="flex flex-col items-start gap-6 lg:flex-row">
          <div className="flex w-full min-w-0 flex-1 flex-col gap-5">
            <div className={cn(CARD, "flex flex-col gap-3.5 px-6 py-[22px]")}>
              <h2 className="m-0">
                <Numbered n={1}>Choisissez une carte cadeau</Numbered>
              </h2>
              <div role="group" aria-label="Cartes cadeaux" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {CARTE_CATEGORIES.map((c) => {
                  const on = c.id === categorie
                  const I = Icon[c.id]
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => setCategorie(c.id)}
                      className="flex items-center gap-3 rounded-2xl border-[1.5px] p-4 text-left"
                      style={{
                        background: on ? "var(--ap-green-row)" : "white",
                        borderColor: on ? "var(--ap-accent)" : "var(--ap-border)",
                      }}
                    >
                      <span
                        className="flex size-11 shrink-0 items-center justify-center rounded-xl"
                        style={{ background: on ? "var(--ap-green)" : "var(--ap-amber-bg)" }}
                      >
                        <I size={22} color={on ? "white" : "var(--ap-amber)"} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[14.5px] font-bold">{c.label}</span>
                        <span className="mt-px block text-[12.5px] text-(--ap-muted)">{c.sub}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div className={cn(CARD, "flex flex-col gap-3.5 px-6 py-[22px]")}>
              <h2 className="m-0">
                <Numbered n={2}>Choisissez le montant</Numbered>
              </h2>
              <div role="group" aria-label="Montant" className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                {CARTE_MONTANTS.map((v) => {
                  const on = v === montant
                  const tooMuch = v > balance
                  return (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={on}
                      disabled={tooMuch}
                      onClick={() => setPicked(v)}
                      className="flex flex-col items-center gap-0.5 rounded-[14px] border-[1.5px] px-2 py-3.5"
                      style={{
                        background: on ? "var(--ap-green-soft)" : tooMuch ? "oklch(97% 0.003 100)" : "white",
                        borderColor: on ? "var(--ap-accent)" : "var(--ap-border)",
                        color: on ? "var(--ap-green-ink)" : tooMuch ? "oklch(55% 0.01 150)" : "var(--ap-ink)",
                        cursor: tooMuch ? "not-allowed" : "pointer",
                      }}
                    >
                      <span className="text-[22px] font-extrabold">{v.toLocaleString("fr-FR")} €</span>
                      <span className="text-xs font-semibold">{tooMuch ? "Solde insuffisant" : `${v} crédits`}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          <div className={cn(CARD, "w-full shrink-0 overflow-hidden lg:w-[380px]")}>
            <div className="ap-gradient relative overflow-hidden p-[22px]">
              <KWatermark className="right-[-40px] bottom-[-50px] w-40 opacity-[0.08]" />
              <span className="relative block text-[13px] font-bold text-(--ap-on-dark)">Carte cadeau</span>
              <span className="relative mt-0.5 block text-[19px] font-extrabold">{label}</span>
              <span className="relative mt-2.5 block text-[40px] font-extrabold tracking-[-0.03em]">{montant} €</span>
            </div>
            <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-3 gap-y-2.5 px-[22px] py-[18px] text-sm">
              <dt className="text-(--ap-sub)">Crédits utilisés</dt>
              <dd className="m-0 text-right font-extrabold">{montant}</dd>
              <dt className="text-(--ap-sub)">Solde après l'échange</dt>
              <dd className="m-0 text-right font-extrabold">{credits(Math.max(0, balance - montant))} crédits</dd>
              <dt className="text-(--ap-sub)">Envoyée à</dt>
              <dd className="m-0 truncate text-right font-bold">{user?.email}</dd>
            </dl>
            <div className="flex flex-col gap-2.5 px-[22px] pb-[22px]">
              <button
                type="button"
                onClick={handleExchange}
                disabled={!canExchange || saving}
                className={cn(BTN_PRIMARY, "h-[46px] text-[14.5px]")}
              >
                <Icon.gift size={17} />
                Échanger {montant} crédits
              </button>
              <span className="text-center text-[12.5px] leading-[1.45] text-(--ap-muted)">
                {balance < CARTE_MONTANTS[0]
                  ? `Il vous faut au moins ${CARTE_MONTANTS[0]} crédits pour une carte.`
                  : "La carte arrive par mail avec son code. Un échange ne peut pas être annulé."}
              </span>
            </div>
          </div>
        </div>
      )}

      <div className={cn(CARD, "overflow-hidden")}>
        <div className="px-6 pt-5 pb-3">
          <h2 className={H2}>Mes cartes cadeaux</h2>
        </div>
        <ul className="m-0 list-none p-0">
          {cartes.map((k) => (
            <CarteRow key={k.id} carte={k} />
          ))}
          {cartes.length === 0 && (
            <li className="border-t border-(--ap-line-2) px-6 py-4 text-sm text-(--ap-muted)">
              Vos cartes cadeaux s'afficheront ici.
            </li>
          )}
        </ul>
      </div>
    </>
  )
}

function CarteRow({ carte: k }: { carte: CarteCadeau }) {
  const [visible, setVisible] = useState(false)
  const code = k.livraison?.code ?? ""
  const masked = code ? `•••• •••• ${code.replace(/[^A-Za-z0-9]/g, "").slice(-4)}` : ""
  const sub =
    k.statut === "envoyee"
      ? `Échangée le ${frDate(k.createdAt)} · envoyée par mail`
      : k.statut === "a_envoyer"
        ? `Échangée le ${frDate(k.createdAt)} · en préparation, vous la recevrez par mail`
        : `Annulée, ${k.montant} crédits rendus${k.annulation?.motif ? ` · ${k.annulation.motif}` : ""}`

  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      toast.success("Code copié")
    } catch {
      toast.error("Copie impossible : sélectionnez le code à la main.")
    }
  }

  return (
    <li className="flex flex-wrap items-center gap-3.5 border-t border-(--ap-line-2) px-6 py-3.5">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-(--ap-amber-bg)">
        <Icon.gift size={20} color="var(--ap-amber)" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14.5px] font-bold">
          {k.label} · {k.montant} €
        </span>
        <span className="block text-[12.5px] text-(--ap-muted)">{sub}</span>
        {visible && k.livraison?.pin && (
          <span className="block text-[12.5px] text-(--ap-muted)">
            PIN <span className="font-mono text-(--ap-ink)">{k.livraison.pin}</span>
          </span>
        )}
      </span>
      {k.statut === "envoyee" && code && (
        <span className="font-mono text-[13.5px] tracking-[0.08em] text-(--ap-text)">{visible ? code : masked}</span>
      )}
      {k.statut === "envoyee" && (code || k.livraison?.lien) && (
        <span className="flex gap-2">
          {visible && code && (
            <button
              type="button"
              onClick={copy}
              aria-label="Copier le code"
              className="flex h-[34px] items-center rounded-[10px] border border-(--ap-border) px-2.5 text-(--ap-text-2)"
            >
              <Icon.copy size={15} />
            </button>
          )}
          {visible && k.livraison?.lien && (
            <a
              href={k.livraison.lien}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-[34px] items-center rounded-[10px] border border-(--ap-border) px-3 text-[13px] font-bold"
            >
              Ouvrir la carte
            </a>
          )}
          <button
            type="button"
            onClick={() => setVisible(!visible)}
            className="h-[34px] rounded-[10px] border border-(--ap-border) px-3 text-[13px] font-bold text-(--ap-text-2)"
          >
            {visible ? "Masquer" : "Voir le code"}
          </button>
        </span>
      )}
    </li>
  )
}
