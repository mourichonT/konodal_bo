import { useCallback, useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import { ArrowLeft, FolderInput, Mail, Paperclip, RefreshCw, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Avatar, Pill } from "@/components/agency/agencyUi"
import { formatFullDate, formatListDate } from "@/components/messages/mailStatus"
import { emailInitials } from "@/lib/licences"
import {
  lireBoite,
  listerBoite,
  rangerMail,
  separerCitation,
  tailleFichier,
  texteErreur,
  type BoiteSyndic,
  type DossierBoite,
  type MailDirect,
  type MailDirectLu,
} from "@/lib/boiteMail"
import { cn, PRIMARY_CTA_CLASS } from "@/lib/utils"
import type { Residence } from "@/types/residence"

const SELECT_CLASS =
  "h-8 rounded-[10px] border border-input bg-white px-2 text-[12.5px] font-semibold outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"

function nomContact(c: { nom: string; email: string }): string {
  return c.nom || c.email || "(inconnu)"
}

// « Tous les mails » de la page Messages (boîte reliée) : toute la boîte, lue
// en direct sur le serveur de mail à chaque demande (syndic_boite_lister,
// syndic_boite_lire), sans rien garder ni rien marquer comme lu. Pour
// retrouver un mail qui n'est pas remonté et le ranger dans une résidence
// (syndic_boite_ranger) : il est alors gardé, et les prochains mails de ce
// correspondant y sont rangés d'eux-mêmes. Deux colonnes de la page : liste
// et lecture.
export function BoiteEnDirect({
  geranceId,
  boites,
  residences,
  onOuvrir,
}: {
  geranceId: string
  boites: BoiteSyndic[]
  residences: Residence[]
  // Mail déjà gardé : l'ouvrir dans sa conversation (clé de la page).
  onOuvrir: (mailKey: string) => void
}) {
  const [boiteId, setBoiteId] = useState(boites.find((b) => !b.bloquee)?.id ?? boites[0]?.id ?? "")
  const [dossier, setDossier] = useState<DossierBoite>("recus")
  const [saisie, setSaisie] = useState("")
  const [recherche, setRecherche] = useState("")
  const [mails, setMails] = useState<MailDirect[]>([])
  const [suite, setSuite] = useState<number | null>(null)
  const [chargement, setChargement] = useState(false)
  const [erreur, setErreur] = useState("")
  const [choisi, setChoisi] = useState<number | null>(null)
  const [lu, setLu] = useState<MailDirectLu | null>(null)
  const [lecture, setLecture] = useState(false)
  const boite = boites.find((b) => b.id === boiteId)

  const charger = useCallback(
    async (avant: number | null) => {
      if (!boiteId) return
      setChargement(true)
      setErreur("")
      try {
        const page = await listerBoite(geranceId, boiteId, dossier, { avant, recherche })
        setMails((prev) => (avant ? [...prev, ...page.mails] : page.mails))
        setSuite(page.suite)
      } catch (err) {
        setErreur(texteErreur(err))
      } finally {
        setChargement(false)
      }
    },
    [geranceId, boiteId, dossier, recherche]
  )

  useEffect(() => {
    setMails([])
    setSuite(null)
    setChoisi(null)
    setLu(null)
    void charger(null)
  }, [charger])

  async function ouvrir(mail: MailDirect) {
    setChoisi(mail.uid)
    setLu(null)
    setLecture(true)
    try {
      setLu(await lireBoite(geranceId, boiteId, dossier, mail.uid))
    } catch (err) {
      toast.error(texteErreur(err))
      setChoisi(null)
    } finally {
      setLecture(false)
    }
  }

  return (
    <>
      <section
        className={cn(
          "flex min-h-0 flex-col border-b border-[oklch(95%_0.003_100)] lg:border-r lg:border-b-0",
          choisi !== null && "hidden lg:flex"
        )}
      >
        <div className="flex flex-col gap-2.5 border-b border-[oklch(95%_0.003_100)] p-3">
          <div className="flex flex-wrap items-center gap-2">
            {boites.length > 1 ? (
              <select
                aria-label="Boîte"
                value={boiteId}
                onChange={(e) => setBoiteId(e.target.value)}
                className={cn(SELECT_CLASS, "min-w-0 flex-1")}
              >
                {boites.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.adresse}
                  </option>
                ))}
              </select>
            ) : (
              <span className="min-w-0 flex-1 truncate text-[13px] font-bold">{boite?.adresse}</span>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Recharger"
              title="Recharger"
              disabled={chargement}
              onClick={() => void charger(null)}
            >
              <RefreshCw className={cn(chargement && "animate-spin")} />
            </Button>
          </div>
          <div role="tablist" className="flex gap-1 rounded-2xl bg-[oklch(93%_0.005_100)] p-1">
            {(
              [
                { key: "recus", label: "Reçus" },
                { key: "envoyes", label: "Envoyés" },
              ] as const
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={dossier === t.key}
                onClick={() => setDossier(t.key)}
                className={cn(
                  "flex-1 rounded-xl px-3 py-1.5 text-[13px] font-semibold",
                  dossier === t.key
                    ? "bg-[oklch(45%_0.1_155)] font-bold text-white"
                    : "text-[oklch(35%_0.01_150)] hover:bg-white/60"
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
          <form
            className="relative"
            onSubmit={(e) => {
              e.preventDefault()
              const texte = saisie.trim()
              if (texte && texte.length < 2) return
              setRecherche(texte)
            }}
          >
            <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={saisie}
              onChange={(e) => {
                setSaisie(e.target.value)
                if (!e.target.value.trim() && recherche) setRecherche("")
              }}
              placeholder="Chercher dans la boîte (Entrée)…"
              aria-label="Chercher dans la boîte"
              className="h-8 w-full rounded-[10px] border border-input bg-white pr-2 pl-8 text-[12.5px] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </form>
          <p className="m-0 text-[11.5px] leading-snug text-muted-foreground">
            Toute la boîte, lue en direct : rien n'est gardé ni marqué comme lu. Rangez un mail dans une résidence pour
            le retrouver dans Messages.
          </p>
        </div>
        <div className="max-h-[70vh] min-h-0 flex-1 overflow-y-auto lg:max-h-none">
          {erreur ? (
            <p className="m-3 rounded-[12px] border border-[oklch(88%_0.06_25)] bg-[oklch(97.5%_0.015_25)] p-3 text-[12.5px] text-[oklch(42%_0.15_27)]">
              {erreur}
            </p>
          ) : mails.length === 0 ? (
            <p className="m-0 px-4 py-6 text-center text-sm text-muted-foreground">
              {chargement ? "Lecture de la boîte…" : recherche ? "Aucun mail ne correspond." : "Aucun mail."}
            </p>
          ) : (
            <ul className="m-0 flex list-none flex-col p-0">
              {mails.map((m) => {
                const qui = m.dossier === "envoyes" ? `À ${m.a.map(nomContact).join(", ")}` : nomContact(m.de)
                return (
                  <li key={`${m.dossier}/${m.uid}`}>
                    <button
                      type="button"
                      onClick={() => void ouvrir(m)}
                      className={cn(
                        "flex w-full gap-3 border-b border-l-[3px] border-b-[oklch(95%_0.004_100)] border-l-transparent px-3 py-2.5 text-left hover:bg-[oklch(97.5%_0.004_100)]",
                        choisi === m.uid &&
                          "border-l-[oklch(40%_0.08_155)] bg-[oklch(96%_0.025_155)] hover:bg-[oklch(96%_0.025_155)]"
                      )}
                    >
                      <Avatar initials={emailInitials(qui.replace(/\s+/g, "."))} className="size-8 text-[10.5px]" />
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="flex items-baseline gap-2">
                          <span
                            className={cn(
                              "min-w-0 flex-1 truncate text-[13px] text-[oklch(22%_0.01_150)]",
                              m.lu ? "font-semibold" : "font-extrabold"
                            )}
                          >
                            {qui}
                          </span>
                          <span className="shrink-0 text-[11.5px] text-muted-foreground">{formatListDate(m.date)}</span>
                        </span>
                        <span className="flex items-center gap-1.5">
                          <span className="min-w-0 flex-1 truncate text-[12.5px] text-muted-foreground">
                            {m.objet || "(sans objet)"}
                          </span>
                          {m.pieces && <Paperclip className="size-3.5 shrink-0 text-muted-foreground" />}
                          {m.mailId && (
                            <Pill tone="green" className="px-2 text-[10.5px]">
                              Rangé
                            </Pill>
                          )}
                        </span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          {suite !== null && !erreur && (
            <div className="p-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full"
                disabled={chargement}
                onClick={() => void charger(suite)}
              >
                {chargement ? "Lecture…" : "Mails plus anciens"}
              </Button>
            </div>
          )}
        </div>
      </section>

      <section className={cn("min-h-0 overflow-y-auto p-5 lg:pb-24", choisi === null && "hidden lg:block")}>
        {choisi === null ? (
          <div className="flex h-full min-h-[240px] flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
            <Mail className="size-8 stroke-[1.5]" />
            Sélectionnez un mail pour le lire.
          </div>
        ) : lecture || !lu ? (
          <p className="text-sm text-muted-foreground">Lecture du mail…</p>
        ) : (
          <MailDirectLecture
            key={`${lu.dossier}/${lu.uid}`}
            mail={lu}
            geranceId={geranceId}
            boiteId={boiteId}
            residences={residences}
            onRetour={() => setChoisi(null)}
            onOuvrir={onOuvrir}
            onRange={(mailId) => {
              setLu((prev) => (prev ? { ...prev, mailId } : prev))
              setMails((prev) => prev.map((m) => (m.uid === lu.uid ? { ...m, mailId } : m)))
            }}
          />
        )}
      </section>
    </>
  )
}

function MailDirectLecture({
  mail,
  geranceId,
  boiteId,
  residences,
  onRetour,
  onOuvrir,
  onRange,
}: {
  mail: MailDirectLu
  geranceId: string
  boiteId: string
  residences: Residence[]
  onRetour: () => void
  onOuvrir: (mailKey: string) => void
  onRange: (mailId: string) => void
}) {
  const [residenceId, setResidenceId] = useState("")
  const [retenir, setRetenir] = useState(true)
  const [rangement, setRangement] = useState(false)
  const { ecrit, cite } = separerCitation(mail.texte)
  const triees = useMemo(
    () => [...residences].sort((a, b) => a.name.localeCompare(b.name, "fr", { numeric: true })),
    [residences]
  )
  const correspondant = mail.dossier === "envoyes" ? mail.a[0] : mail.de

  async function ranger() {
    setRangement(true)
    try {
      const r = await rangerMail(geranceId, boiteId, mail.dossier, mail.uid, residenceId, retenir)
      toast.success(
        `Mail rangé dans ${r.residenceNom || "Autres mails"}` +
          (r.adresseRetenue ? ` : les prochains mails de ${r.adresseRetenue} y seront rangés` : "")
      )
      onRange(r.mailId)
    } catch (err) {
      toast.error(texteErreur(err))
    } finally {
      setRangement(false)
    }
  }

  return (
    <article className="flex min-w-0 flex-col gap-4">
      <Button type="button" variant="ghost" size="sm" className="w-fit lg:hidden" onClick={onRetour}>
        <ArrowLeft />
        Retour à la liste
      </Button>
      <div className="flex flex-col gap-2 border-b border-[oklch(95%_0.003_100)] pb-4">
        <h2 className="p-0 font-sans text-[18px] font-extrabold text-[oklch(22%_0.01_150)]">
          {mail.objet || "(sans objet)"}
        </h2>
        <dl className="m-0 grid grid-cols-[32px_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-[12px]">
          {[
            { label: "De", valeur: mail.de.nom ? `${mail.de.nom} <${mail.de.email}>` : mail.de.email },
            { label: "À", valeur: mail.a.map((c) => c.email).join(", ") },
            { label: "Cc", valeur: mail.cc.map((c) => c.email).join(", ") },
          ]
            .filter((l) => l.valeur)
            .map((l) => (
              <div key={l.label} className="contents">
                <dt className="text-muted-foreground">{l.label}</dt>
                <dd className="m-0 truncate">{l.valeur}</dd>
              </div>
            ))}
        </dl>
        <span className="text-[12px] text-muted-foreground">{formatFullDate(mail.date)}</span>
      </div>
      {mail.avertissement && (
        <p className="m-0 rounded-[12px] bg-[oklch(97.5%_0.03_85)] p-3 text-[12.5px] text-[oklch(40%_0.1_65)]">
          {mail.avertissement}
        </p>
      )}
      <p className="m-0 text-[14px] leading-relaxed whitespace-pre-wrap text-[oklch(22%_0.01_150)]">
        {ecrit || (cite ? "" : "(message vide)")}
      </p>
      {cite && (
        <details className="text-[13px] text-muted-foreground">
          <summary className="cursor-pointer text-[12px] font-semibold text-[oklch(42%_0.08_155)]">
            Message précédent
          </summary>
          <p className="m-0 mt-2 border-l-2 border-[oklch(90%_0.01_150)] pl-3 whitespace-pre-wrap">{cite}</p>
        </details>
      )}
      {mail.pieces.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {mail.pieces.map((p, i) => (
            <span
              key={`${i}-${p.nom}`}
              className="flex items-center gap-2 rounded-[10px] border border-[oklch(92%_0.004_100)] px-2.5 py-1.5 text-[12.5px]"
            >
              <Paperclip className="size-3.5 text-muted-foreground" />
              {p.nom}
              <span className="text-muted-foreground">{tailleFichier(p.taille)}</span>
            </span>
          ))}
          <span className="self-center text-[11.5px] text-muted-foreground">
            Pièces jointes téléchargeables une fois le mail rangé.
          </span>
        </div>
      )}

      <section className="flex flex-col gap-2.5 rounded-[16px] border border-[oklch(93%_0.004_100)] bg-[oklch(98.5%_0.003_100)] p-4">
        {mail.mailId && (
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone="green">Rangé dans Messages</Pill>
            <Button type="button" variant="outline" size="sm" onClick={() => onOuvrir(`boite:${mail.mailId}`)}>
              Ouvrir la conversation
            </Button>
          </div>
        )}
        <label htmlFor="ranger-residence" className="text-[13px] font-bold text-[oklch(22%_0.01_150)]">
          {mail.mailId ? "Ranger ailleurs" : "Ranger dans une résidence"}
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <select
            id="ranger-residence"
            value={residenceId}
            onChange={(e) => setResidenceId(e.target.value)}
            className={cn(SELECT_CLASS, "h-9 min-w-0 flex-1")}
          >
            <option value="">Autres mails (sans résidence)</option>
            {triees.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <Button
            type="button"
            disabled={rangement}
            className={cn(PRIMARY_CTA_CLASS, "h-9 rounded-[11px] font-bold")}
            onClick={() => void ranger()}
          >
            <FolderInput />
            {rangement ? "Rangement…" : "Ranger"}
          </Button>
        </div>
        {correspondant?.email && (
          <label className="flex items-center gap-2 text-[12.5px] text-[oklch(30%_0.01_150)]">
            <input type="checkbox" checked={retenir} onChange={(e) => setRetenir(e.target.checked)} />
            Ranger aussi les prochains mails de {correspondant.email}
          </label>
        )}
      </section>
    </article>
  )
}
