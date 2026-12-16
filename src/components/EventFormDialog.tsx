import { useEffect, useMemo, useState, type FormEvent } from "react"
import { Ban, ChevronDown, Save, Send } from "lucide-react"
import { doc, getDoc } from "firebase/firestore"
import { Button } from "@/components/ui/button"
import { ContactFormDialog } from "@/components/ContactFormDialog"
import { DateInput } from "@/components/DateInput"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { DescriptionTextarea } from "@/components/DescriptionTextarea"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { toast } from "sonner"
import { db } from "@/firebase"
import { GERANCE_PLACEHOLDER_LOGO_URL, type EventInput } from "@/lib/events"
import { createContact, subscribeToContacts, type ContactInput } from "@/lib/contacts"
import { createProMission, DEMAND_MAIL_FAILED_MESSAGE } from "@/lib/proAccounts"
import { subscribeToStructures } from "@/lib/structures"
import { resolveUsersByUids } from "@/lib/users"
import { CONTACT_SERVICE_ICONS, type Contact } from "@/types/contact"
import type { KonodalUser } from "@/types/user"
import type { GeranceRef } from "@/types/residence"
import type { StructureResidence } from "@/types/structure"
import type { EventAudience } from "@/types/event"
import { COMMUNICATION_AUDIENCES, communicationAudienceLabels } from "@/types/communication"
import { cn, PRIMARY_CTA_CLASS } from "@/lib/utils"
import { useAccountRole } from "@/hooks/useAccountRole"

// Seuls id/name/contactRefs/geranceRef sont utilisés ici (sélecteur de
// résidence + liste des prestataires rattachés + gérance de la résidence) -
// un type minimal évite d'imposer le modèle Residence complet à l'appelant.
type ResidenceOption = {
  id: string
  name: string
  contactRefs?: Record<string, boolean>
  geranceRef?: GeranceRef
  // Membres du Conseil Syndical de cette résidence (uids) - proposés comme
  // "contact CS disponible" pour CETTE intervention (cf. contactCsMemberIds
  // sur EventInput), résolus en identité + téléphone ci-dessous.
  csmembers?: string[]
}

// Date et heure séparées (plutôt qu'un seul <input type="datetime-local">) :
// ce dernier bloque la soumission (required) tant que les DEUX parties ne
// sont pas remplies, ce qui surprend si on ne renseigne que la date - ici
// l'heure est optionnelle et retombe sur minuit si laissée vide.
function dateToLocalParts(date: Date): { dateOnly: string; time: string } {
  const pad = (n: number) => String(n).padStart(2, "0")
  return {
    dateOnly: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  }
}

// Résout la photo associée au prestataire choisi - placeholder gérance, ou
// icône du service du contact (assets bundlés, cf. CONTACT_SERVICE_ICONS).
// URL absolue (pas un chemin relatif au bundle) : pathImage est renvoyé tel
// quel dans l'email d'intervention (EvenementDetailPage), qui a besoin d'une
// URL joignable depuis n'importe quelle boîte mail, pas juste depuis cette
// page. Partagé entre l'aperçu live (pendant la saisie) et handleSubmit
// (valeur réellement enregistrée), pour ne jamais désynchroniser les deux.
// Si aucun des deux ne matche, retombe sur `fallback` (photo déjà présente
// en édition, "" en création) plutôt que de l'écraser par du vide.
function resolvePrestaImage(
  name: string,
  geranceAgentLabel: string | null,
  contacts: Contact[],
  fallback: string
): string {
  if (geranceAgentLabel && name === geranceAgentLabel) {
    return GERANCE_PLACEHOLDER_LOGO_URL
  }
  const contact = contacts.find((c) => c.name === name)
  if (!contact) return fallback
  const icon = CONTACT_SERVICE_ICONS[contact.service as keyof typeof CONTACT_SERVICE_ICONS]
  return icon ? new URL(icon, window.location.origin).href : fallback
}

// Valeur de l'option « + Ajouter un nouveau prestataire » du choix du
// prestataire : ouvre la création de contact au lieu de choisir un nom.
const NEW_CONTACT_OPTION = "__nouveau_prestataire__"

// Libellé complet d'un bâtiment/structure : "type + espace + name" (ex:
// "Bâtiment B"), même format que ResidenceDetailPage.tsx et que ce qui est
// stocké tel quel dans location.locationElements côté app mobile (le
// résident choisit directement ce libellé complet, pas juste `name`) -
// utiliser `s.name` seul ici ferait que ce champ ne matche jamais la valeur
// réellement enregistrée sur un sinistre/event.
function structureLabel(s: StructureResidence): string {
  return `${s.type} ${s.name}`.trim()
}

// Demande d'intervention (2026-11-21) : un contact de la résidence reçoit
// une demande qu'il accepte ou refuse avant « Répondre avant », puis fixe
// lui-même la date et le créneau de son passage (lien de partage, ou
// Konodal Pro s'il y a un compte). Seule la gérance garde une date fixée
// ici, sans demande. Raison pour laquelle un contact ne peut pas recevoir
// de demande, ou null.
function demandUnavailableReason(contact: Contact, fromSinistre: boolean): string | null {
  if (isProEntreprise(contact)) {
    if (!fromSinistre) return "Konodal Pro : à mandater depuis un sinistre"
    if (contact.pro?.conformite !== "conforme" && !expiredGraceEnd(contact)) return "Konodal Pro : pièces à mettre à jour"
    return null
  }
  return contact.mail?.trim() ? null : "sans email"
}

// Entreprise inscrite sur Konodal Pro. Une entreprise invitée (compte
// invité, id « invite_… ») est servie comme un contact sans compte : par
// mail, avec un lien (pro_create_mission).
function isProEntreprise(contact: Contact): boolean {
  return !!contact.pro?.entrepriseId && !contact.pro.entrepriseId.startsWith("invite_")
}

// Pièce expirée : l'entreprise garde 30 jours de délai pendant lesquels elle
// reçoit encore les missions (contacts.pro.blocageLe, règle du serveur).
// Fin du délai s'il court encore, sinon null. Hors de ce délai, une
// entreprise qui n'est pas à jour ne reçoit plus aucune demande.
function expiredGraceEnd(contact: Contact): Date | null {
  if (contact.pro?.conformite !== "expire") return null
  const end = contact.pro.blocageLe?.toDate?.() ?? null
  return end && end.getTime() > Date.now() ? end : null
}

// Délai proposé par défaut : le lendemain à 18 h (comme Konodal Pro).
function defaultDeadlineParts(): { dateOnly: string; time: string } {
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  return { dateOnly: dateToLocalParts(tomorrow).dateOnly, time: "18:00" }
}

const ANSWER_MIN_MS = 30 * 60 * 1000

// Pré-remplissage partiel (titre/localisation) lors de la création d'une
// intervention depuis "Programmer une intervention" sur une fiche sinistre -
// distinct de `initial` (édition complète, avec date et prestataire déjà
// connus) : ici la date, le prestataire et la description restent à
// choisir/saisir, jamais déduits du sinistre.
type PrefillFromSinistre = {
  title: string
  locationElement: string
  locationFloor: string
}

type EventFormDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  residences: ResidenceOption[]
  initialResidenceId?: string
  lockResidence?: boolean
  initial?: EventInput
  prefillFromSinistre?: PrefillFromSinistre
  // Non éditable dans ce formulaire - fourni uniquement par le CTA "Programmer
  // une intervention" de SinistreDetailPage, pour lier l'intervention créée
  // au ticket d'origine.
  linkedSinistreId?: string
  onSubmit: (residenceId: string, input: EventInput) => Promise<void>
  // Fourni uniquement en mode édition (EvenementDetailPage) - absent en
  // création (EvenementsPage/SinistreDetailPage), où annuler n'a pas de sens.
  // scope "chain" annule aussi toutes les interventions liées par
  // reprogrammations successives (cf. collectEventChain dans lib/events.ts).
  onCancel?: (scope: "single" | "chain") => Promise<void>
  // Intervention déjà reportée (remplacée par une reprogrammation) : les
  // champs n'ont plus de sens à modifier (la date/le prestataire affichés
  // sont obsolètes), seule l'annulation reste possible - cf. onCancel.
  readOnly?: boolean
  // Édition d'une intervention dont la date a été fixée par le prestataire
  // (demande d'intervention) : date et heure non modifiables ici, avec
  // cette explication.
  dateLockedReason?: string
}

// Le contenu (et son état) n'est monté QUE quand la modale est ouverte : un
// nouveau montage à chaque ouverture lit `initial`/`prefillFromSinistre`
// directement dans les initialiseurs useState, sans dépendre d'un useEffect
// de réinitialisation sur `open` (source d'un bug de pré-remplissage qui ne
// se déclenchait pas de façon fiable).
export function EventFormDialog({ open, onOpenChange, ...formProps }: EventFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        {open && <EventFormDialogContent {...formProps} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  )
}

function EventFormDialogContent({
  title,
  residences,
  initialResidenceId,
  lockResidence,
  initial,
  prefillFromSinistre,
  linkedSinistreId,
  onSubmit,
  onCancel,
  onClose,
  readOnly,
  dateLockedReason,
}: Omit<EventFormDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const [residenceId, setResidenceId] = useState(initialResidenceId ?? "")
  const [eventTitle, setEventTitle] = useState(initial?.title ?? prefillFromSinistre?.title ?? "")
  const [description, setDescription] = useState(initial?.description ?? "")
  const [eventDateOnly, setEventDateOnly] = useState(
    initial?.eventDate ? dateToLocalParts(initial.eventDate).dateOnly : ""
  )
  const [eventTime, setEventTime] = useState(
    initial?.eventDate ? dateToLocalParts(initial.eventDate).time : ""
  )
  const [prestaName, setPrestaName] = useState(initial?.prestaName ?? "")
  const [locationElement, setLocationElement] = useState(
    initial?.locationElement ?? prefillFromSinistre?.locationElement ?? ""
  )
  const [locationFloor, setLocationFloor] = useState(
    initial?.locationFloor ?? prefillFromSinistre?.locationFloor ?? ""
  )
  const [submitting, setSubmitting] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [confirmingCancel, setConfirmingCancel] = useState(false)
  const [contacts, setContacts] = useState<Contact[]>([])
  const [structures, setStructures] = useState<StructureResidence[]>([])
  const [geranceAgentLabel, setGeranceAgentLabel] = useState<string | null>(null)
  const [contactCsMemberIds, setContactCsMemberIds] = useState<string[]>(
    initial?.contactCsMemberIds ?? []
  )
  const [csMembers, setCsMembers] = useState<KonodalUser[]>([])
  const [audience, setAudience] = useState<EventAudience>(initial?.audience ?? "all")
  const [urgence, setUrgence] = useState(false)
  // Nouveau prestataire créé depuis ce formulaire : la résidence affichée ici
  // ne relit pas ses contactRefs, il est donc ajouté à la liste localement.
  const [creatingContact, setCreatingContact] = useState(false)
  const [addedContacts, setAddedContacts] = useState<{ residenceId: string; contactId: string }[]>([])
  // Même droit que la création d'un contact (firestore.rules) : superAdmin,
  // agence ou agent.
  const role = useAccountRole()
  const canCreateContact = !role.loading && (role.isSuperAdmin || role.isAgence || role.isAgent)

  useEffect(() => {
    return subscribeToContacts(setContacts, () => {
      toast.error("Impossible de charger les contacts")
    })
  }, [])

  // Bâtiment/étage dépendent de la résidence choisie (structures propres à
  // chaque résidence, cf. ResidenceDetailPage) - reset si on change de
  // résidence pour ne pas garder une sélection qui n'a plus de sens.
  useEffect(() => {
    if (!residenceId) {
      setStructures([])
      return
    }
    return subscribeToStructures(residenceId, setStructures, () => {
      toast.error("Impossible de charger les bâtiments de la résidence")
    })
  }, [residenceId])

  const selectedResidence = residences.find((r) => r.id === residenceId)
  const geranceRef = selectedResidence?.geranceRef

  // Résout l'identité + téléphone des membres du CS de la résidence choisie,
  // pour la case à cocher "Contact CS disponible" ci-dessous - même source
  // (users/{uid}) que CsMembersSection côté ResidenceDetailPage.
  const csMemberUids = useMemo(() => selectedResidence?.csmembers ?? [], [selectedResidence])
  useEffect(() => {
    if (csMemberUids.length === 0) {
      setCsMembers([])
      return
    }
    let cancelled = false
    resolveUsersByUids(csMemberUids).then((users) => {
      if (!cancelled) setCsMembers(users)
    })
    return () => {
      cancelled = true
    }
  }, [csMemberUids])

  // Une sélection faite pour une autre résidence n'a plus de sens si on
  // change de résidence en cours de création (lockResidence=false).
  useEffect(() => {
    setContactCsMemberIds((prev) => prev.filter((uid) => csMemberUids.includes(uid)))
  }, [csMemberUids])

  // Résout l'agent (ou à défaut l'agence) rattaché à la résidence via
  // geranceRef, pour le proposer comme prestataire au même titre que les
  // contacts de la résidence - la gérance/le syndic peut aussi intervenir
  // directement.
  useEffect(() => {
    if (!geranceRef) {
      setGeranceAgentLabel(null)
      return
    }
    let cancelled = false
    Promise.all([
      getDoc(doc(db, "gerances", geranceRef.geranceId)),
      geranceRef.agentUid ? resolveUsersByUids([geranceRef.agentUid]) : Promise.resolve([]),
    ]).then(([snap, agentUsers]) => {
      if (cancelled || !snap.exists()) return
      const geranceName = (snap.data().name as string) ?? ""
      const agentUser = agentUsers[0]
      if (agentUser) {
        const agentName = `${agentUser.name} ${agentUser.surname}`.trim()
        setGeranceAgentLabel(geranceName ? `${agentName} (${geranceName})` : agentName)
      } else {
        setGeranceAgentLabel(geranceName || null)
      }
    })
    return () => {
      cancelled = true
    }
  }, [geranceRef?.geranceId, geranceRef?.serviceType, geranceRef?.agentUid])

  const residenceName = selectedResidence?.name ?? "Choisir une résidence"
  // Mémoïsé : référencé comme dépendance de l'aperçu live ci-dessous, un
  // nouveau tableau à chaque rendu (.filter()) redéclencherait la
  // résolution de l'image en boucle sans ça.
  const residenceContacts = useMemo(
    () =>
      contacts.filter(
        (c) =>
          selectedResidence?.contactRefs?.[c.id] ||
          addedContacts.some((a) => a.residenceId === selectedResidence?.id && a.contactId === c.id)
      ),
    [contacts, selectedResidence, addedContacts]
  )

  // Aperçu live de la photo pendant la saisie (avant même d'enregistrer) -
  // recalculé à chaque changement de prestataire, même résolution
  // (resolvePrestaImage) que la valeur lue par handleSubmit pour ne jamais
  // diverger.
  const pathImage = useMemo(
    () =>
      prestaName
        ? resolvePrestaImage(prestaName, geranceAgentLabel, residenceContacts, initial?.pathImage ?? "")
        : (initial?.pathImage ?? ""),
    [prestaName, geranceAgentLabel, residenceContacts, initial?.pathImage]
  )

  // Création avec un contact pour prestataire : demande d'intervention (la
  // date saisie est le délai de réponse). Gérance ou édition : date
  // d'intervention, comme avant.
  const selectedContact = residenceContacts.find((c) => c.name === prestaName)
  const demandMode = !initial && !!selectedContact
  // Entreprise Konodal Pro dont une pièce a expiré, encore dans son délai.
  const graceEnd = selectedContact && isProEntreprise(selectedContact) ? expiredGraceEnd(selectedContact) : null
  // Libellés du délai de réponse dès l'ouverture en création : un contact
  // reçoit une demande, seule la gérance garde une date d'intervention.
  const deadlineLabels = !initial && (!prestaName || !!selectedContact)
  useEffect(() => {
    if (!demandMode) return
    setEventDateOnly((current) => current || defaultDeadlineParts().dateOnly)
    setEventTime((current) => current || defaultDeadlineParts().time)
  }, [demandMode])

  const selectedStructure = structures.find((s) => structureLabel(s) === locationElement)
  const floorOptions = selectedStructure?.etage ?? []
  // Tant qu'aucune résidence n'est choisie (hors édition, où elle est
  // verrouillée), le reste du formulaire n'a pas de contacts à proposer et
  // n'a pas de sens à remplir avant ce choix. readOnly (intervention déjà
  // reportée) verrouille les mêmes champs, pour la raison inverse : ils ont
  // une valeur mais elle est obsolète.
  const restDisabled = (!lockResidence && !residenceId) || readOnly

  // Création depuis le choix du prestataire : le contact est rattaché à la
  // résidence (case imposée dans ContactFormDialog), puis choisi.
  async function handleContactCreated(input: ContactInput) {
    if (!selectedResidence) return
    const contactId = await createContact(input)
    setAddedContacts((prev) => [...prev, { residenceId: selectedResidence.id, contactId }])
    setPrestaName(input.name)
    setCreatingContact(false)
    toast.success(`${input.name} ajouté aux contacts de ${selectedResidence.name}`)
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!residenceId) {
      toast.error("Choisissez une résidence")
      return
    }
    if (!eventDateOnly) {
      toast.error(deadlineLabels ? "Choisissez la date limite de réponse" : "Choisissez une date")
      return
    }
    if (!prestaName) {
      toast.error("Choisissez un prestataire")
      return
    }
    if (demandMode && selectedContact) {
      await submitDemand(selectedContact)
      return
    }
    setSubmitting(true)
    try {
      // L'heure est optionnelle - minuit par défaut si non renseignée,
      // plutôt que de bloquer la soumission tant qu'elle est vide.
      const eventDate = new Date(`${eventDateOnly}T${eventTime || "00:00"}`)
      // pathImage vient de l'aperçu live (même useMemo/resolvePrestaImage
      // ci-dessus) - jamais recalculé ici, pour ne jamais diverger de ce que
      // l'utilisateur a vu à l'écran avant de valider.
      await onSubmit(residenceId, {
        title: eventTitle,
        description,
        eventDate,
        prestaName,
        pathImage,
        locationElement,
        locationFloor,
        contactCsMemberIds,
        audience,
        ...(linkedSinistreId ? { linkedSinistreId } : {}),
      })
    } catch (err) {
      toast.error("Échec de l'enregistrement : " + (err as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  // Demande au contact choisi (pro_create_mission) : rien n'est publié dans
  // l'app tant qu'il n'a pas accepté et fixé son passage.
  async function submitDemand(contact: Contact) {
    const unavailable = demandUnavailableReason(contact, !!linkedSinistreId)
    if (unavailable) {
      toast.error(`${contact.name} ne peut pas recevoir de demande (${unavailable})`)
      return
    }
    if (!eventTime) {
      toast.error("Choisissez l'heure limite de réponse")
      return
    }
    const deadline = new Date(`${eventDateOnly}T${eventTime}`)
    if (Number.isNaN(deadline.getTime()) || deadline.getTime() < Date.now() + ANSWER_MIN_MS) {
      toast.error("Laissez au prestataire au moins 30 minutes pour répondre")
      return
    }
    setSubmitting(true)
    try {
      const result = await createProMission({
        residenceId,
        ...(linkedSinistreId ? { sinistreId: linkedSinistreId } : {}),
        contactId: contact.id,
        repondreAvant: deadline.toISOString(),
        title: eventTitle,
        description,
        pathImage,
        locationElement,
        locationFloor,
        audience,
        contactCsMemberIds,
        urgence,
      })
      const when = deadline.toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" })
      // Demande par lien créée mais mail en échec : le prestataire ne l'a
      // pas reçue (avertissement laissé le temps d'être lu).
      if (result.mailEnvoye === false) toast.warning(DEMAND_MAIL_FAILED_MESSAGE, { duration: 15_000 })
      else
        toast.success(
          result.canal === "pro"
            ? `Mission envoyée à ${contact.name} sur Konodal Pro : réponse attendue avant le ${when}`
            : `Demande envoyée à ${contact.name} par mail : réponse attendue avant le ${when}`
        )
      onClose()
    } catch (err) {
      toast.error("Demande non envoyée : " + (err as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCancel(scope: "single" | "chain") {
    if (!onCancel) return
    setCancelling(true)
    try {
      await onCancel(scope)
    } catch (err) {
      toast.error("Échec de l'annulation : " + (err as Error).message)
    } finally {
      setCancelling(false)
      setConfirmingCancel(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex max-h-[calc(100vh-3rem)] min-w-0 flex-col gap-4 p-[3px]">
      <DialogHeader className="border-b border-[oklch(95%_0.003_100)] pb-4">
        <span className="text-[11.5px] font-bold tracking-wide text-primary uppercase">Intervention</span>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overflow-x-hidden pr-4 pl-[5px]">
        <div className="flex flex-col gap-2">
          <Label>Résidence</Label>
          <DropdownMenu>
            <DropdownMenuTrigger
              disabled={lockResidence}
              className="flex h-8 w-full items-center justify-between gap-2 rounded-lg border border-input bg-transparent px-2.5 text-left text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
            >
              {residenceName}
              <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-72">
              <DropdownMenuRadioGroup value={residenceId} onValueChange={setResidenceId}>
                <DropdownMenuLabel>Résidence</DropdownMenuLabel>
                {residences.map((r) => (
                  <DropdownMenuRadioItem key={r.id} value={r.id}>
                    {r.name}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className={cn("flex flex-col gap-6", restDisabled && "pointer-events-none opacity-50")}>
          <div className="flex flex-col gap-2">
            <Label htmlFor="event-title">Titre</Label>
            <Input
              id="event-title"
              required
              disabled={restDisabled}
              value={eventTitle}
              onChange={(e) => setEventTitle(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <Label htmlFor="event-presta">Prestataire</Label>
              {pathImage && (
                <img
                  src={pathImage}
                  alt=""
                  className="size-6 shrink-0 rounded-full border object-cover"
                />
              )}
            </div>
            <select
              id="event-presta"
              required
              disabled={restDisabled}
              value={prestaName}
              onChange={(e) =>
                e.target.value === NEW_CONTACT_OPTION ? setCreatingContact(true) : setPrestaName(e.target.value)
              }
              className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <option value="" disabled>
                Choisir un prestataire
              </option>
              {canCreateContact && selectedResidence && (
                <option value={NEW_CONTACT_OPTION} className="font-bold text-[oklch(42%_0.1_155)]">
                  + Ajouter un nouveau prestataire
                </option>
              )}
              {geranceAgentLabel && (
                <optgroup label="Gérance">
                  <option value={geranceAgentLabel}>{geranceAgentLabel}</option>
                </optgroup>
              )}
              <optgroup label="Contacts de la résidence">
                {residenceContacts.length === 0 && (
                  <option disabled>Aucun contact pour cette résidence</option>
                )}
                {residenceContacts.map((c) => {
                  // En création, un contact qui ne peut pas recevoir de
                  // demande (sans mail, Konodal Pro hors sinistre ou pas à
                  // jour) reste visible mais grisé, avec la raison.
                  const unavailable = initial ? null : demandUnavailableReason(c, !!linkedSinistreId)
                  return (
                    <option key={c.id} value={c.name} disabled={!!unavailable}>
                      {c.name}
                      {unavailable ? ` (${unavailable})` : !initial && isProEntreprise(c) ? " · Konodal Pro" : ""}
                    </option>
                  )
                })}
              </optgroup>
            </select>
            {demandMode &&
              selectedContact &&
              graceEnd &&
              !demandUnavailableReason(selectedContact, !!linkedSinistreId) && (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  Pièce expirée : ce prestataire ne recevra plus de demande à partir du{" "}
                  {graceEnd.toLocaleDateString("fr-FR", { dateStyle: "long" })} s'il ne la renouvelle pas.
                </p>
              )}
          </div>
          {demandMode && (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                className="size-4 rounded border-input"
                checked={urgence}
                onChange={(e) => setUrgence(e.target.checked)}
              />
              Urgent
            </label>
          )}
          <div className="flex flex-col gap-2">
            <div
              className={cn("grid grid-cols-2 gap-3", dateLockedReason && "pointer-events-none opacity-60")}
            >
              <div className="flex flex-col gap-2">
                <Label htmlFor="event-date">{deadlineLabels ? "Réponse au plus tard le" : "Date"}</Label>
                <DateInput value={eventDateOnly} onChange={setEventDateOnly} className="w-full" />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="event-time">{deadlineLabels ? "Heure maximum" : "Heure (optionnel)"}</Label>
                <Input
                  id="event-time"
                  type="time"
                  required={demandMode}
                  disabled={restDisabled || !!dateLockedReason}
                  value={eventTime}
                  onChange={(e) => setEventTime(e.target.value)}
                />
              </div>
            </div>
            {deadlineLabels && (
              <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-900">
                <span className="font-semibold">
                  Date et heure maximum de réponse attendue du prestataire, avant d'en engager un autre.
                </span>{" "}
                Passé ce délai sans réponse, vous êtes prévenu et pouvez mandater un autre prestataire. Ce n'est pas
                la date de l'intervention : s'il accepte, le prestataire choisit lui-même le jour de son passage, qui
                apparaît alors dans l'application.
              </p>
            )}
            {dateLockedReason && <p className="text-xs text-muted-foreground">{dateLockedReason}</p>}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-2">
              <Label htmlFor="event-batiment">Bâtiment (optionnel)</Label>
              <select
                // Force un remontage à chaque fois que l'ensemble d'options
                // change réellement (structures chargées après coup depuis
                // Firestore, ou changement de résidence) : sans ça, un
                // <select> dont la defaultValue ne correspond encore à
                // aucune <option> au premier rendu ne se resélectionne pas
                // tout seul une fois l'option disponible.
                key={structures.map((s) => s.id).join(",")}
                id="event-batiment"
                disabled={restDisabled}
                defaultValue={locationElement}
                onChange={(e) => {
                  setLocationElement(e.target.value)
                  setLocationFloor("")
                }}
                className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <option value="">Non précisé</option>
                {structures.map((s) => (
                  <option key={s.id} value={structureLabel(s)}>
                    {structureLabel(s)}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="event-etage">Étage (optionnel)</Label>
              <select
                // Idem : remonte à chaque changement de bâtiment (donc de
                // liste d'étages) pour resélectionner correctement.
                key={`${locationElement}|${floorOptions.join(",")}`}
                id="event-etage"
                disabled={restDisabled || floorOptions.length === 0}
                defaultValue={locationFloor}
                onChange={(e) => setLocationFloor(e.target.value)}
                className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60"
              >
                <option value="">Non précisé</option>
                {floorOptions.map((etage) => (
                  <option key={etage} value={etage}>
                    {etage}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {csMembers.length > 0 && (
            <div className="flex flex-col gap-2">
              <Label>Contact CS disponible (optionnel)</Label>
              <div className="flex flex-col gap-1.5">
                {csMembers.map((u) => {
                  const checked = contactCsMemberIds.includes(u.uid)
                  return (
                    <label
                      key={u.uid}
                      className="flex items-center gap-2 text-sm"
                      title={
                        !u.phone
                          ? "Aucun téléphone renseigné - n'apparaîtrait pas au prestataire tant qu'il n'en a pas un"
                          : undefined
                      }
                    >
                      <input
                        type="checkbox"
                        disabled={restDisabled}
                        className="size-4 rounded border-input"
                        checked={checked}
                        onChange={(e) =>
                          setContactCsMemberIds((prev) =>
                            e.target.checked ? [...prev, u.uid] : prev.filter((id) => id !== u.uid)
                          )
                        }
                      />
                      {`${u.name} ${u.surname}`.trim() || u.email}
                      {checked && !u.phone && <span className="text-destructive">(sans téléphone)</span>}
                    </label>
                  )
                })}
              </div>
            </div>
          )}
          <div className="flex flex-col gap-2">
            <Label>Destinataires</Label>
            <div className={cn("flex flex-col gap-2", restDisabled && "pointer-events-none opacity-50")}>
              {COMMUNICATION_AUDIENCES.map((value) => (
                <label key={value} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="event-audience"
                    value={value}
                    checked={audience === value}
                    onChange={() => setAudience(value)}
                    className="size-4 border-input accent-primary"
                  />
                  {communicationAudienceLabels[value]}
                </label>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="event-desc">Description</Label>
            <DescriptionTextarea
              id="event-desc"
              rows={4}
              disabled={restDisabled}
              value={description}
              onChange={setDescription}
            />
          </div>
        </div>
      </div>

      {confirmingCancel ? (
        <div className="flex flex-col gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm">
          <p>
            Souhaitez-vous annuler cette intervention, ou toutes les interventions liées
            (reprogrammations précédentes) ?
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={cancelling}
              onClick={() => setConfirmingCancel(false)}
            >
              Retour
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={cancelling}
              onClick={() => handleCancel("single")}
              className="border-red-200 text-red-700 hover:bg-red-50"
            >
              Cette intervention
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={cancelling}
              onClick={() => handleCancel("chain")}
              className="bg-red-600 hover:bg-red-700"
            >
              Toutes les interventions liées
            </Button>
          </div>
        </div>
      ) : (
        <DialogFooter>
          {onCancel && (
            <Button
              type="button"
              variant="outline"
              disabled={submitting || cancelling}
              onClick={() => setConfirmingCancel(true)}
              className="mr-auto border-red-200 text-red-700 hover:bg-red-50"
            >
              <Ban />
              Annuler l'intervention
            </Button>
          )}
          <Button type="button" variant="outline" onClick={onClose}>
            Fermer
          </Button>
          {!readOnly && (
            <Button type="submit" disabled={submitting || cancelling} className={PRIMARY_CTA_CLASS}>
              {demandMode ? <Send /> : <Save />}
              {demandMode ? "Envoyer la demande" : "Enregistrer"}
            </Button>
          )}
        </DialogFooter>
      )}
      {canCreateContact && selectedResidence && (
        <ContactFormDialog
          open={creatingContact}
          onOpenChange={setCreatingContact}
          title="Ajouter un prestataire"
          residences={[selectedResidence]}
          requiredResidenceId={selectedResidence.id}
          requireMail={!initial}
          onSubmit={handleContactCreated}
        />
      )}
    </form>
  )
}
