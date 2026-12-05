import { useEffect, useState, type FormEvent } from "react"
import { toast } from "sonner"
import { CheckCircle2, FileText, Send, Users, XCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { writeToResident, type DevisAvis } from "@/lib/messages"
import {
  decideProDevis,
  giveProBonAPayer,
  openProDevisPdf,
  setProFactureStatut,
  todayParis,
  type ProDevis,
} from "@/lib/proAccounts"
import { euros } from "@/lib/sinistreProgress"
import { cn, PRIMARY_CTA_CLASS } from "@/lib/utils"
import { declarantBuilding, declarantName, type SinistreDeclarant } from "@/hooks/useSinistreDeclarants"

const dateTime = (d: Date) =>
  `${d.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" })} à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`

export const TEXTAREA_CLASS =
  "w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"

// Devis transmis par l'entreprise : lignes, totaux, accepter ou refuser,
// et « Envoyer au CS » (onShareCs) pour recueillir l'avis du conseil
// syndical.
export function DevisDialog({
  missionId,
  devis,
  onOpenChange,
  onShareCs,
  shareCsDisabledReason,
  avisCs = [],
}: {
  missionId: string
  devis: ProDevis | null
  onOpenChange: (open: boolean) => void
  onShareCs?: () => void
  shareCsDisabledReason?: string | null
  // Avis des membres du CS à qui ce devis a été transmis, avec leur nom.
  avisCs?: (DevisAvis & { name: string })[]
}) {
  const [refusing, setRefusing] = useState(false)
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setRefusing(false)
    setReason("")
  }, [devis?.id])

  async function openPdf() {
    if (!devis) return
    try {
      await openProDevisPdf(missionId, devis.id)
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  async function decide(accept: boolean) {
    if (!devis) return
    if (!accept && !reason.trim()) {
      toast.error("Indiquez le motif du refus")
      return
    }
    setBusy(true)
    try {
      await decideProDevis(missionId, devis.id, accept, reason.trim())
      toast.success(accept ? "Devis accepté" : "Devis refusé")
      onOpenChange(false)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={!!devis} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        {devis && (
          <div className="flex max-h-[calc(100vh-3rem)] min-w-0 flex-col gap-4">
            <DialogHeader className="pb-4">
              <DialogTitle>
                Devis {devis.numero} · {euros(devis.totalTTC)} TTC
              </DialogTitle>
            </DialogHeader>
            <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto pr-4 pl-[5px] text-sm">
              {devis.objet && <p className="font-medium">{devis.objet}</p>}
              {devis.importe && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/30 px-3 py-2.5">
                  <span className="text-muted-foreground">
                    Devis fait dans le logiciel de l'entreprise : le PDF fait foi
                    {devis.lignes.length > 0 ? ", les lignes ci-dessous en sont relevées." : "."}
                  </span>
                  <Button variant="outline" size="sm" onClick={openPdf}>
                    <FileText />
                    Ouvrir le PDF
                  </Button>
                </div>
              )}
              {devis.lignes.length > 0 && (
                <table className="w-full text-left">
                  <thead className="text-xs text-muted-foreground">
                    <tr className="border-b">
                      <th className="py-1.5 font-medium">Désignation</th>
                      <th className="py-1.5 text-right font-medium">Qté</th>
                      <th className="py-1.5 text-right font-medium">PU HT</th>
                      <th className="py-1.5 text-right font-medium">TVA</th>
                      <th className="py-1.5 text-right font-medium">Total HT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {devis.lignes.map((l, i) => (
                      <tr key={i} className="border-b last:border-0">
                        <td className="py-1.5 pr-2">{l.designation}</td>
                        <td className="py-1.5 text-right whitespace-nowrap">
                          {quantity(l.qte)} {l.unite}
                        </td>
                        <td className="py-1.5 text-right whitespace-nowrap">{euros(l.puHT)}</td>
                        <td className="py-1.5 text-right whitespace-nowrap">{String(l.tva).replace(".", ",")} %</td>
                        <td className="py-1.5 text-right whitespace-nowrap">{euros(l.totalHT)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <div className="flex flex-col items-end gap-0.5">
                <span>Total HT {euros(devis.totalHT)}</span>
                {Object.entries(devis.tva).map(([rate, amount]) => (
                  <span key={rate} className="text-muted-foreground">
                    TVA {rate.replace(".", ",")} % {euros(amount)}
                  </span>
                ))}
                <span className="font-semibold">Total TTC {euros(devis.totalTTC)}</span>
              </div>
              {avisCs.length > 0 && (
                <div className="flex flex-col gap-2 rounded-xl border px-3 py-2.5">
                  <span className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                    Avis du conseil syndical
                  </span>
                  <ul className="flex flex-col gap-2">
                    {avisCs.map((a) => (
                      <li key={a.uid} className="flex flex-col gap-0.5">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{a.name}</span>
                          <span
                            className={cn(
                              "rounded-md px-1.5 py-0.5 text-[11px] font-semibold",
                              a.avis === "favorable"
                                ? "bg-emerald-100 text-emerald-800"
                                : a.avis === "defavorable"
                                  ? "bg-red-100 text-red-800"
                                  : "bg-muted text-muted-foreground"
                            )}
                          >
                            {a.avis === "favorable" ? "Favorable" : a.avis === "defavorable" ? "Défavorable" : "En attente"}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {a.answeredAt
                              ? `le ${dateTime(a.answeredAt)}`
                              : a.sentAt
                                ? `transmis le ${dateTime(a.sentAt)}`
                                : ""}
                          </span>
                        </span>
                        {a.comment && <span className="whitespace-pre-line text-muted-foreground">« {a.comment} »</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {devis.statut === "refuse" && devis.refusalReason && (
                <p className="text-muted-foreground">Refusé : {devis.refusalReason}</p>
              )}
              {refusing && (
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="devis-refus">Motif du refus (envoyé à l'entreprise)</Label>
                  <textarea
                    id="devis-refus"
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className={TEXTAREA_CLASS}
                  />
                </div>
              )}
            </div>
            {(devis.statut === "envoye" || onShareCs) && (
              <DialogFooter>
                {onShareCs && !refusing && (
                  <Button
                    variant="outline"
                    className="sm:mr-auto"
                    disabled={busy || !!shareCsDisabledReason}
                    title={shareCsDisabledReason ?? "Demander l'avis des membres du conseil syndical"}
                    onClick={onShareCs}
                  >
                    <Users />
                    Transmettre au CS
                  </Button>
                )}
                {devis.statut !== "envoye" ? null : refusing ? (
                  <>
                    <Button variant="outline" disabled={busy} onClick={() => setRefusing(false)}>
                      Retour
                    </Button>
                    <Button variant="destructive" disabled={busy || !reason.trim()} onClick={() => decide(false)}>
                      <XCircle />
                      Refuser le devis
                    </Button>
                  </>
                ) : (
                  <>
                    <Button variant="outline" disabled={busy} onClick={() => setRefusing(true)}>
                      Refuser
                    </Button>
                    <Button className={PRIMARY_CTA_CLASS} disabled={busy} onClick={() => decide(true)}>
                      <CheckCircle2 />
                      Accepter le devis
                    </Button>
                  </>
                )}
              </DialogFooter>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

// « Marquer payée » : date du règlement (aujourd'hui par défaut). Le serveur
// refuse une date future ou antérieure à la facture, avec son motif.
export function PaymentDialog({
  missionId,
  factureNumero,
  open,
  onOpenChange,
}: {
  missionId: string
  factureNumero: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [date, setDate] = useState(todayParis())
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) setDate(todayParis())
  }, [open])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      await setProFactureStatut(missionId, "payee", date)
      toast.success("Règlement enregistré")
      onOpenChange(false)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="flex max-h-[calc(100vh-3rem)] min-w-0 flex-col gap-4">
          <DialogHeader className="pb-4">
            <DialogTitle>Règlement de la facture {factureNumero}</DialogTitle>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-x-hidden overflow-y-auto pr-4 pl-[5px]">
            <Label htmlFor="paid-on">Réglée le</Label>
            <Input
              id="paid-on"
              type="date"
              value={date}
              max={todayParis()}
              required
              onChange={(e) => setDate(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              L'entreprise est prévenue et peut corriger la date si l'encaissement diffère.
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
              Annuler
            </Button>
            <Button type="submit" className={PRIMARY_CTA_CLASS} disabled={busy || !date}>
              Enregistrer le règlement
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const MAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/

// « Donner le bon à payer » : le gestionnaire valide la facture ; elle part
// par mail, PDF joint, au service comptable de l'agence, qui la règle dans
// son logiciel (Konodal ne paie rien). Sans adresse sur l'agence
// (comptabiliteMail null), elle est demandée ici et enregistrée par le
// serveur pour les factures suivantes.
export function BonAPayerDialog({
  missionId,
  factureNumero,
  factureTTC,
  entreprise,
  comptabiliteMail,
  open,
  onOpenChange,
}: {
  missionId: string
  factureNumero: string
  factureTTC: number | null | undefined
  entreprise: string
  comptabiliteMail: string | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const [mail, setMail] = useState("")
  const [busy, setBusy] = useState(false)
  const typed = mail.trim()

  useEffect(() => {
    if (open) setMail("")
  }, [open])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!comptabiliteMail && !MAIL_RE.test(typed)) {
      toast.error("Adresse mail du service comptable invalide")
      return
    }
    setBusy(true)
    try {
      const result = await giveProBonAPayer(missionId, comptabiliteMail ? undefined : typed)
      toast.success(`Bon à payer donné : facture envoyée à ${result.comptabilite}`)
      onOpenChange(false)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="flex max-h-[calc(100vh-3rem)] min-w-0 flex-col gap-4">
          <DialogHeader className="pb-4">
            <DialogTitle>Bon à payer de la facture {factureNumero}</DialogTitle>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-x-hidden overflow-y-auto pr-4 pl-[5px] text-sm">
            <p className="m-0">
              Vous validez la facture <strong>{factureNumero}</strong> de {entreprise}
              {factureTTC != null ? ` (${euros(factureTTC)} TTC)` : ""} : les travaux sont faits et le montant est
              correct.
            </p>
            {comptabiliteMail ? (
              <div className="flex items-start gap-2.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2.5 text-sky-900">
                <Send className="mt-0.5 size-4 shrink-0" />
                <p className="m-0">
                  La facture part par mail, PDF joint, au service comptable : <strong>{comptabiliteMail}</strong>.
                  <span className="block text-xs text-sky-800/80">
                    Le compte agence peut la changer dans la fiche de l'agence (Informations de l'agence).
                  </span>
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="compta-mail">Adresse mail du service comptable</Label>
                <Input
                  id="compta-mail"
                  type="email"
                  required
                  autoFocus
                  placeholder="comptabilite@cabinet.fr"
                  value={mail}
                  onChange={(e) => setMail(e.target.value)}
                />
                <p className="m-0 text-xs text-muted-foreground">
                  La facture y part par mail, PDF joint. L'adresse est enregistrée sur la fiche de l'agence pour les
                  prochaines factures.
                </p>
              </div>
            )}
            <p className="m-0 text-xs text-muted-foreground">
              Le règlement se fait hors de Konodal. L'entreprise voit « Bon à payer » dans Konodal Pro.
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
              Annuler
            </Button>
            <Button type="submit" className={PRIMARY_CTA_CLASS} disabled={busy || (!comptabiliteMail && !typed)}>
              <CheckCircle2 />
              {busy ? "Envoi…" : "Donner le bon à payer"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

// « Écrire » / « Prévenir le résident » : message dans l'app (onglet « Mon
// syndic », write_to_resident) pour le propriétaire du lot, écrit par le
// syndic de la résidence ; un locataire n'a pas cet onglet, et un autre
// compte (superAdmin) ne peut pas écrire au nom du syndic : son adresse mail.
export function WriteToDeclarantDialog({
  residenceId,
  declarant,
  canWriteInApp,
  open,
  onOpenChange,
  defaultTopic,
  defaultText,
}: {
  residenceId: string
  declarant: SinistreDeclarant | null
  canWriteInApp: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultTopic: string
  defaultText: string
}) {
  const [topic, setTopic] = useState(defaultTopic)
  const [text, setText] = useState(defaultText)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setTopic(defaultTopic)
    setText(defaultText)
  }, [open, defaultTopic, defaultText])

  const name = declarantName(declarant ?? undefined) || "le résident"
  const email = declarant?.user?.email ?? ""
  const isOwner = (declarant?.lot?.statutResident ?? "").toLowerCase().startsWith("propri")
  const inApp = isOwner && canWriteInApp

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!declarant?.user || !topic.trim() || !text.trim()) return
    if (!inApp || !declarant.lot) {
      window.location.href = `mailto:${email}?subject=${encodeURIComponent(topic.trim())}&body=${encodeURIComponent(text.trim())}`
      onOpenChange(false)
      return
    }
    setBusy(true)
    try {
      const result = await writeToResident({
        residenceId,
        lotId: declarant.lot.id,
        residentUid: declarant.user.uid,
        topic: topic.trim(),
        text: text.trim(),
      })
      toast.success(
        result.copied ? `Message envoyé à ${name} (copie à ${result.copyTo})` : `Message envoyé à ${name}`
      )
      onOpenChange(false)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <form onSubmit={submit} className="flex max-h-[calc(100vh-3rem)] min-w-0 flex-col gap-4">
          <DialogHeader className="pb-4">
            <DialogTitle>Écrire à {name}</DialogTitle>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto pr-4 pl-[5px]">
            <p className="text-xs text-muted-foreground">
              {inApp
                ? "Le message arrive dans l'app du résident (onglet « Mon syndic »), qui peut y répondre. Copie à votre adresse."
                : !email
                  ? "Ce résident n'a pas d'adresse mail connue."
                  : isOwner
                    ? `Seul le syndic de la résidence écrit dans l'app : le message s'ouvre dans votre messagerie, adressé à ${email}.`
                    : `Locataire : le message s'ouvre dans votre messagerie, adressé à ${email}.`}
            </p>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="write-topic">Objet</Label>
              <Input id="write-topic" value={topic} onChange={(e) => setTopic(e.target.value)} required />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="write-text">Message</Label>
              <textarea
                id="write-text"
                rows={6}
                value={text}
                onChange={(e) => setText(e.target.value)}
                className={TEXTAREA_CLASS}
                required
              />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
              Annuler
            </Button>
            <Button
              type="submit"
              className={PRIMARY_CTA_CLASS}
              disabled={busy || !topic.trim() || !text.trim() || (!inApp && !email)}
            >
              {inApp ? "Envoyer" : "Ouvrir dans la messagerie"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export type CsMember = { uid: string; declarant: SinistreDeclarant | undefined }

const TOPIC_MAX = 120
const TEXT_MAX = 5000

// Propriétaire d'un lot de la résidence : seul cas où write_to_resident
// accepte d'écrire (onglet « Mon syndic » de l'app).
function csMemberBlocker(m: CsMember): string | null {
  const d = m.declarant
  if (!d) return "chargement…"
  if (!d.lot) return "aucun lot dans la résidence"
  if (!(d.lot.statutResident ?? "").toLowerCase().startsWith("propri")) return "locataire : pas d'onglet « Mon syndic »"
  return null
}

const quantity = (value: number) => value.toLocaleString("fr-FR", { maximumFractionDigits: 2 })

// Message prérempli : le devis recopié en texte (l'app l'affiche en texte
// brut), sans dépasser la limite de write_to_resident.
function csShareText(devis: ProDevis, entreprise: string, sinistreTitle: string, ticket: string): string {
  const answerBy = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toLocaleDateString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
  })
  const totals = [
    `Total HT : ${euros(devis.totalHT)}`,
    ...Object.entries(devis.tva).map(([rate, amount]) => `TVA ${rate.replace(".", ",")} % : ${euros(amount)}`),
    `Total TTC : ${euros(devis.totalTTC)}`,
  ].join(" · ")
  const head = [
    "Bonjour,",
    "",
    `${entreprise} nous a adressé le devis ${devis.numero} pour le sinistre « ${sinistreTitle} » (${ticket}).`,
    ...(devis.objet ? [`Objet : ${devis.objet}`] : []),
    "",
  ]
  const tail = [
    "",
    totals,
    ...(devis.validiteJours ? [`Devis valable ${devis.validiteJours} jours.`] : []),
    "",
    `Merci de me donner votre avis avant le ${answerBy} : boutons « Favorable » ou « Défavorable » sous ce message (commentaire facultatif), ou réponse à ce message.`,
    "",
    "Cordialement,",
  ]
  const lines = devis.lignes.map(
    (l) => `- ${l.designation} : ${quantity(l.qte)}${l.unite ? ` ${l.unite}` : ""} × ${euros(l.puHT)} HT`
  )
  // Devis très long : on coupe la liste des lignes plutôt que le message.
  for (let kept = lines.length; kept >= 0; kept--) {
    const shown =
      kept < lines.length ? [...lines.slice(0, kept), `- … et ${lines.length - kept} autre(s) ligne(s)`] : lines
    const text = [...head, ...shown, ...tail].join("\n")
    if (text.length <= TEXT_MAX) return text
  }
  return [...head, ...tail].join("\n").slice(0, TEXT_MAX)
}

// « Envoyer au CS » : le devis recopié dans un message du syndic
// (write_to_resident) à chaque membre du conseil syndical propriétaire. Il
// arrive dans l'onglet « Mon syndic » de son app, avec une notification ;
// ses réponses reviennent dans la page Messages et la boîte de l'agent.
export function CsShareDialog({
  residenceId,
  missionId,
  devis,
  entreprise,
  sinistreTitle,
  ticket,
  members,
  onOpenChange,
}: {
  residenceId: string
  missionId: string
  devis: ProDevis | null
  entreprise: string
  sinistreTitle: string
  ticket: string
  members: CsMember[]
  onOpenChange: (open: boolean) => void
}) {
  const [topic, setTopic] = useState("")
  const [text, setText] = useState("")
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const reachableKey = members
    .filter((m) => !csMemberBlocker(m))
    .map((m) => m.uid)
    .join(",")

  useEffect(() => {
    if (!devis) return
    setTopic(`Avis sur le devis ${devis.numero} – ${sinistreTitle}`.slice(0, TOPIC_MAX))
    setText(csShareText(devis, entreprise, sinistreTitle, ticket))
  }, [devis, entreprise, sinistreTitle, ticket])

  // Tous les membres joignables cochés à l'ouverture, et dès que leur lot
  // est connu.
  useEffect(() => {
    if (devis) setSelected(new Set(reachableKey.split(",").filter(Boolean)))
  }, [devis, reachableKey])

  const targets = members.filter((m) => selected.has(m.uid) && !csMemberBlocker(m))

  function toggle(uid: string) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(uid)) next.delete(uid)
      else next.add(uid)
      return next
    })
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!devis || !targets.length || !topic.trim() || !text.trim()) return
    setBusy(true)
    const results = await Promise.allSettled(
      targets.map((m) =>
        writeToResident({
          residenceId,
          lotId: m.declarant!.lot!.id,
          residentUid: m.uid,
          topic: topic.trim(),
          text: text.trim(),
          devisAvis: { missionId, devisId: devis.id },
        })
      )
    )
    setBusy(false)
    const sent = targets.filter((_, i) => results[i].status === "fulfilled")
    const failed = targets.flatMap((m, i) => {
      const r = results[i]
      return r.status === "rejected" ? [{ m, error: r.reason as Error }] : []
    })
    if (sent.length) {
      toast.success(
        `Devis transmis à ${sent.length} membre${sent.length > 1 ? "s" : ""} du CS. Leurs avis s'afficheront sur le devis.`
      )
    }
    if (failed.length) {
      toast.error(
        failed.map(({ m, error }) => `${declarantName(m.declarant) || "Membre du CS"} : ${error.message}`).join("\n")
      )
      setSelected(new Set(failed.map(({ m }) => m.uid)))
      return
    }
    onOpenChange(false)
  }

  return (
    <Dialog open={!!devis} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <form onSubmit={submit} className="flex max-h-[calc(100vh-3rem)] min-w-0 flex-col gap-4">
          <DialogHeader className="pb-4">
            <DialogTitle>Transmettre le devis {devis?.numero} au CS</DialogTitle>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto pr-4 pl-[5px] text-sm">
            <p className="text-xs text-muted-foreground">
              Chaque membre reçoit le message dans son app (onglet « Mon syndic »), avec une notification, et donne son
              avis avec les boutons Favorable / Défavorable. Les avis s'affichent sur le devis, avec une copie à votre
              adresse.
            </p>
            <div className="flex flex-col gap-1.5">
              <Label>Membres du conseil syndical</Label>
              <ul className="flex flex-col rounded-lg border">
                {members.map((m) => {
                  const blocker = csMemberBlocker(m)
                  const building = declarantBuilding(m.declarant)
                  const lot = [m.declarant?.refLot ? `Lot ${m.declarant.refLot}` : "", building ? `Bât. ${building}` : ""]
                    .filter(Boolean)
                    .join(" · ")
                  return (
                    <li key={m.uid} className="border-b last:border-0">
                      <label
                        className={cn(
                          "flex items-center gap-3 px-3 py-2",
                          blocker ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:bg-muted/40"
                        )}
                      >
                        <input
                          type="checkbox"
                          className="size-4 rounded border-input"
                          checked={!blocker && selected.has(m.uid)}
                          disabled={!!blocker || busy}
                          onChange={() => toggle(m.uid)}
                        />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="font-medium">{declarantName(m.declarant) || "Membre du CS"}</span>
                          <span className="text-xs text-muted-foreground">{blocker ?? lot}</span>
                        </span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cs-topic">Objet</Label>
              <Input
                id="cs-topic"
                value={topic}
                maxLength={TOPIC_MAX}
                onChange={(e) => setTopic(e.target.value)}
                required
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cs-text">Message</Label>
              <textarea
                id="cs-text"
                rows={14}
                value={text}
                maxLength={TEXT_MAX}
                onChange={(e) => setText(e.target.value)}
                className={TEXTAREA_CLASS}
                required
              />
              <span className="self-end text-xs text-muted-foreground">
                {text.length}/{TEXT_MAX}
              </span>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
              Annuler
            </Button>
            <Button
              type="submit"
              className={PRIMARY_CTA_CLASS}
              disabled={busy || !targets.length || !topic.trim() || !text.trim()}
            >
              <Send />
              {targets.length > 1 ? `Envoyer aux ${targets.length} membres` : "Envoyer"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
