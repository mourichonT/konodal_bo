import { useEffect, useMemo, useState, type FormEvent } from "react"
import { Link } from "react-router-dom"
import { toast } from "sonner"
import { Check, ExternalLink, TriangleAlert, UserPlus, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PageHeader } from "@/components/PageHeader"
import { AjusterCreditsDialog, CartesAEnvoyerCard, CartesReglagesCard } from "@/components/apporteurs/CartesAdmin"
import {
  APPORT_STATUT_LABELS,
  apportName,
  apporteurDisplayName,
  decideApport,
  DOCUMENT_KIND_LABELS,
  inviteApporteur,
  setApporteurStatut,
  subscribeToAllApports,
  subscribeToApporteurs,
  type Apport,
  type Apporteur,
} from "@/lib/apporteurs"
import { cn, PRIMARY_CTA_CLASS } from "@/lib/utils"

const credits = (value: number) => value.toLocaleString("fr-FR", { maximumFractionDigits: 2 })

// Apporteurs d'affaires (superAdmin) : invitation, apports à traiter
// (syndic : valider crée l'agence et envoie l'offre ; résidence : la créer
// depuis son dépôt « Créer avec Nodo »), suivi des apporteurs.
export default function ApporteursAdminPage() {
  const [apporteurs, setApporteurs] = useState<Apporteur[]>([])
  const [apports, setApports] = useState<Apport[]>([])
  const [inviting, setInviting] = useState(false)
  const [adjusting, setAdjusting] = useState<Apporteur | null>(null)

  useEffect(
    () => subscribeToApporteurs(setApporteurs, (e) => toast.error("Impossible de charger les apporteurs : " + e.message)),
    []
  )
  useEffect(
    () => subscribeToAllApports(setApports, (e) => toast.error("Impossible de charger les apports : " + e.message)),
    []
  )

  // Confirmés par leur contact : à valider. Les autres attendent encore la
  // confirmation du contact (lien de 30 jours).
  const pending = apports.filter((a) => a.statut === "soumis")
  const waiting = apports.filter((a) => a.statut === "attente_confirmation")
  const done = apports.filter((a) => a.statut !== "soumis" && a.statut !== "attente_confirmation")
  const countsByApporteur = useMemo(() => {
    const counts = new Map<string, number>()
    for (const a of apports) if (a.statut === "cree") counts.set(a.apporteurId, (counts.get(a.apporteurId) ?? 0) + 1)
    return counts
  }, [apports])

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Apporteurs d'affaires"
        description="Ils apportent des syndics et des résidences, avec une offre gratuite de 3 mois au plus, et gagnent 15 % des paiements encaissés pendant 12 mois, en crédits."
        actions={
          <Button className={PRIMARY_CTA_CLASS} onClick={() => setInviting(true)}>
            <UserPlus />
            Inviter un apporteur
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Apports à traiter ({pending.length})</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 text-sm">
          {pending.length === 0 && <p className="text-muted-foreground">Aucun apport en attente.</p>}
          {pending.map((a) => (
            <PendingApport key={a.id} apport={a} />
          ))}
        </CardContent>
      </Card>

      {waiting.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">En attente de la confirmation du contact ({waiting.length})</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            {waiting.map((a) => (
              <WaitingApport key={a.id} apport={a} />
            ))}
          </CardContent>
        </Card>
      )}

      <CartesAEnvoyerCard />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Apporteurs ({apporteurs.length})</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 text-sm">
          {apporteurs.length === 0 && <p className="text-muted-foreground">Aucun apporteur pour l'instant.</p>}
          {apporteurs.map((p) => (
            <div key={p.uid} className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 last:border-0 last:pb-0">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="font-medium">
                  {apporteurDisplayName(p)}
                  {p.societe && <span className="font-normal text-muted-foreground"> · {p.societe}</span>}
                </span>
                <span className="text-muted-foreground">
                  {p.email}
                  {p.telephone ? ` · ${p.telephone}` : ""}
                </span>
                <span className="text-xs text-muted-foreground">
                  {p.contrat ? "Contrat accepté" : "Contrat pas encore accepté"} · {countsByApporteur.get(p.uid) ?? 0}{" "}
                  client(s) apporté(s) · {credits(p.credits.solde)} crédits disponibles sur {credits(p.credits.gagnes)}{" "}
                  gagnés
                </span>
              </div>
              <div className="flex items-center gap-2">
                {p.statut === "suspendu" && (
                  <Badge variant="outline" className="border-transparent bg-red-100 text-red-800">
                    Suspendu
                  </Badge>
                )}
                <Button size="sm" variant="outline" onClick={() => setAdjusting(p)}>
                  Ajuster les crédits
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    try {
                      await setApporteurStatut(p.uid, p.statut === "suspendu" ? "actif" : "suspendu")
                      toast.success(p.statut === "suspendu" ? "Apporteur réactivé" : "Apporteur suspendu")
                    } catch (err) {
                      toast.error((err as Error).message)
                    }
                  }}
                >
                  {p.statut === "suspendu" ? "Réactiver" : "Suspendre"}
                </Button>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {done.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Apports traités</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2 text-sm">
            {done.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 last:border-0 last:pb-0">
                <span>
                  <span className="font-medium">{apportName(a)}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · {a.kind === "syndic" ? "Syndic" : "Résidence"} · {a.apporteurName} · {a.offreMois} mois offerts
                    {a.refusalReason ? ` · motif : ${a.refusalReason}` : ""}
                  </span>
                </span>
                <span className="flex items-center gap-2">
                  {a.statut === "cree" && a.targetId && (
                    <Link
                      to={a.kind === "syndic" ? `/agences/${a.targetId}` : `/residences/${a.targetId}`}
                      className="text-primary hover:underline"
                    >
                      Voir
                    </Link>
                  )}
                  <Badge
                    variant="outline"
                    className={cn(
                      "border-transparent",
                      a.statut === "cree" ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"
                    )}
                  >
                    {APPORT_STATUT_LABELS[a.statut] ?? a.statut}
                  </Badge>
                </span>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <CartesReglagesCard />

      <InviteDialog open={inviting} onOpenChange={setInviting} />
      <AjusterCreditsDialog apporteur={adjusting} onClose={() => setAdjusting(null)} />
    </div>
  )
}

function PendingApport({ apport: a }: { apport: Apport }) {
  const [busy, setBusy] = useState(false)

  async function run(accept: boolean) {
    let reason = ""
    if (!accept) {
      const answer = window.prompt(`Refuser l'apport « ${apportName(a)} » ? Motif (envoyé à l'apporteur, facultatif) :`)
      if (answer === null) return
      reason = answer
    }
    setBusy(true)
    try {
      await decideApport(a.id, accept, reason)
      toast.success(accept ? "Agence créée, offre envoyée au syndic" : "Apport refusé")
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-0.5">
          <span className="font-medium">
            {apportName(a)}
            <span className="font-normal text-muted-foreground">
              {" "}
              · {a.kind === "syndic" ? "Syndic" : "Résidence"} · apporté par {a.apporteurName}
            </span>
          </span>
          <span className="text-muted-foreground">
            {a.offreMois > 0
              ? `${a.offreMois} mois offerts (${a.kind === "syndic" ? "licences" : "option CS avancé"})`
              : "Sans période offerte"}
            {a.createdAt ? ` · le ${a.createdAt.toLocaleDateString("fr-FR")}` : ""}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {a.kind === "syndic" ? (
            <Button size="sm" className={PRIMARY_CTA_CLASS} disabled={busy} onClick={() => run(true)}>
              <Check />
              Valider et envoyer l'offre
            </Button>
          ) : (
            <Button
              size="sm"
              className={PRIMARY_CTA_CLASS}
              nativeButton={false}
              render={<Link to={`/residences/import/${a.residence?.importId}`} />}
            >
              <ExternalLink />
              Créer la résidence
            </Button>
          )}
          <Button size="sm" variant="outline" disabled={busy} onClick={() => run(false)}>
            <X />
            Refuser
          </Button>
        </div>
      </div>
      <div className="text-muted-foreground">
        Contact : {[a.contact.name, a.contact.role, a.contact.email, a.contact.telephone].filter(Boolean).join(" · ")}
        {a.confirmation.confirmeLe && ` · a confirmé sa demande le ${a.confirmation.confirmeLe.toLocaleDateString("fr-FR")}`}
      </div>
      {a.syndic && (
        <div className="text-muted-foreground">
          SIRET {a.syndic.siret} · {[a.syndic.address.street, a.syndic.address.zipCode, a.syndic.address.city].join(" ")}
          <br />
          L'offre partira à {a.syndic.email}.
        </div>
      )}
      {a.residence && (
        <div className="text-muted-foreground">
          {[a.residence.address.street, a.residence.address.zipCode, a.residence.address.city].join(" ")}
          {a.residence.syndicName ? ` · syndic actuel : ${a.residence.syndicName}` : ""}
          <br />
          {a.residence.documents.map((d) => `${DOCUMENT_KIND_LABELS[d.kind] ?? d.kind} (${d.name})`).join(" · ")}
          <br />
          La résidence se crée depuis son dépôt (« Créer avec Nodo ») : elle sera rattachée à l'apporteur, avec son
          offre, dès sa création.
        </div>
      )}
      {a.doublonsPossibles.length > 0 && (
        <div className="flex items-center gap-1.5 text-amber-700">
          <TriangleAlert className="size-4" />
          Une résidence au nom proche existe déjà dans ce code postal :{" "}
          {a.doublonsPossibles.map((id) => (
            <Link key={id} to={`/residences/${id}`} className="underline">
              voir
            </Link>
          ))}
        </div>
      )}
      {a.note && <div className="italic text-muted-foreground">« {a.note} »</div>}
    </div>
  )
}

// Apport dont le contact n'a pas encore confirmé (ou dont le lien a
// expiré) : rien à valider, refus possible (apport abusif).
function WaitingApport({ apport: a }: { apport: Apport }) {
  const expired = !!a.confirmation.expireLe && a.confirmation.expireLe <= new Date()
  async function refuse() {
    const answer = window.prompt(`Refuser l'apport « ${apportName(a)} » ? Motif (envoyé à l'apporteur, facultatif) :`)
    if (answer === null) return
    try {
      await decideApport(a.id, false, answer)
      toast.success("Apport refusé")
    } catch (err) {
      toast.error((err as Error).message)
    }
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2 last:border-0 last:pb-0">
      <span>
        <span className="font-medium">{apportName(a)}</span>
        <span className="text-muted-foreground">
          {" "}
          · {a.kind === "syndic" ? "Syndic" : "Résidence"} · {a.apporteurName} · contact {a.contact.name} ({a.contact.email})
          {" · "}
          {expired
            ? `lien expiré le ${a.confirmation.expireLe?.toLocaleDateString("fr-FR")}`
            : `mail envoyé le ${a.confirmation.envoyeLe?.toLocaleDateString("fr-FR") ?? "—"}`}
        </span>
      </span>
      <Button size="sm" variant="outline" onClick={refuse}>
        <X />
        Refuser
      </Button>
    </div>
  )
}

function InviteDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [prenom, setPrenom] = useState("")
  const [nom, setNom] = useState("")
  const [email, setEmail] = useState("")
  const [telephone, setTelephone] = useState("")
  const [societe, setSociete] = useState("")
  const [siret, setSiret] = useState("")
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    try {
      await inviteApporteur({ prenom, nom, email, telephone, societe, siret })
      toast.success(`Invitation envoyée à ${email}`)
      setPrenom("")
      setNom("")
      setEmail("")
      setTelephone("")
      setSociete("")
      setSiret("")
      onOpenChange(false)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="flex max-h-[calc(100vh-3rem)] min-w-0 flex-col gap-4">
          <DialogHeader className="pb-4">
            <DialogTitle>Inviter un apporteur d'affaires</DialogTitle>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overflow-x-hidden pr-4 pl-[5px]">
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ap-prenom">Prénom</Label>
                <Input id="ap-prenom" required value={prenom} onChange={(e) => setPrenom(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ap-nom">Nom</Label>
                <Input id="ap-nom" required value={nom} onChange={(e) => setNom(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label htmlFor="ap-email">Email</Label>
                <Input id="ap-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ap-tel">Téléphone (optionnel)</Label>
                <Input id="ap-tel" value={telephone} onChange={(e) => setTelephone(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="ap-siret">SIRET (optionnel)</Label>
                <Input id="ap-siret" value={siret} onChange={(e) => setSiret(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5 sm:col-span-2">
                <Label htmlFor="ap-societe">Société (optionnel)</Label>
                <Input id="ap-societe" value={societe} onChange={(e) => setSociete(e.target.value)} />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Il reçoit un mail pour définir son mot de passe, puis accepte les conditions du programme à sa première
              connexion. L'adresse ne doit pas déjà servir à un compte résident, agence ou agent.
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Annuler
            </Button>
            <Button type="submit" className={PRIMARY_CTA_CLASS} disabled={saving}>
              Envoyer l'invitation
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
