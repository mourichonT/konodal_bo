import { useEffect, useState, type FormEvent } from "react"
import { toast } from "sonner"
import { Check, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  ajusterCredits,
  annulerCarte,
  apporteurDisplayName,
  livrerCarte,
  saveCartesFournisseur,
  subscribeToCartesAEnvoyer,
  subscribeToCartesFournisseur,
  type Apporteur,
  type CarteCadeau,
  type CartesFournisseur,
} from "@/lib/apporteurs"
import { PRIMARY_CTA_CLASS } from "@/lib/utils"

const credits = (value: number) => value.toLocaleString("fr-FR", { maximumFractionDigits: 2 })

// Cartes demandées par les apporteurs (crédits déjà débités) : Konodal
// achète la carte, puis en saisit le code ou le lien ; ou l'annule, et les
// crédits sont rendus.
export function CartesAEnvoyerCard() {
  const [cartes, setCartes] = useState<CarteCadeau[]>([])
  const [delivering, setDelivering] = useState<CarteCadeau | null>(null)

  useEffect(
    () => subscribeToCartesAEnvoyer(setCartes, (e) => toast.error("Impossible de charger les cartes : " + e.message)),
    []
  )

  async function cancel(c: CarteCadeau) {
    const motif = window.prompt(
      `Annuler la carte ${c.label} de ${c.montant} € de ${c.apporteurName} ? Ses crédits lui seront rendus. Motif (envoyé à l'apporteur, facultatif) :`
    )
    if (motif === null) return
    try {
      await annulerCarte(c.id, motif)
      toast.success(`Carte annulée, ${c.montant} crédits rendus`)
    } catch (err) {
      toast.error((err as Error).message)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Cartes cadeaux à envoyer ({cartes.length})</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        {cartes.length === 0 && <p className="text-muted-foreground">Aucune carte à envoyer.</p>}
        {cartes.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3">
            <div className="flex flex-col gap-0.5">
              <span className="font-medium">
                {c.label} · {credits(c.montant)} €
              </span>
              <span className="text-muted-foreground">
                Pour {c.apporteurName} ({c.apporteurEmail})
                {c.createdAt ? ` · demandée le ${c.createdAt.toLocaleDateString("fr-FR")}` : ""}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" className={PRIMARY_CTA_CLASS} onClick={() => setDelivering(c)}>
                <Check />
                Saisir la carte
              </Button>
              <Button size="sm" variant="outline" onClick={() => cancel(c)}>
                <X />
                Annuler et rembourser
              </Button>
            </div>
          </div>
        ))}
      </CardContent>
      <LivrerDialog carte={delivering} onClose={() => setDelivering(null)} />
    </Card>
  )
}

function LivrerDialog({ carte, onClose }: { carte: CarteCadeau | null; onClose: () => void }) {
  const [code, setCode] = useState("")
  const [lien, setLien] = useState("")
  const [pin, setPin] = useState("")
  const [expireLe, setExpireLe] = useState("")
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setCode("")
    setLien("")
    setPin("")
    setExpireLe("")
  }, [carte?.id])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!carte) return
    setSaving(true)
    try {
      await livrerCarte(carte.id, { code: code.trim(), lien: lien.trim(), pin: pin.trim(), expireLe })
      toast.success(`Carte envoyée : ${carte.apporteurName} est prévenu(e) par mail`)
      onClose()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={carte !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="flex max-h-[calc(100vh-3rem)] min-w-0 flex-col gap-4">
          <DialogHeader className="pb-4">
            <DialogTitle>
              Carte {carte?.label} de {carte ? credits(carte.montant) : ""} €
            </DialogTitle>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overflow-x-hidden pr-4 pl-[5px]">
            <p className="text-sm text-muted-foreground">
              Achetez une carte {carte?.label} au nom de Konodal, puis saisissez son code ou son lien : il part par mail
              à {carte?.apporteurName}, qui le retrouve aussi dans son espace.
            </p>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="carte-code">Code de la carte</Label>
              <Input id="carte-code" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="carte-lien">Lien de la carte (optionnel si le code suffit)</Label>
              <Input
                id="carte-lien"
                type="url"
                placeholder="https://…"
                value={lien}
                onChange={(e) => setLien(e.target.value)}
              />
            </div>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="carte-pin">PIN (optionnel)</Label>
                <Input id="carte-pin" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="carte-expire">Valable jusqu'au (optionnel)</Label>
                <Input id="carte-expire" type="date" value={expireLe} onChange={(e) => setExpireLe(e.target.value)} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Annuler
            </Button>
            <Button
              type="submit"
              className={PRIMARY_CTA_CLASS}
              disabled={saving || (!code.trim() && !lien.trim())}
            >
              Envoyer à l'apporteur
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const FOURNISSEURS: { value: CartesFournisseur; label: string; detail: string }[] = [
  {
    value: null,
    label: "Bientôt disponible",
    detail: "L'échange est fermé : les apporteurs voient « Bientôt » et gardent leurs crédits.",
  },
  {
    value: "simulation",
    label: "Fournisseur de test",
    detail:
      "La carte part tout de suite par mail avec un code fictif, sans valeur. Pour le développement : refusé par le serveur en prod.",
  },
  {
    value: "manuel",
    label: "Manuel",
    detail:
      "Konodal achète chaque carte, puis en saisit le code ci-dessus (Cartes cadeaux à envoyer) ; le mail part avec le code.",
  },
]

// Qui émet les cartes cadeaux (config/cartesCadeaux) : en attendant un
// fournisseur branché par API (Tremendous…).
export function CartesReglagesCard() {
  const [fournisseur, setFournisseur] = useState<CartesFournisseur>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => subscribeToCartesFournisseur(setFournisseur), [])

  async function choose(value: CartesFournisseur) {
    setSaving(true)
    try {
      await saveCartesFournisseur(value)
      toast.success("Échange de cartes cadeaux enregistré")
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Échange de cartes cadeaux</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-sm">
        {FOURNISSEURS.map((f) => (
          <label
            key={f.label}
            className="flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2.5 has-[:checked]:border-primary"
          >
            <input
              type="radio"
              name="cartes-fournisseur"
              className="mt-1"
              disabled={saving}
              checked={fournisseur === f.value}
              onChange={() => choose(f.value)}
            />
            <span>
              <span className="font-medium">{f.label}</span>
              <span className="block text-muted-foreground">{f.detail}</span>
            </span>
          </label>
        ))}
        <p className="text-xs text-muted-foreground">
          Catégories (multi-enseignes, bricolage, culture, supermarchés, mode, voyages) et montants (20, 50, 100, 200,
          1 000 €) sont ceux de la maquette. Un échange débite les crédits tout de suite et ne s'annule pas, sauf une carte
          manuelle pas encore envoyée.
        </p>
      </CardContent>
    </Card>
  )
}

// Ajout ou retrait de crédits (geste commercial, correction), avec un motif
// visible dans l'historique de l'apporteur.
export function AjusterCreditsDialog({
  apporteur,
  onClose,
}: {
  apporteur: Apporteur | null
  onClose: () => void
}) {
  const [montant, setMontant] = useState("")
  const [motif, setMotif] = useState("")
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setMontant("")
    setMotif("")
  }, [apporteur?.uid])

  const value = Number(montant.replace(",", "."))
  const valid = Number.isFinite(value) && value !== 0 && motif.trim() !== ""

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!apporteur || !valid) return
    setSaving(true)
    try {
      const { solde } = await ajusterCredits(apporteur.uid, Math.round(value * 100) / 100, motif.trim())
      toast.success(`Crédits ajustés : ${credits(solde)} disponibles`)
      onClose()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={apporteur !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="flex max-h-[calc(100vh-3rem)] min-w-0 flex-col gap-4">
          <DialogHeader className="pb-4">
            <DialogTitle>Ajuster les crédits</DialogTitle>
          </DialogHeader>
          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overflow-x-hidden pr-4 pl-[5px]">
            <p className="text-sm text-muted-foreground">
              {apporteur ? apporteurDisplayName(apporteur) : ""} a {apporteur ? credits(apporteur.credits.solde) : 0}{" "}
              crédits disponibles.
            </p>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ajust-montant">Crédits à ajouter (négatif pour en retirer)</Label>
              <Input
                id="ajust-montant"
                inputMode="decimal"
                placeholder="ex. 50 ou -10"
                value={montant}
                onChange={(e) => setMontant(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="ajust-motif">Motif (visible par l'apporteur)</Label>
              <Input id="ajust-motif" maxLength={300} value={motif} onChange={(e) => setMotif(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Annuler
            </Button>
            <Button type="submit" className={PRIMARY_CTA_CLASS} disabled={!valid || saving}>
              Ajuster
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
