import { useEffect, useState } from "react"
import { toast } from "sonner"
import { ExternalLink, Pencil, Save } from "lucide-react"
import { AddressAutocompleteInput } from "@/components/AddressAutocompleteInput"
import { ZipCodeCityInput } from "@/components/ZipCodeCityInput"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  AGENCY_NAME_MAX_LENGTH,
  FIELD_CLASS,
  OUTLINE_BUTTON_CLASS,
  ROW_BORDER_CLASS,
  TITLE_CLASS,
} from "@/components/agency/agencyUi"
import {
  isValidExtranetUrl,
  normalizeExtranetUrl,
  updateGeranceAddress,
  updateGeranceComptabilite,
  updateGeranceExtranetUrl,
  updateGeranceName,
} from "@/lib/gerances"
import { cn, PANEL_CARD_CLASS, PRIMARY_CTA_CLASS } from "@/lib/utils"
import { emptyAddress } from "@/types/residence"
import type { Gerance } from "@/types/gerance"

// « Informations de l'agence » (vue Agence, onglet Général) : nom et adresse
// en lecture, « Modifier » les rend éditables dans la carte (compte agence
// seulement). Pour un syndic, l'adresse de l'extranet des copropriétaires
// se modifie directement dans sa ligne, sans passer par « Modifier »
// (demande de l'utilisateur du 2026-12-09).
export function AgencyInfoCard({ gerance, canEdit }: { gerance: Gerance; canEdit: boolean }) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(gerance.name)
  const [street, setStreet] = useState(gerance.address.street)
  const [zipCode, setZipCode] = useState(gerance.address.zipCode)
  const [city, setCity] = useState(gerance.address.city)
  const [compta, setCompta] = useState(gerance.comptabiliteMail ?? "")
  const [saving, setSaving] = useState(false)
  const isSyndic = Boolean(gerance.services.serviceSyndic)
  const [extranetUrl, setExtranetUrl] = useState(gerance.extranetUrl ?? "")
  const [savingExtranet, setSavingExtranet] = useState(false)
  const extranetValid = isValidExtranetUrl(extranetUrl)
  const extranetChanged = normalizeExtranetUrl(extranetUrl) !== (gerance.extranetUrl ?? "")

  function reset() {
    setName(gerance.name)
    setStreet(gerance.address.street)
    setZipCode(gerance.address.zipCode)
    setCity(gerance.address.city)
    setCompta(gerance.comptabiliteMail ?? "")
  }

  useEffect(() => {
    if (!editing) reset()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    gerance.name,
    gerance.address.street,
    gerance.address.zipCode,
    gerance.address.city,
    gerance.comptabiliteMail,
    editing,
  ])

  useEffect(() => {
    setExtranetUrl(gerance.extranetUrl ?? "")
  }, [gerance.extranetUrl])

  async function handleSaveExtranet() {
    if (!extranetValid) {
      toast.error("Adresse de l'extranet invalide (ex. https://extranet.syndic.fr/connexion)")
      return
    }
    setSavingExtranet(true)
    try {
      await updateGeranceExtranetUrl(gerance.id, extranetUrl)
      setExtranetUrl(normalizeExtranetUrl(extranetUrl))
      toast.success(normalizeExtranetUrl(extranetUrl) ? "Adresse de l'extranet enregistrée" : "Adresse de l'extranet retirée")
    } catch (err) {
      toast.error("Échec de l'enregistrement : " + (err as Error).message)
    } finally {
      setSavingExtranet(false)
    }
  }

  async function handleSave() {
    if (name.trim().length > AGENCY_NAME_MAX_LENGTH) {
      toast.error(`Le nom de l'agence ne peut pas dépasser ${AGENCY_NAME_MAX_LENGTH} caractères`)
      return
    }
    if (compta.trim() && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(compta.trim())) {
      toast.error("Adresse mail du service comptable invalide")
      return
    }
    setSaving(true)
    try {
      await Promise.all([
        updateGeranceName(gerance.id, name),
        updateGeranceAddress(gerance.id, { ...emptyAddress, street, zipCode, city }),
        ...(compta.trim().toLowerCase() !== (gerance.comptabiliteMail ?? "")
          ? [updateGeranceComptabilite(gerance.id, compta)]
          : []),
      ])
      toast.success("Informations mises à jour")
      setEditing(false)
    } catch (err) {
      toast.error("Échec de l'enregistrement : " + (err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const rows = [
    { label: "Nom", value: gerance.name },
    { label: "Adresse", value: gerance.address.street },
    {
      label: "Code postal · Ville",
      value: [gerance.address.zipCode, gerance.address.city].filter(Boolean).join(" · "),
    },
    { label: "Service comptable", value: gerance.comptabiliteMail ?? "" },
  ]

  return (
    <section className={cn(PANEL_CARD_CLASS, "overflow-hidden p-0")}>
      <div className="flex items-center gap-3 px-[22px] pt-[18px] pb-3.5">
        <h2 className={cn(TITLE_CLASS, "flex-1 p-0 font-sans")}>Informations de l'agence</h2>
        {canEdit && !editing && (
          <Button type="button" variant="outline" className={OUTLINE_BUTTON_CLASS} onClick={() => setEditing(true)}>
            <Pencil />
            Modifier
          </Button>
        )}
      </div>

      {editing ? (
        <div className={cn(ROW_BORDER_CLASS, "flex flex-col gap-4 px-[22px] py-4")}>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="agency-name">Nom de l'agence</Label>
            <Input
              id="agency-name"
              required
              maxLength={AGENCY_NAME_MAX_LENGTH}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={FIELD_CLASS}
            />
            {name.length >= AGENCY_NAME_MAX_LENGTH && (
              <p className="m-0 text-xs text-red-600">Limite de {AGENCY_NAME_MAX_LENGTH} caractères atteinte</p>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="agency-street">Adresse</Label>
            <AddressAutocompleteInput
              id="agency-street"
              value={street}
              onChange={setStreet}
              onSelect={(a) => {
                setStreet(a.street)
                setZipCode(a.zipCode)
                setCity(a.city)
              }}
              className={FIELD_CLASS}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-[160px_minmax(0,1fr)]">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="agency-zip">Code postal</Label>
              <ZipCodeCityInput
                id="agency-zip"
                value={zipCode}
                onChange={setZipCode}
                onCityResolved={setCity}
                className={FIELD_CLASS}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="agency-city">Ville</Label>
              <Input id="agency-city" value={city} onChange={(e) => setCity(e.target.value)} className={FIELD_CLASS} />
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="agency-compta">Mail du service comptable</Label>
            <Input
              id="agency-compta"
              type="email"
              placeholder="comptabilite@cabinet.fr"
              value={compta}
              onChange={(e) => setCompta(e.target.value)}
              className={FIELD_CLASS}
            />
            <p className="m-0 text-xs text-muted-foreground">
              Reçoit par mail, PDF joint, chaque facture Konodal Pro à laquelle un gestionnaire donne le bon à payer.
            </p>
          </div>
          <div className="flex justify-end gap-2.5">
            <Button
              type="button"
              variant="outline"
              className="h-10 rounded-[12px] px-4 font-bold"
              disabled={saving}
              onClick={() => {
                reset()
                setEditing(false)
              }}
            >
              Annuler
            </Button>
            <Button
              type="button"
              className={cn(PRIMARY_CTA_CLASS, "h-10 rounded-[12px] px-5 font-bold")}
              onClick={handleSave}
              disabled={saving || !name.trim()}
            >
              <Save />
              Enregistrer
            </Button>
          </div>
        </div>
      ) : (
        <dl className="m-0">
          {rows.map((row) => (
            <div
              key={row.label}
              className={cn(
                ROW_BORDER_CLASS,
                "flex flex-col gap-0.5 px-[22px] py-3 text-[13.5px] sm:flex-row sm:gap-0"
              )}
            >
              <dt className="text-muted-foreground sm:w-[180px] sm:shrink-0">{row.label}</dt>
              <dd className="m-0 min-w-0 font-semibold break-words text-[oklch(22%_0.01_150)]">
                {row.value || "—"}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {isSyndic && (
        <div
          className={cn(
            ROW_BORDER_CLASS,
            "flex flex-col gap-1.5 px-[22px] py-3 text-[13.5px] sm:flex-row sm:items-start sm:gap-0"
          )}
        >
          <label htmlFor="agency-extranet" className="text-muted-foreground sm:w-[180px] sm:shrink-0 sm:pt-2.5">
            Extranet des copropriétaires
          </label>
          {canEdit ? (
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="flex min-w-0 flex-wrap gap-2">
                <Input
                  id="agency-extranet"
                  inputMode="url"
                  placeholder="https://extranet.syndic.fr/connexion"
                  value={extranetUrl}
                  onChange={(e) => setExtranetUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && extranetChanged && extranetValid) void handleSaveExtranet()
                  }}
                  aria-invalid={!extranetValid}
                  className={cn(FIELD_CLASS, "min-w-[240px] flex-1")}
                />
                {gerance.extranetUrl && (
                  <a
                    href={gerance.extranetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Ouvrir l'extranet"
                    className={cn(buttonVariants({ variant: "outline" }), "h-10 rounded-[12px] px-3")}
                  >
                    <ExternalLink />
                  </a>
                )}
                <Button
                  type="button"
                  className={cn(PRIMARY_CTA_CLASS, "h-10 rounded-[12px] px-4 font-bold")}
                  onClick={handleSaveExtranet}
                  disabled={savingExtranet || !extranetChanged || !extranetValid}
                >
                  <Save />
                  Enregistrer
                </Button>
              </div>
              <p className={cn("m-0 text-xs", extranetValid ? "text-muted-foreground" : "text-red-600")}>
                {extranetValid
                  ? "Adresse de la page de connexion. Dans l'app, les propriétaires (option CS avancé) y récupèrent leurs documents dans Konodal."
                  : "Adresse invalide (ex. https://extranet.syndic.fr/connexion)."}
              </p>
            </div>
          ) : gerance.extranetUrl ? (
            <a
              href={gerance.extranetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-w-0 font-semibold break-words text-[oklch(22%_0.01_150)] underline sm:pt-2.5"
            >
              {gerance.extranetUrl}
            </a>
          ) : (
            <span className="font-semibold sm:pt-2.5">—</span>
          )}
        </div>
      )}
    </section>
  )
}
