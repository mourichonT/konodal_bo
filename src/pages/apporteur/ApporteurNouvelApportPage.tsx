import { useEffect, useRef, useState, type Dispatch, type FormEvent, type ReactNode, type SetStateAction } from "react"
import { Navigate, useNavigate, useSearchParams } from "react-router-dom"
import { toast } from "sonner"
import { AddressAutocompleteInput } from "@/components/AddressAutocompleteInput"
import { useApporteurSpace } from "@/components/apporteur/ApporteurSpace"
import { BackLink, BTN_GHOST, BTN_PRIMARY, CARD, Icon, INPUT, LABEL, Loading, Numbered } from "@/components/apporteur/ui"
import { useAuth } from "@/lib/auth-context"
import {
  APPORT_MAX_FILE_BYTES,
  APPORT_MAX_FILES,
  DOCUMENT_KIND_LABELS,
  OFFER_MAX_MONTHS,
  offreLabel,
  submitResidenceApport,
  submitSyndicApport,
  type ApportAddress,
  type ApportDocumentKind,
} from "@/lib/apporteurs"
import { searchCompanies, type CompanySearchResult } from "@/lib/companySearch"
import { cn } from "@/lib/utils"

type Kind = "residence" | "syndic"
type PickedFile = { file: File; kind: ApportDocumentKind }

// « 12 rue de la Paix, 34000 Montpellier » saisi sans choisir de
// suggestion.
function parseAddress(text: string): ApportAddress | null {
  const m = /^(.+?)[,\s]+(\d{5})\s+(.+)$/.exec(text.trim())
  return m ? { street: m[1].trim(), zipCode: m[2], city: m[3].trim() } : null
}

const formatAddress = (a: ApportAddress) => [a.street, [a.zipCode, a.city].filter(Boolean).join(" ")].filter(Boolean).join(", ")

// Écran D : saisir un apport, avec l'offre de bienvenue et l'aperçu du mail
// envoyé au prospect. Une résidence part avec ses documents de création
// (règlement de copropriété obligatoire).
export default function ApporteurNouvelApportPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const { apporteur, contratOk, loading } = useApporteurSpace()
  const [params, setParams] = useSearchParams()
  const kind: Kind = params.get("type") === "syndic" ? "syndic" : "residence"
  const isSyn = kind === "syndic"

  const [orgName, setOrgName] = useState("")
  const [company, setCompany] = useState<CompanySearchResult | null>(null)
  const [addressText, setAddressText] = useState("")
  const [address, setAddress] = useState<ApportAddress | null>(null)
  const [contactName, setContactName] = useState("")
  const [role, setRole] = useState("")
  const [email, setEmail] = useState("")
  const [telephone, setTelephone] = useState("")
  const [offre, setOffre] = useState(OFFER_MAX_MONTHS)
  const [files, setFiles] = useState<PickedFile[]>([])
  const [consent, setConsent] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)

  // Arrivée depuis une opportunité de la veille syndics (OpportunitesCard) :
  // nom et adresse repris du registre ; un syndic est retrouvé dans
  // l'annuaire des entreprises par son SIRET, comme un choix dans la liste.
  const prefilled = useRef(false)
  useEffect(() => {
    if (prefilled.current) return
    prefilled.current = true
    const nom = params.get("nom")?.trim() ?? ""
    const adresse = params.get("adresse")?.trim() ?? ""
    const siret = params.get("siret")?.replace(/\D/g, "") ?? ""
    if (nom) setOrgName(nom)
    if (kind === "residence") {
      if (adresse) {
        setAddressText(adresse)
        setAddress(parseAddress(adresse))
      }
      return
    }
    if (!siret) return
    searchCompanies(siret)
      .then((found) => {
        const c = found.find((r) => r.siret === siret) ?? found[0]
        if (!c) return
        setCompany(c)
        setOrgName(c.name)
        const a = { street: c.address.street, zipCode: c.address.zipCode, city: c.address.city }
        setAddress(a)
        setAddressText(formatAddress(a))
      })
      .catch(() => {})
  }, [params, kind])

  if (loading) return <Loading />
  if (!contratOk) return <Navigate to="/apporteur" replace />

  const prenom = apporteur?.prenom || "Votre apporteur"
  const offerText = offreLabel(offre)
  const mailSubject = offre === 0 ? `${prenom} vous invite à découvrir Konodal` : `${prenom} vous offre ${offerText} sur Konodal`
  const mailOffer =
    offre === 0
      ? "Confirmez votre demande pour activer votre espace."
      : `Confirmez votre demande pour activer votre espace : vos ${offerText} vous seront offerts dès que vous souscrirez à une offre.`
  const sending = progress !== null

  function switchKind(next: Kind) {
    if (next === kind) return
    setParams({ type: next }, { replace: true })
    setCompany(null)
    setOrgName("")
    setAddressText("")
    setAddress(null)
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!user) return
    const where = address ?? parseAddress(addressText)
    if (isSyn && !company) {
      toast.error("Choisissez le cabinet dans la liste : nous retrouvons son SIRET dans l'annuaire des entreprises")
      return
    }
    if (!where) {
      toast.error("Choisissez l'adresse dans la liste, ou écrivez-la ainsi : 12 rue de la Paix, 34000 Montpellier")
      return
    }
    if (!isSyn && !files.some((f) => f.kind === "reglement")) {
      toast.error("Joignez le règlement de copropriété")
      return
    }
    if (!consent) {
      toast.error("Cochez la case : votre contact doit être d'accord pour que vous transmettiez ses coordonnées")
      return
    }
    const contact = { name: contactName.trim(), role: role.trim(), email: email.trim(), telephone: telephone.trim() }
    setProgress(0)
    try {
      const { apportId } = isSyn
        ? await submitSyndicApport({
            name: company!.name,
            siret: company!.siret,
            address: where,
            responsableLegal: company!.responsableLegal,
            contact,
            offreMois: offre,
            consentement: true,
          })
        : await submitResidenceApport(
            user.uid,
            { name: orgName.trim(), address: where, contact, offreMois: offre, consentement: true, files },
            setProgress
          )
      toast.success(`Invitation envoyée à ${contact.email}`)
      navigate(`/apporteur/apports?id=${apportId}`)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setProgress(null)
    }
  }

  return (
    <>
      <BackLink to="/apporteur/apports">Mes apports</BackLink>
      <div className="-mt-1 flex flex-wrap items-center gap-4">
        <h1 className="m-0 flex-1 text-[30px] font-extrabold tracking-[-0.02em]">
          {isSyn ? "Apporter un syndic" : "Apporter une résidence"}
        </h1>
        <div role="group" aria-label="Type d'apport" className="flex gap-1.5 rounded-xl bg-(--ap-line) p-1">
          {(["residence", "syndic"] as const).map((k) => {
            const on = kind === k
            return (
              <button
                key={k}
                type="button"
                aria-pressed={on}
                onClick={() => switchKind(k)}
                className={cn(
                  "h-[34px] rounded-[9px] px-4 text-sm font-bold",
                  on ? "bg-white text-(--ap-ink) shadow-[0_1px_3px_oklch(20%_0_0/0.12)]" : "text-(--ap-sub)"
                )}
              >
                {k === "residence" ? "Une résidence" : "Un syndic"}
              </button>
            )
          })}
        </div>
      </div>

      <div className="flex flex-col items-start gap-6 lg:flex-row">
        <form
          aria-label="Nouvel apport"
          onSubmit={handleSubmit}
          className={cn(CARD, "flex w-full min-w-0 flex-1 flex-col gap-[26px] px-7 py-[26px]")}
        >
          <fieldset className="m-0 flex min-w-0 flex-col gap-3.5 border-0 p-0">
            <legend className="mb-3.5 p-0">
              <Numbered n={1}>{isSyn ? "Le cabinet" : "La résidence"}</Numbered>
            </legend>
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="d-org" className={LABEL}>
                  {isSyn ? "Nom du cabinet" : "Nom de la résidence"}
                </label>
                {isSyn ? (
                  <CompanyField
                    value={orgName}
                    onChange={(v) => {
                      setOrgName(v)
                      setCompany(null)
                    }}
                    onSelect={(c) => {
                      setCompany(c)
                      setOrgName(c.name)
                      const a = { street: c.address.street, zipCode: c.address.zipCode, city: c.address.city }
                      setAddress(a)
                      setAddressText(formatAddress(a))
                    }}
                  />
                ) : (
                  <input
                    id="d-org"
                    type="text"
                    required
                    maxLength={150}
                    placeholder="Ex. : Résidence Parc Montcalm"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    className={INPUT}
                  />
                )}
                {isSyn && company && (
                  <span className="text-[12.5px] text-(--ap-muted)">
                    SIRET {company.siret} · trouvé dans l'annuaire des entreprises
                  </span>
                )}
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="d-city" className={LABEL}>
                  Adresse
                </label>
                <AddressAutocompleteInput
                  id="d-city"
                  required
                  className={INPUT}
                  placeholder="Ex. : 12 rue de la Paix, 34000 Montpellier"
                  value={addressText}
                  onChange={(v) => {
                    setAddressText(v)
                    setAddress(null)
                  }}
                  onSelect={(a) => {
                    setAddress({ street: a.street, zipCode: a.zipCode, city: a.city })
                    setAddressText(formatAddress(a))
                  }}
                />
              </div>
            </div>
          </fieldset>

          <fieldset className="m-0 flex min-w-0 flex-col gap-3.5 border-0 p-0">
            <legend className="mb-3.5 p-0">
              <Numbered n={2}>{isSyn ? "Le gérant à contacter" : "La personne à contacter"}</Numbered>
            </legend>
            <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
              <Field id="d-name" label="Prénom et nom">
                <input
                  id="d-name"
                  type="text"
                  required
                  autoComplete="name"
                  maxLength={120}
                  placeholder="Ex. : Claire Dumas"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  className={INPUT}
                />
              </Field>
              <Field id="d-role" label="Son rôle">
                <input
                  id="d-role"
                  type="text"
                  maxLength={120}
                  placeholder={isSyn ? "Ex. : gérant du cabinet" : "Ex. : présidente du conseil syndical"}
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className={INPUT}
                />
              </Field>
              <Field id="d-mail" label="E-mail">
                <input
                  id="d-mail"
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="Le mail de confirmation partira ici"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={INPUT}
                />
              </Field>
              <Field
                id="d-tel"
                label={
                  <>
                    Téléphone <span className="font-medium text-(--ap-muted)">(facultatif)</span>
                  </>
                }
              >
                <input
                  id="d-tel"
                  type="tel"
                  autoComplete="tel"
                  placeholder="06 12 34 56 78"
                  value={telephone}
                  onChange={(e) => setTelephone(e.target.value)}
                  className={INPUT}
                />
              </Field>
            </div>
          </fieldset>

          <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
            <legend className="mb-1 p-0">
              <Numbered n={3}>Offre de bienvenue</Numbered>
            </legend>
            <p className="m-0 text-[13.5px] leading-normal text-(--ap-sub)">
              Offrez jusqu'à 3 mois pour aider votre contact à se lancer. Les mois offerts s'appliquent quand il souscrit à
              une offre Konodal.
            </p>
            <div role="group" aria-label="Mois offerts" className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[0, 1, 2, 3].map((n) => {
                const on = offre === n
                return (
                  <button
                    key={n}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setOffre(n)}
                    className="flex flex-col items-center gap-0.5 rounded-[14px] border-[1.5px] px-2.5 py-3.5"
                    style={{
                      background: on ? "var(--ap-green-soft)" : "white",
                      borderColor: on ? "var(--ap-accent)" : "var(--ap-border)",
                      color: on ? "var(--ap-green-ink)" : "var(--ap-ink)",
                    }}
                  >
                    <span className="text-[22px] font-extrabold">{n === 0 ? "Aucune" : n}</span>
                    <span className="text-[12.5px] font-semibold">
                      {n === 0 ? "offre" : n > 1 ? "mois offerts" : "mois offert"}
                    </span>
                  </button>
                )
              })}
            </div>
          </fieldset>

          {!isSyn && <DocumentsFieldset files={files} setFiles={setFiles} disabled={sending} />}

          <div className="flex flex-wrap items-center gap-4 border-t border-(--ap-line) pt-5">
            <label className="flex min-w-[240px] flex-1 cursor-pointer items-start gap-2.5 text-[13.5px] leading-[1.45] text-(--ap-text)">
              <input
                type="checkbox"
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-px size-[18px] shrink-0 accent-(--ap-green)"
              />
              Cette personne est d'accord pour que je transmette ses coordonnées à Konodal.
            </label>
            <button type="submit" className={cn(BTN_PRIMARY, "h-[46px] px-5 text-[14.5px]")} disabled={sending}>
              <Icon.send size={16} />
              {sending && !isSyn ? `Envoi… ${Math.round((progress ?? 0) * 100)} %` : "Valider et envoyer l'invitation"}
            </button>
          </div>
        </form>

        <div className="flex w-full shrink-0 flex-col gap-5 lg:w-[380px]">
          <div className={cn(CARD, "px-[22px] py-5")}>
            <h2 className="m-0 mb-3.5 text-base font-extrabold">Ce qui va se passer</h2>
            <ol className="m-0 flex list-none flex-col gap-3 p-0">
              <Happens icon={<Icon.mail size={18} color="var(--ap-accent)" className="mt-px" />}>
                Votre contact reçoit tout de suite un mail pour confirmer sa demande.
              </Happens>
              <Happens icon={<Icon.check size={18} color="var(--ap-accent)" className="mt-px" />}>
                Dès qu'il a confirmé, Konodal vérifie votre apport
                {isSyn ? " et lui envoie son offre." : " et crée la résidence à partir de ses documents."}
              </Happens>
              <Happens icon={<Icon.gift size={18} color="var(--ap-accent)" className="mt-px" />}>
                Quand il souscrit à une offre Konodal, son offre de bienvenue s'applique : <strong>{offerText}</strong>.
              </Happens>
              <Happens icon={<Icon.trend size={18} color="var(--ap-accent)" className="mt-px" />}>
                Dès le premier euro qu'il paie, vous gagnez 15 % de ses paiements pendant 12 mois.
              </Happens>
            </ol>
          </div>

          <div className={cn(CARD, "overflow-hidden")}>
            <div className="border-b border-(--ap-line) px-[22px] py-3.5 text-[13px] font-bold text-(--ap-muted)">
              Aperçu du mail envoyé
            </div>
            <div className="flex flex-col gap-2.5 px-[22px] py-[18px]">
              <div className="text-[12.5px] text-(--ap-muted)">Objet</div>
              <div className="-mt-1.5 text-[15px] font-extrabold">{mailSubject}</div>
              <p className="mt-1 mb-0 text-[13.5px] leading-[1.55] text-(--ap-text)">
                Bonjour, {prenom} pense que Konodal peut simplifier{" "}
                {isSyn ? "la gestion de vos copropriétés" : "la vie de votre copropriété"} : messages, sinistres,
                documents et votes au même endroit.
              </p>
              <p className="m-0 text-[13.5px] leading-[1.55] text-(--ap-text)">{mailOffer}</p>
              <span className="mt-1 flex h-[38px] items-center self-start rounded-[10px] bg-(--ap-green) px-4 text-[13.5px] font-bold text-white">
                Confirmer ma demande
              </span>
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

function Field({ id, label, children }: { id: string; label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={LABEL}>
        {label}
      </label>
      {children}
    </div>
  )
}

function Happens({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <li className="flex gap-3 text-[13.5px] leading-[1.45] text-(--ap-text-2)">
      {icon}
      <span>{children}</span>
    </li>
  )
}

// Nom du cabinet : recherche dans l'annuaire des entreprises (SIRET,
// adresse, dirigeant), comme la fiche d'une agence.
function CompanyField({
  value,
  onChange,
  onSelect,
}: {
  value: string
  onChange: (value: string) => void
  onSelect: (company: CompanySearchResult) => void
}) {
  const [results, setResults] = useState<CompanySearchResult[]>([])
  const [open, setOpen] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current)
  }, [])

  function handleChange(next: string) {
    onChange(next)
    if (timer.current) clearTimeout(timer.current)
    if (next.trim().length < 3) {
      setResults([])
      setOpen(false)
      return
    }
    timer.current = setTimeout(async () => {
      try {
        const found = await searchCompanies(next)
        setResults(found.slice(0, 6))
        setOpen(found.length > 0)
      } catch {
        setResults([])
        setOpen(false)
      }
    }, 400)
  }

  return (
    <div className="relative">
      <input
        id="d-org"
        type="text"
        required
        autoComplete="off"
        placeholder="Ex. : Cabinet Arnaud Gestion"
        value={value}
        onChange={(e) => handleChange(e.target.value)}
        onFocus={() => results.length > 0 && setOpen(true)}
        onBlur={() => setOpen(false)}
        className={INPUT}
      />
      {open && (
        <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl border border-(--ap-border) bg-white py-1 shadow-lg">
          {results.map((r) => (
            <button
              key={r.siret || r.siren}
              type="button"
              className="block w-full px-3.5 py-2 text-left hover:bg-(--ap-soft)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onSelect(r)
                setOpen(false)
              }}
            >
              <span className="block truncate text-sm font-bold">{r.name}</span>
              <span className="block truncate text-[12.5px] text-(--ap-muted)">
                {[r.address.zipCode, r.address.city].filter(Boolean).join(" ")} · SIRET {r.siret}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function DocumentsFieldset({
  files,
  setFiles,
  disabled,
}: {
  files: PickedFile[]
  setFiles: Dispatch<SetStateAction<PickedFile[]>>
  disabled: boolean
}) {
  const inputRef = useRef<HTMLInputElement>(null)

  function addFiles(list: FileList | null) {
    if (!list) return
    const picked: PickedFile[] = []
    for (const file of Array.from(list)) {
      if (file.type !== "application/pdf") {
        toast.error(`${file.name} : seuls les PDF sont acceptés (scannez la feuille d'émargement en PDF)`)
        continue
      }
      if (file.size > APPORT_MAX_FILE_BYTES) {
        toast.error(`${file.name} : 60 Mo au plus`)
        continue
      }
      picked.push({ file, kind: "autre" })
    }
    setFiles((current) => {
      const next = [...current, ...picked].slice(0, APPORT_MAX_FILES)
      // Premier document : le règlement de copropriété, le plus souvent.
      if (next.length && current.length === 0 && !next.some((f) => f.kind === "reglement")) {
        next[0] = { ...next[0], kind: "reglement" }
      }
      return next
    })
  }

  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
      <legend className="mb-1 p-0">
        <Numbered n={4}>Les documents de la résidence</Numbered>
      </legend>
      <p className="m-0 text-[13.5px] leading-normal text-(--ap-sub)">
        Le règlement de copropriété est obligatoire : Konodal crée la résidence à partir de lui. La feuille d'émargement
        de la dernière assemblée générale nous aide à retrouver les copropriétaires. En PDF, {APPORT_MAX_FILES} documents
        au plus.
      </p>
      {files.map((f, i) => (
        <div
          key={`${f.file.name}-${i}`}
          className="flex flex-wrap items-center gap-2.5 rounded-xl border border-(--ap-border) px-3.5 py-2.5 text-sm"
        >
          <Icon.file size={16} color="var(--ap-sub)" />
          <span className="min-w-0 flex-1 truncate">{f.file.name}</span>
          <select
            aria-label={`Type de ${f.file.name}`}
            value={f.kind}
            disabled={disabled}
            onChange={(e) =>
              setFiles((current) =>
                current.map((c, j) => (j === i ? { ...c, kind: e.target.value as ApportDocumentKind } : c))
              )
            }
            className="h-9 rounded-[10px] border border-(--ap-input) bg-white px-2 text-[13px]"
          >
            {Object.entries(DOCUMENT_KIND_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label={`Retirer ${f.file.name}`}
            disabled={disabled}
            onClick={() => setFiles((current) => current.filter((_, j) => j !== i))}
            className="rounded-md p-1 text-(--ap-muted) hover:text-(--ap-ink)"
          >
            <Icon.x size={16} />
          </button>
        </div>
      ))}
      <div>
        <button
          type="button"
          className={BTN_GHOST}
          disabled={disabled || files.length >= APPORT_MAX_FILES}
          onClick={() => inputRef.current?.click()}
        >
          <Icon.download size={16} className="rotate-180" />
          Ajouter des documents
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf"
          multiple
          className="hidden"
          onChange={(e) => {
            addFiles(e.target.files)
            e.target.value = ""
          }}
        />
      </div>
    </fieldset>
  )
}
