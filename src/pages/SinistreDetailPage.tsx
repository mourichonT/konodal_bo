import { useEffect, useMemo, useRef, useState } from "react"
import { Link, useLocation, useParams } from "react-router-dom"
import { doc, getDoc } from "firebase/firestore"
import { toast } from "sonner"
import { Archive, ArchiveRestore, ChevronLeft, ChevronRight, FileDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { EventFormDialog } from "@/components/EventFormDialog"
import { PostCommentsCard } from "@/components/PostCommentsCard"
import { SinistreMediaViewer } from "@/components/SinistreMediaViewer"
import { SinistrePriorityIcon } from "@/components/SinistrePriorityIcon"
import {
  BonAPayerDialog,
  CsShareDialog,
  DevisDialog,
  PaymentDialog,
  WriteToDeclarantDialog,
} from "@/components/sinistre/SinistreDialogs"
import { SinistreHistoryCard } from "@/components/sinistre/SinistreHistoryCard"
import { SinistreInfoCard } from "@/components/sinistre/SinistreInfoCard"
import { SinistreGroupCard } from "@/components/sinistre/SinistreGroupCard"
import { SinistreMissionPanel } from "@/components/sinistre/SinistreMissionPanel"
import { SinistreSignalementsCard } from "@/components/sinistre/SinistreSignalementsCard"
import { SinistreStageBadge, SinistreStepper } from "@/components/sinistre/SinistreStepper"
import { SinistreTodoBanner } from "@/components/sinistre/SinistreTodoBanner"
import { db } from "@/firebase"
import { useAuth } from "@/lib/auth-context"
import { createEvent, findInterventionEventId, KONODAL_LOGO_HORIZONTAL_URL } from "@/lib/events"
import {
  cancelProMission,
  decideProDevis,
  isAwaitingResponse,
  openProFacture,
  subscribeToSinistreMissions,
  type ProDevis,
  type ProMission,
} from "@/lib/proAccounts"
import {
  subscribeToSinistre,
  subscribeToSinistreSignalements,
  updateSinistreArchived,
  updateSinistreInterventionDate,
  updateSinistrePriority,
  updateSinistreStatut,
} from "@/lib/sinistres"
import { csAvisFor, csAvisSummary, sinistreBuildings, sinistreProgress } from "@/lib/sinistreProgress"
import { subscribeToGerance } from "@/lib/gerances"
import { cn, PRIMARY_CTA_CLASS } from "@/lib/utils"
import { useAccountRole } from "@/hooks/useAccountRole"
import { useAllSinistres } from "@/hooks/useAllSinistres"
import { useMissionDetails } from "@/hooks/useMissionDetails"
import { declarantName, useSinistreDeclarants, type SinistreDeclarant } from "@/hooks/useSinistreDeclarants"
import {
  sinistrePriorityLabels,
  sinistreStatusLabels,
  sinistreStatusTextClass,
  type SinistrePriority,
  type SinistreStatus,
} from "@/types/sinistre"
import type { Sinistre } from "@/types/sinistre"
import type { Address, GeranceRef } from "@/types/residence"

const longDate = (d: Date) =>
  `le ${d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })} à ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`

// Fiche sinistre (maquette « Sinistre Detail BO ») : frise d'avancement,
// prochaine action, prestataire (devis et factures Konodal Pro),
// signalements des résidents (photos et vidéos puis la liste) ; informations,
// historique et commentaires à droite.
export default function SinistreDetailPage() {
  const { residenceId, postId } = useParams<{ residenceId: string; postId: string }>()
  const reportRef = useRef<HTMLDivElement>(null)
  const location = useLocation()
  const backTo = `/sinistres/${(location.state as { from?: string } | null)?.from === "kanban" ? "kanban" : "liste"}`
  const { user } = useAuth()
  const [sinistre, setSinistre] = useState<Sinistre | null>(null)
  const [loading, setLoading] = useState(true)
  const [signalements, setSignalements] = useState<Sinistre[]>([])
  const [updating, setUpdating] = useState(false)
  const [updatingPriority, setUpdatingPriority] = useState(false)
  const [updatingArchived, setUpdatingArchived] = useState(false)
  const [busy, setBusy] = useState(false)
  // Sortie du statut "Non envoyé" : même garde que le drag-and-drop Kanban,
  // cf. SinistresKanbanPage.tsx (pose declaredDate, irréversible côté règle
  // Firestore).
  const [pendingStatus, setPendingStatus] = useState<SinistreStatus | null>(null)
  const [residenceName, setResidenceName] = useState<string | null>(null)
  const [residenceAddress, setResidenceAddress] = useState("")
  const [contactRefs, setContactRefs] = useState<Record<string, boolean> | undefined>(undefined)
  const [geranceRef, setGeranceRef] = useState<GeranceRef | undefined>(undefined)
  const [csmembers, setCsmembers] = useState<string[] | undefined>(undefined)
  const [schedulingIntervention, setSchedulingIntervention] = useState(false)
  // Demandes d'intervention du sinistre (missions, lien ou Konodal Pro) :
  // une seule à la fois en attente de réponse (pro_create_mission).
  const [missions, setMissions] = useState<ProMission[]>([])
  const [interventionEventId, setInterventionEventId] = useState<string | undefined>(undefined)
  const [exportingPdf, setExportingPdf] = useState(false)
  const [openDevis, setOpenDevis] = useState<ProDevis | null>(null)
  // Devis soumis à l'avis du CS (« Envoyer au CS » de la modale du devis).
  const [sharingDevis, setSharingDevis] = useState<ProDevis | null>(null)
  const [paying, setPaying] = useState(false)
  const [givingBonAPayer, setGivingBonAPayer] = useState(false)
  // Service comptable de l'agence syndic (destinataire du bon à payer).
  const [comptabiliteMail, setComptabiliteMail] = useState<string | null>(null)
  const [writeTo, setWriteTo] = useState<{ uid: string; topic: string; text: string } | null>(null)

  const { sinistres: allSinistres } = useAllSinistres((message) => toast.error(message))

  useEffect(() => {
    if (!residenceId || !postId) return
    setLoading(true)
    return subscribeToSinistre(
      residenceId,
      postId,
      (data) => {
        setSinistre(data)
        setLoading(false)
      },
      (error) => {
        toast.error("Impossible de charger le sinistre : " + error.message)
        setLoading(false)
      }
    )
  }, [residenceId, postId])

  useEffect(() => {
    if (!residenceId || !postId) return
    return subscribeToSinistreMissions(residenceId, postId, setMissions)
  }, [residenceId, postId])
  const pendingDemand = missions.find((m) => isAwaitingResponse(m))

  useEffect(() => {
    if (!residenceId || !postId || !sinistre?.interventionDate) {
      setInterventionEventId(undefined)
      return
    }
    findInterventionEventId(residenceId, postId).then(setInterventionEventId)
  }, [residenceId, postId, sinistre?.interventionDate])

  useEffect(() => {
    if (!residenceId) return
    getDoc(doc(db, "residences", residenceId)).then((snap) => {
      const data = snap.exists() ? snap.data() : undefined
      setResidenceName((data?.name as string) ?? null)
      const address = data?.address as Address | undefined
      setResidenceAddress(
        address ? [address.street, [address.zipCode, address.city].filter(Boolean).join(" ")].filter(Boolean).join(", ") : ""
      )
      setContactRefs(data?.contactRefs as Record<string, boolean> | undefined)
      setGeranceRef(data?.geranceRef as GeranceRef | undefined)
      setCsmembers(data?.csmembers as string[] | undefined)
    })
  }, [residenceId])

  const syndicGeranceId = geranceRef?.serviceType === "serviceSyndic" ? geranceRef.geranceId : undefined
  useEffect(() => {
    setComptabiliteMail(null)
    if (!syndicGeranceId) return
    return subscribeToGerance(
      syndicGeranceId,
      (gerance) => setComptabiliteMail(gerance?.comptabiliteMail || null),
      () => setComptabiliteMail(null)
    )
  }, [syndicGeranceId])

  useEffect(() => {
    if (!residenceId || !postId) return
    return subscribeToSinistreSignalements(
      residenceId,
      postId,
      (data) =>
        setSignalements(
          [...data].sort((a, b) => (a.creationDate?.getTime() ?? 0) - (b.creationDate?.getTime() ?? 0))
        ),
      (error) => toast.error("Impossible de charger les déclarations associées : " + error.message)
    )
  }, [residenceId, postId])

  const items = useMemo(() => (sinistre ? [sinistre, ...signalements] : []), [sinistre, signalements])
  const details = useMissionDetails(missions)
  // Déclarants, membres du CS (destinataires de « Transmettre au CS ») et
  // auteurs d'un avis sur un devis : même résolution du compte et du lot
  // dans la résidence.
  const avisUids = Object.values(details).flatMap((d) => d.avisCs.map((a) => a.uid))
  const declarants = useSinistreDeclarants(residenceId ?? "", [
    ...items.map((i) => i.user),
    ...(csmembers ?? []),
    ...avisUids,
  ])
  const csMembers = (csmembers ?? []).map((uid) => ({ uid, declarant: declarants[uid] }))
  // Message dans l'app (write_to_resident) : agence ou agent du service
  // syndic de la gérance de la résidence, même contrôle que le serveur ; le
  // superAdmin consulte seulement (comme la page Messages).
  const role = useAccountRole()
  const isResidenceSyndic =
    (role.isAgence || role.isAgent) &&
    geranceRef?.serviceType === "serviceSyndic" &&
    role.serviceType === "serviceSyndic" &&
    role.geranceId === geranceRef.geranceId
  const shareCsDisabledReason = !isResidenceSyndic
    ? "Réservé au syndic de la résidence (agence ou agent de sa gérance)"
    : csMembers.length
      ? null
      : "Aucun membre du CS dans cette résidence"
  const progress = useMemo(
    () => (sinistre ? sinistreProgress(sinistre, missions, details) : null),
    [sinistre, missions, details]
  )

  if (!residenceId || !postId) return null

  const currentIndex = allSinistres.findIndex((s) => s.residenceId === residenceId && s.id === postId)
  const previous = currentIndex > 0 ? allSinistres[currentIndex - 1] : null
  const next = currentIndex >= 0 && currentIndex < allSinistres.length - 1 ? allSinistres[currentIndex + 1] : null

  async function applyStatusChange(statut: SinistreStatus, options?: { markDeclared?: boolean }) {
    if (!residenceId || !postId) return
    setUpdating(true)
    try {
      await updateSinistreStatut(residenceId, postId, statut, options)
      toast.success(statut === "En cours" ? "Sinistre pris en charge" : statut === "Terminé" ? "Sinistre clôturé" : "Statut mis à jour")
    } catch (err) {
      toast.error("Échec de la mise à jour : " + (err as Error).message)
    } finally {
      setUpdating(false)
    }
  }

  function handleStatusChange(statut: SinistreStatus) {
    if (!residenceId || !postId || !sinistre) return
    if (statut === "Non envoyé" && sinistre.declaredDate) {
      toast.error("Impossible de repasser un ticket déjà transmis en \"À venir\"")
      return
    }
    const currentStatut = sinistre.statut || "Non envoyé"
    if (currentStatut === statut) return
    if (currentStatut === "Non envoyé") {
      setPendingStatus(statut)
      return
    }
    void applyStatusChange(statut)
  }

  async function handleConfirmPendingStatus() {
    if (!pendingStatus) return
    const statut = pendingStatus
    setPendingStatus(null)
    await applyStatusChange(statut, { markDeclared: true })
  }

  async function handlePriorityChange(priority: SinistrePriority) {
    if (!residenceId || !postId) return
    setUpdatingPriority(true)
    try {
      await updateSinistrePriority(residenceId, postId, priority)
      toast.success("Priorité mise à jour")
    } catch (err) {
      toast.error("Échec de la mise à jour : " + (err as Error).message)
    } finally {
      setUpdatingPriority(false)
    }
  }

  async function handleToggleArchived() {
    if (!residenceId || !postId || !sinistre) return
    setUpdatingArchived(true)
    try {
      await updateSinistreArchived(residenceId, postId, !sinistre.archived)
      toast.success(sinistre.archived ? "Ticket désarchivé" : "Ticket archivé")
    } catch (err) {
      toast.error("Échec de l'archivage : " + (err as Error).message)
    } finally {
      setUpdatingArchived(false)
    }
  }

  async function handleExportPdf() {
    if (!postId) return
    setExportingPdf(true)
    try {
      // jspdf et html2canvas (~0,5 Mo) chargés au clic seulement.
      const { exportElementToPdf, waitForImagesToLoad } = await import("@/lib/exportPdf")
      // La copie hors-écran (ref) ne se monte qu'une fois exportingPdf à
      // true - attend qu'elle existe avant de continuer, la mise en page
      // visible n'est jamais touchée.
      while (!reportRef.current) {
        await new Promise((resolve) => requestAnimationFrame(resolve))
      }
      await waitForImagesToLoad(reportRef.current, items.length)
      await exportElementToPdf(reportRef.current, `rapport_sinistre_${postId}.pdf`)
    } catch (err) {
      toast.error("Échec de l'export PDF : " + (err as Error).message)
    } finally {
      setExportingPdf(false)
    }
  }

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true)
    try {
      await action()
      toast.success(success)
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const mission = progress?.mission ?? null
  const mandateDisabledReason =
    sinistre?.statut === "Terminé"
      ? "Sinistre clôturé : plus d'intervention à demander"
      : pendingDemand
        ? `${pendingDemand.contactName || "Le prestataire"} n'a pas encore répondu : annulez sa demande pour en mandater un autre`
        : null
  const interventionEventPath = mission?.currentEventId
    ? `/evenements/${residenceId}/${mission.currentEventId}`
    : interventionEventId
      ? `/evenements/${residenceId}/${interventionEventId}`
      : null
  const buildings = sinistre ? sinistreBuildings(items, declarants) : []
  const subtitle = sinistre
    ? [
        `#${sinistre.id.slice(-6).toUpperCase()}`,
        residenceName,
        buildings.length ? `${buildings.length > 1 ? "Bâtiments" : "Bâtiment"} ${buildings.join(" et ")}` : "",
        `${items.length} signalement${items.length > 1 ? "s" : ""}`,
        `priorité ${sinistrePriorityLabels[sinistre.priority].toLowerCase()}`,
      ]
        .filter(Boolean)
        .join(" · ")
    : ""

  function writeToDeclarant(uid: string) {
    if (!sinistre) return
    const title = sinistre.title || "votre signalement"
    const stage = progress?.stage
    if ((stage === "planifiee" || stage === "intervention_directe") && progress?.eventDate) {
      setWriteTo({
        uid,
        topic: `Intervention prévue : ${title}`,
        text: `Bonjour,\n\nL'intervention pour « ${title} » est prévue ${longDate(progress.eventDate)}${mission?.contactName ? ` (${mission.contactName})` : ""}.\n\nCordialement,`,
      })
    } else if (stage === "cloture") {
      setWriteTo({
        uid,
        topic: `Sinistre traité : ${title}`,
        text: `Bonjour,\n\nLe sinistre « ${title} » est traité et clôturé. Merci pour votre signalement.\n\nCordialement,`,
      })
    } else {
      setWriteTo({ uid, topic: `Votre signalement : ${title}`, text: "Bonjour,\n\n" })
    }
  }

  async function cancelDemand() {
    if (!mission) return
    const reason = window.prompt(`Annuler la demande faite à ${mission.contactName} ? Motif (envoyé au prestataire, facultatif) :`)
    if (reason === null) return
    await run(() => cancelProMission(mission.id, reason), "Demande annulée")
  }

  const navButton = "size-9 rounded-xl bg-white p-0"

  return (
    <div className="-mt-[20px] flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Link
          to={backTo}
          className="flex w-fit items-center gap-1 text-sm font-medium text-[oklch(42%_0.1_155)] hover:underline"
        >
          <ChevronLeft className="size-4" />
          Sinistres
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-extrabold tracking-tight text-[oklch(22%_0.01_150)]">
                {sinistre ? sinistre.title || "Sans titre" : loading ? "…" : "Sinistre introuvable"}
              </h1>
              {progress && <SinistreStageBadge {...progress.badge} />}
              {sinistre?.archived && (
                <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">Archivé</span>
              )}
            </div>
            {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
          </div>
          {sinistre && (
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                className={navButton}
                disabled={!previous}
                aria-label="Sinistre précédent"
                nativeButton={!previous}
                render={
                  previous ? (
                    <Link to={`/sinistres/${previous.residenceId}/${previous.id}`} state={location.state} />
                  ) : undefined
                }
              >
                <ChevronLeft />
              </Button>
              <Button
                variant="outline"
                className={navButton}
                disabled={!next}
                aria-label="Sinistre suivant"
                nativeButton={!next}
                render={next ? <Link to={`/sinistres/${next.residenceId}/${next.id}`} state={location.state} /> : undefined}
              >
                <ChevronRight />
              </Button>
              <Button variant="outline" className="h-9 rounded-xl bg-white px-3" disabled={exportingPdf} onClick={handleExportPdf}>
                <FileDown />
                Exporter en PDF
              </Button>
              <Button
                variant="outline"
                className="h-9 rounded-xl bg-white px-3"
                disabled={updatingArchived}
                onClick={handleToggleArchived}
                title={sinistre.archived ? undefined : "Retire le ticket du Kanban, sans changer son statut"}
              >
                {sinistre.archived ? <ArchiveRestore /> : <Archive />}
                {sinistre.archived ? "Désarchiver" : "Archiver"}
              </Button>
            </div>
          )}
        </div>
      </div>

      {!loading && !sinistre && <p className="text-muted-foreground">Ce sinistre n'existe pas ou a été supprimé.</p>}

      {sinistre && progress && (
        <>
          <SinistreStepper steps={progress.steps} />

          <SinistreSignalementsCard items={items} declarants={declarants} onWrite={writeToDeclarant} />

          <div className="grid items-start gap-6 lg:grid-cols-2">
            <div className="flex min-w-0 flex-col gap-6">
              <SinistreTodoBanner
                sinistre={sinistre}
                progress={progress}
                handlers={{
                  declarant: declarantName(declarants[sinistre.user]),
                  busy: busy || updating,
                  mandateDisabledReason,
                  interventionPath: interventionEventPath,
                  onTake: () => handleStatusChange("En cours"),
                  onMandate: () => setSchedulingIntervention(true),
                  onCancelDemand: () => void cancelDemand(),
                  onOpenDevis: () => setOpenDevis(progress.devisAValider),
                  onShareDevis: () => setSharingDevis(progress.devisAValider),
                  shareCsDisabledReason,
                  csAvis: progress.devisAValider
                    ? csAvisSummary(csAvisFor(mission ? details[mission.id] : undefined, progress.devisAValider.id))
                    : "",
                  onAcceptDevis: () => {
                    if (mission && progress.devisAValider) {
                      void run(() => decideProDevis(mission.id, progress.devisAValider!.id, true), "Devis accepté")
                    }
                  },
                  onOpenFacture: () => {
                    if (mission && progress.finance?.factureId) {
                      void openProFacture(mission.id, progress.finance.factureId).catch((err: Error) => toast.error(err.message))
                    }
                  },
                  onBonAPayer: () => setGivingBonAPayer(true),
                  onPay: () => setPaying(true),
                  onClose: () => handleStatusChange("Terminé"),
                  onWriteDeclarant: () => writeToDeclarant(sinistre.user),
                }}
              />

              <SinistreMissionPanel
                residenceId={residenceId}
                mission={mission}
                detail={mission ? details[mission.id] : undefined}
                previous={missions.filter((m) => m.id !== mission?.id)}
                fallbackEventId={interventionEventId}
                mandateDisabledReason={mandateDisabledReason}
                onMandate={() => setSchedulingIntervention(true)}
                onOpenDevis={setOpenDevis}
                onShareDevis={setSharingDevis}
                shareCsDisabledReason={shareCsDisabledReason}
              />

              {/* Discussion de la mission (groupe créé à l'acceptation). */}
              {mission?.groupId && ["acceptee", "planifiee", "realisee"].includes(mission.statut) && (
                <SinistreGroupCard
                  key={mission.groupId}
                  residenceId={residenceId}
                  mission={mission}
                  csMemberIds={csmembers ?? []}
                />
              )}
            </div>

            <div className="flex min-w-0 flex-col gap-6">
              <SinistreInfoCard
                sinistre={sinistre}
                items={items}
                declarants={declarants}
                residenceName={residenceName}
                residenceAddress={residenceAddress}
                updatingStatus={updating}
                updatingPriority={updatingPriority}
                onStatusChange={handleStatusChange}
                onPriorityChange={handlePriorityChange}
              />
              <SinistreHistoryCard
                sinistre={sinistre}
                signalements={signalements}
                declarants={declarants}
                missions={missions}
                details={details}
              />
              <PostCommentsCard residenceId={residenceId} postId={postId} />
            </div>
          </div>
        </>
      )}

      {/* Copie hors-écran dédiée à l'export PDF, capturée par html2canvas
          puis démontée une fois l'export terminé : la mise en page visible
          ne bouge jamais. */}
      {exportingPdf && sinistre && (
        <div
          ref={reportRef}
          style={{ position: "fixed", top: 0, left: "-10000px", width: "900px" }}
          className="flex flex-col gap-6 bg-white"
        >
          <div data-pdf-block className="flex flex-col items-center gap-5 bg-sidebar px-6 py-6">
            <img src={KONODAL_LOGO_HORIZONTAL_URL} alt="Konodal" className="h-[109px] w-auto" />
            <p className="text-2xl text-sidebar-foreground">Déclaration de sinistre</p>
          </div>

          <div className="flex flex-col gap-6 px-6">
            <Card data-pdf-block>
              <CardHeader>
                <CardTitle className="text-base">Ticket</CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div className="flex flex-col gap-3">
                  <div>
                    <span className="text-muted-foreground">N° ticket : </span>#{sinistre.id.slice(-6).toUpperCase()}
                  </div>
                  <div>
                    <span className="text-muted-foreground">Résidence : </span>
                    {residenceName ?? "—"}
                  </div>
                  <div>
                    <span className="text-muted-foreground">Date de la 1ère déclaration : </span>
                    {sinistre.creationDate ? sinistre.creationDate.toLocaleDateString("fr-FR") : "—"}
                  </div>
                  {sinistre.inProgressDate && (
                    <div>
                      <span className="text-muted-foreground">Date de prise en charge : </span>
                      {sinistre.inProgressDate.toLocaleDateString("fr-FR")}
                    </div>
                  )}
                </div>
                <div className="flex flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">Statut :</span>
                    <span className={cn("font-medium", sinistreStatusTextClass[sinistre.statut as SinistreStatus])}>
                      {sinistreStatusLabels[sinistre.statut as SinistreStatus] ?? sinistre.statut}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">Priorité :</span>
                    <SinistrePriorityIcon priority={sinistre.priority} className="size-3.5" />
                    {sinistrePriorityLabels[sinistre.priority]}
                  </div>
                  {sinistre.archived && <span className="text-muted-foreground">Archivé</span>}
                </div>

                {progress?.eventDate && (
                  <div className="col-span-2 border-t pt-3">
                    <span className="text-muted-foreground">Date d'intervention : </span>
                    {progress.eventDate.toLocaleDateString("fr-FR")}{" "}
                    {progress.eventDate.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                  </div>
                )}
              </CardContent>
            </Card>

            {items.map((item, i) => (
              <div key={item.id} data-pdf-block>
                <DeclarantCard
                  title={i === 0 ? "Déclarant" : `Déclarant ${i + 1}`}
                  declarant={declarants[item.user]}
                  description={item.description}
                />
              </div>
            ))}

            {items.map((item, i) => (
              <div
                key={`media-${item.id}`}
                data-pdf-block
                className="flex flex-col gap-1.5 rounded-[24px] border border-[oklch(93%_0.005_100)] bg-white p-4 shadow-[0_1px_2px_oklch(20%_0_0/0.03),0_14px_34px_-22px_oklch(20%_0_0/0.12)]"
              >
                <span className="text-sm font-medium">{i === 0 ? "Déclaration principale" : `Déclaration ${i + 1}`}</span>
                <SinistreMediaViewer pathImage={item.pathImage} className="aspect-video w-full rounded-lg" />
              </div>
            ))}

            <div data-pdf-block>
              <PostCommentsCard residenceId={residenceId} postId={postId} />
            </div>
          </div>
        </div>
      )}

      <Dialog open={!!pendingStatus} onOpenChange={(open) => !open && setPendingStatus(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader className="pb-4">
            <DialogTitle>Déplacer ce ticket ?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Êtes-vous sûr de vouloir déplacer ce ticket ? Une fois confirmé, ce ticket sera considéré comme déclaré.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingStatus(null)}>
              Annuler
            </Button>
            <Button onClick={handleConfirmPendingStatus} className={PRIMARY_CTA_CLASS}>
              Confirmer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {mission && (
        <DevisDialog
          missionId={mission.id}
          devis={openDevis}
          onOpenChange={(open) => !open && setOpenDevis(null)}
          onShareCs={() => {
            setSharingDevis(openDevis)
            setOpenDevis(null)
          }}
          shareCsDisabledReason={shareCsDisabledReason}
          avisCs={
            openDevis
              ? csAvisFor(details[mission.id], openDevis.id).map((a) => ({
                  ...a,
                  name: declarantName(declarants[a.uid]) || "Membre du CS",
                }))
              : []
          }
        />
      )}
      {sinistre && mission && (
        <CsShareDialog
          residenceId={residenceId}
          missionId={mission.id}
          devis={sharingDevis}
          entreprise={mission?.contactName || "L'entreprise"}
          sinistreTitle={sinistre.title || "Sans titre"}
          ticket={`#${sinistre.id.slice(-6).toUpperCase()}`}
          members={csMembers}
          onOpenChange={(open) => !open && setSharingDevis(null)}
        />
      )}
      {mission && progress?.finance?.factureNumero && (
        <PaymentDialog
          missionId={mission.id}
          factureNumero={progress.finance.factureNumero}
          open={paying}
          onOpenChange={setPaying}
        />
      )}
      {mission && progress?.finance?.factureNumero && (
        <BonAPayerDialog
          missionId={mission.id}
          factureNumero={progress.finance.factureNumero}
          factureTTC={progress.finance.factureTTC}
          entreprise={mission.contactName || "l'entreprise"}
          comptabiliteMail={comptabiliteMail}
          open={givingBonAPayer}
          onOpenChange={setGivingBonAPayer}
        />
      )}
      <WriteToDeclarantDialog
        residenceId={residenceId}
        declarant={writeTo ? (declarants[writeTo.uid] ?? null) : null}
        canWriteInApp={isResidenceSyndic}
        open={!!writeTo}
        onOpenChange={(open) => !open && setWriteTo(null)}
        defaultTopic={writeTo?.topic ?? ""}
        defaultText={writeTo?.text ?? ""}
      />

      <EventFormDialog
        open={schedulingIntervention}
        onOpenChange={setSchedulingIntervention}
        title="Mandater un prestataire"
        residences={residenceName ? [{ id: residenceId, name: residenceName, contactRefs, geranceRef, csmembers }] : []}
        initialResidenceId={residenceId}
        lockResidence
        linkedSinistreId={postId}
        prefillFromSinistre={
          sinistre
            ? {
                title: `Intervention - ${sinistre.title || "Sans titre"}`,
                locationElement: sinistre.locationElement,
                locationFloor: sinistre.locationFloor,
              }
            : undefined
        }
        onSubmit={async (targetResidenceId, input) => {
          if (!user || !sinistre) return
          await createEvent(targetResidenceId, user.uid, input)
          await updateSinistreInterventionDate(residenceId, postId, input.eventDate)
          // "À traiter" -> "En cours" (prend en charge dateClosed/inProgressDate
          // via updateSinistreStatut) ; déjà "En cours" -> inchangé ; "Non
          // envoyé" -> inchangé aussi (pas de déclaration implicite du ticket).
          if (sinistre.statut === "Transmis") {
            await updateSinistreStatut(residenceId, postId, "En cours")
          }
          toast.success("Intervention programmée")
          setSchedulingIntervention(false)
        }}
      />
    </div>
  )
}

// Déclarant dans l'export PDF.
function DeclarantCard({
  title,
  declarant,
  description,
}: {
  title: string
  declarant: SinistreDeclarant | undefined
  description: string
}) {
  const u = declarant?.user
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <span className="text-muted-foreground">Nom : </span>
          {u?.surname || "—"}
        </div>
        <div>
          <span className="text-muted-foreground">Prénom : </span>
          {u?.name || "—"}
        </div>
        <div>
          <span className="text-muted-foreground">N° de lot : </span>
          {declarant?.refLot || declarant?.lot?.nameLot || "—"}
        </div>
        <div>
          <span className="text-muted-foreground">Dénomination lot : </span>
          {declarant?.batiment || declarant?.lotNumber ? `${declarant.batiment}-${declarant.lotNumber}` : "—"}
        </div>
        <div>
          <span className="text-muted-foreground">Téléphone : </span>
          {u?.phone || "—"}
        </div>
        <div>
          <span className="text-muted-foreground">Email : </span>
          {u?.email || "—"}
        </div>
        <div>
          <span className="text-muted-foreground">Statut résident : </span>
          {declarant?.lot?.statutResident || "—"}
        </div>
        <div className="flex flex-col sm:col-span-2">
          <span className="text-muted-foreground">Description :</span>
          <span className="mt-[10px]">{description || "Aucune description."}</span>
        </div>
      </CardContent>
    </Card>
  )
}
