import { useDeferredValue, useEffect, useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { toast } from "sonner"
import { BadgeCheck, Ban, Building2, CheckCircle2, Clock, Eye, Home, Mail, Search, ShieldQuestion, User as UserIcon, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { FilterKpiCard } from "@/components/FilterKpiCard"
import { RestrictedAccessBadge } from "@/components/RestrictedAccessBadge"
import { ClickableTableRow } from "@/components/ClickableTableRow"
import { SortableTableHead } from "@/components/SortableTableHead"
import { useTableSort } from "@/hooks/useTableSort"
import { DateInput } from "@/components/DateInput"
import { ClearFiltersButton } from "@/components/ClearFiltersButton"
import { subscribeToUsersInScope } from "@/lib/users"
import { useScopedResidenceIds } from "@/hooks/useScopedResidenceIds"
import { useAccountRole } from "@/hooks/useAccountRole"
import { useAllLots } from "@/hooks/useAllLots"
import { cn } from "@/lib/utils"
import { residenceBadgeColors } from "@/lib/residenceColors"
import type { KonodalUser } from "@/types/user"

// Statut d'un compte dans la liste, combinant identité et lots (la
// certification - pièce + selfie vérifiés - n'y figure pas : le badge bleu à
// côté du nom la signale déjà) :
// - "pending" : au moins une demande de lot en attente (À traiter pour
//   Konodal, En cours de validation pour le syndic, qui ne fait que suivre),
//   prioritaire sur tout le reste sauf un blocage ;
// - "validated" : au moins un lot approuvé ;
// - aucun lot : "idValidated" (identité confirmée), ou "registered"
//   (identité non confirmée - cas résiduel depuis que isApproved est posé
//   automatiquement à l'inscription).
type UserStatus = "pending" | "validated" | "idValidated" | "registered" | "blocked"
type StatusFilter = "all" | UserStatus

const STATUS_ORDER: UserStatus[] = ["pending", "validated", "idValidated", "registered", "blocked"]

function statusLabel(status: UserStatus, isSuperAdmin: boolean): string {
  switch (status) {
    case "pending":
      return isSuperAdmin ? "À traiter" : "En cours de validation"
    case "validated":
      return "Validé"
    case "idValidated":
      return "ID confirmée"
    case "registered":
      return "Inscrit"
    case "blocked":
      return "Bloqué"
  }
}

const STATUS_BADGE_CLASS: Record<UserStatus, string> = {
  pending: "border-transparent bg-amber-100 text-amber-800",
  validated: "border-transparent bg-emerald-100 text-emerald-800",
  idValidated: "border-transparent bg-slate-100 text-slate-700",
  registered: "border-transparent bg-slate-50 text-slate-500",
  blocked: "border-transparent bg-red-100 text-red-800",
}

function matchesSearch(user: KonodalUser, search: string): boolean {
  const haystack = [user.name, user.surname, user.email, user.phone].join(" ").toLowerCase()
  return haystack.includes(search.toLowerCase())
}

// Lignes affichées d'un coup (bouton « Afficher … de plus » ensuite), comme
// les posts (ContentPostsPage) : tout l'annuaire était dessiné à chaque
// frappe dans la recherche.
const PAGE_SIZE = 100

export default function ResidentsPage() {
  const [users, setUsers] = useState<KonodalUser[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  // Le champ suit la frappe ; la liste et les compteurs suivent juste après.
  const deferredSearch = useDeferredValue(search)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all")
  const [certificationFilter, setCertificationFilter] = useState(false)
  const [residenceFilter, setResidenceFilter] = useState("all")
  // Sur createdDate ("Date de la demande" dans le tableau) - "YYYY-MM-DD",
  // même format que DateInput/DashboardPage.
  const [dateFrom, setDateFrom] = useState("")
  const [dateTo, setDateTo] = useState("")
  // Nombre de lignes affichées, remis à PAGE_SIZE à chaque changement de
  // recherche ou de filtre.
  const filtersKey = [deferredSearch, statusFilter, certificationFilter, residenceFilter, dateFrom, dateTo].join("|")
  const [paging, setPaging] = useState({ filtersKey, limit: PAGE_SIZE })
  const limit = paging.filtersKey === filtersKey ? paging.limit : PAGE_SIZE
  const { isSuperAdmin } = useAccountRole()
  const { scopedResidenceIds, loading: scopeLoading } = useScopedResidenceIds()
  // Les utilisateurs ne portent pas de residenceId direct - le périmètre
  // RBAC se déduit des lots qu'ils possèdent/louent dans le périmètre
  // agence/agent (cf. useScopedResidenceIds).
  const { lots: scopedLots, residences } = useAllLots(() => {})
  const residenceNameById = useMemo(
    () => new Map(residences.map((r) => [r.id, r.name])),
    [residences]
  )

  // Abonnement ouvert seulement une fois le périmètre connu : pendant son
  // chargement, scopedResidenceIds est vide (portefeuille pas encore lu).
  useEffect(() => {
    if (scopeLoading) return
    setLoading(true)
    return subscribeToUsersInScope(
      scopedResidenceIds,
      (data) => {
        setUsers(data)
        setLoading(false)
      },
      (error) => {
        toast.error("Impossible de charger les utilisateurs : " + error.message)
        setLoading(false)
      }
    )
  }, [scopeLoading, scopedResidenceIds])

  // Les comptes 'agence'/'agent'/'superAdmin' sont créés hors app
  // (backoffice, gérance) et n'ont pas leur place dans un annuaire
  // utilisateurs. Inscriptions abandonnées en cours de route exclues
  // (cf. KonodalUser.signupCompleted).
  const allResidents = useMemo(
    () => users.filter((u) => (u.accountType || "utilisateur") === "utilisateur" && u.signupCompleted),
    [users]
  )

  // Résidences où chaque compte a un lot approuvé (propriétaire ou
  // locataire, idProprietaire/idLocataire côté lot) - lots déjà limités au
  // périmètre (useAllLots).
  const residenceIdsByUid = useMemo(() => {
    const map = new Map<string, Set<string>>()
    for (const lot of scopedLots) {
      for (const uid of [...lot.idProprietaire, ...lot.idLocataire]) {
        if (!map.has(uid)) map.set(uid, new Set())
        map.get(uid)!.add(lot.residenceId)
      }
    }
    return map
  }, [scopedLots])

  // Demandes de lot en attente d'un compte, limitées au portefeuille pour
  // une agence/agent : visibles de tous (le syndic suit la demande), mais
  // seul Konodal (superAdmin) les valide.
  const pendingResidenceIdsOf = (user: KonodalUser): string[] =>
    scopedResidenceIds
      ? user.pendingLotResidenceIds.filter((id) => scopedResidenceIds.has(id))
      : user.pendingLotResidenceIds

  // Agence/agent : uniquement les comptes ayant un lot approuvé ou une
  // demande en cours dans le portefeuille.
  const residents = useMemo(() => {
    if (!scopedResidenceIds) return allResidents
    return allResidents.filter(
      (u) => residenceIdsByUid.has(u.uid) || u.pendingLotResidenceIds.some((id) => scopedResidenceIds.has(id))
    )
  }, [allResidents, scopedResidenceIds, residenceIdsByUid])

  // Résidences affichées/filtrables pour un compte : lots approuvés et
  // demandes en cours (badge pointillé).
  const residenceIdsOf = (user: KonodalUser): string[] => [
    ...new Set([...(residenceIdsByUid.get(user.uid) ?? []), ...pendingResidenceIdsOf(user)]),
  ]

  const residenceOptions = useMemo(
    () => [...residences].sort((a, b) => a.name.localeCompare(b.name)).map((r) => [r.id, r.name] as const),
    [residences]
  )

  // Résidences du périmètre où l'accès du compte est restreint (demande de
  // retrait acceptée) : badge à côté du nom, et sur la puce de la résidence.
  const restrictedResidenceIdsOf = (user: KonodalUser): string[] =>
    scopedResidenceIds
      ? user.blockedResidencesIds.filter((id) => scopedResidenceIds.has(id))
      : user.blockedResidencesIds

  const isPendingLot = (user: KonodalUser) => pendingResidenceIdsOf(user).length > 0

  const statusOf = (user: KonodalUser): UserStatus => {
    if (user.rejectionReason && !user.isApproved) return "blocked"
    if (isPendingLot(user)) return "pending"
    if (residenceIdsByUid.has(user.uid)) return "validated"
    return user.isApproved || user.isCertified ? "idValidated" : "registered"
  }

  // Décision de certification réservée superAdmin (cf.
  // CertificationRequestCard) - jamais signalée à agence/agent.
  const isPendingCertification = (user: KonodalUser) =>
    isSuperAdmin && user.certificationStatus === "pending"
  // Réponse de l'utilisateur à un mail Konodal pas encore lue (onglet
  // Échanges) : pastille bleue, superAdmin seulement.
  const hasNewReply = (user: KonodalUser) => isSuperAdmin && user.unreadEmailReplies > 0
  const needsAction = (user: KonodalUser) => isPendingLot(user) || isPendingCertification(user) || hasNewReply(user)

  // Recherche, résidence et dates restreignent aussi les KPI. Le statut et la
  // certification, pilotés par les cartes (cf. FilterKpiCard ci-dessous), ne
  // s'appliquent qu'à la liste : sinon un clic sur "Lot validé" mettrait
  // "À traiter" à 0.
  const kpiResidents = useMemo(() => {
    const fromDate = dateFrom ? new Date(`${dateFrom}T00:00:00`) : null
    const toDate = dateTo ? new Date(`${dateTo}T23:59:59`) : null
    return residents.filter((user) => {
      if (residenceFilter !== "all" && !residenceIdsOf(user).includes(residenceFilter)) return false
      if (fromDate && (!user.createdDate || user.createdDate < fromDate)) return false
      if (toDate && (!user.createdDate || user.createdDate > toDate)) return false
      return matchesSearch(user, deferredSearch)
    })
  }, [residents, deferredSearch, residenceFilter, dateFrom, dateTo, residenceIdsByUid, scopedResidenceIds])

  const lotValidatedCount = kpiResidents.filter((u) => statusOf(u) === "validated").length
  const pendingLotCount = kpiResidents.filter(isPendingLot).length
  const pendingCertificationCount = kpiResidents.filter(isPendingCertification).length

  const filteredResidents = useMemo(() => {
    const filtered = kpiResidents.filter((user) => {
      if (statusFilter !== "all" && statusOf(user) !== statusFilter) return false
      return !certificationFilter || isPendingCertification(user)
    })
    // Comptes ayant un lot à valider en tête (tri stable) : depuis que
    // isApproved est automatique, c'est la seule action en attente de la
    // liste - sans ce tri, elle se noyait parmi les comptes "Validé".
    return [...filtered.filter(needsAction), ...filtered.filter((u) => !needsAction(u))]
  }, [kpiResidents, statusFilter, certificationFilter, residenceIdsByUid, scopedResidenceIds, isSuperAdmin])

  // Sans tri choisi, l'ordre ci-dessus (actions en attente en tête).
  const { sortedRows: sortedResidents, headProps } = useTableSort(filteredResidents, {
    name: (u) => `${u.name} ${u.surname}`,
    email: (u) => u.email,
    residences: (u) =>
      residenceIdsOf(u)
        .map((id) => residenceNameById.get(id) ?? id)
        .sort((a, b) => a.localeCompare(b, "fr"))
        .join(", "),
    date: (u) => u.createdDate,
    status: {
      value: (u) => STATUS_ORDER.indexOf(statusOf(u)),
      labels: { asc: "par statut (à traiter d'abord)", desc: "par statut (bloqués d'abord)" },
      first: "asc",
    },
  })

  // Lignes du tableau, redessinées seulement quand la liste affichée ou ce
  // qu'elle montre change : sinon une frappe dans la recherche redessinait
  // toutes les lignes avant même le résultat (useDeferredValue).
  const residentRows = useMemo(
    () =>
      sortedResidents.slice(0, limit).map((user) => (
        <ClickableTableRow key={user.uid} to={`/residents/${user.uid}`}>
          <TableCell className="font-bold">
            <div className="flex items-center gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[oklch(94%_0.05_155)] text-[oklch(38%_0.08_155)]">
                <UserIcon className="size-[18px]" />
              </div>
              <span className="flex items-center gap-1.5">
                {user.name || user.surname ? `${user.name} ${user.surname}`.trim() : "—"}
                {user.isCertified && (
                  <span title="Identité certifiée">
                    <BadgeCheck className="size-4 shrink-0 fill-blue-500 text-white" />
                  </span>
                )}
                {restrictedResidenceIdsOf(user).length > 0 && (
                  <RestrictedAccessBadge
                    title={`Accès restreint à : ${restrictedResidenceIdsOf(user)
                      .map((id) => residenceNameById.get(id) ?? id)
                      .join(", ")}`}
                  />
                )}
                {isPendingCertification(user) && (
                  <Badge className="border-transparent bg-blue-100 text-blue-800">
                    Certification à vérifier
                  </Badge>
                )}
                {hasNewReply(user) && (
                  <Link to={`/residents/${user.uid}?onglet=mails`} title="Ouvrir ses échanges">
                    <Badge className="border-transparent bg-[oklch(62%_0.15_240)] text-white">
                      <Mail className="size-3" />
                      {user.unreadEmailReplies > 1
                        ? `${user.unreadEmailReplies} réponses à lire`
                        : "Réponse à lire"}
                    </Badge>
                  </Link>
                )}
              </span>
            </div>
          </TableCell>
          <TableCell>{user.email || "—"}</TableCell>
          <TableCell>
            {residenceIdsOf(user).length === 0 ? (
              <span className="text-muted-foreground">—</span>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {residenceIdsOf(user).map((id) => {
                  // Couleur propre à la résidence ; une demande encore
                  // en attente se distingue par un contour pointillé et
                  // une horloge.
                  const pending = !residenceIdsByUid.get(user.uid)?.has(id)
                  const restricted = user.blockedResidencesIds.includes(id)
                  return (
                    <button
                      key={id}
                      type="button"
                      title={
                        pending
                          ? "Demande en cours - filtrer sur cette résidence"
                          : restricted
                            ? "Accès restreint - filtrer sur cette résidence"
                            : "Filtrer sur cette résidence"
                      }
                      onClick={() => setResidenceFilter(id)}
                      style={{
                        backgroundColor: residenceBadgeColors(id).background,
                        color: residenceBadgeColors(id).color,
                      }}
                      className={cn(
                        "inline-flex cursor-pointer items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-[filter] hover:brightness-95",
                        pending ? "border-dashed border-current/50" : "border-transparent"
                      )}
                    >
                      {pending ? (
                        <Clock className="size-3" />
                      ) : restricted ? (
                        <Ban className="size-3" />
                      ) : (
                        <Building2 className="size-3" />
                      )}
                      {residenceNameById.get(id) ?? id}
                    </button>
                  )
                })}
              </div>
            )}
          </TableCell>
          <TableCell>{user.createdDate ? user.createdDate.toLocaleDateString("fr-FR") : "—"}</TableCell>
          <TableCell>
            <Badge className={STATUS_BADGE_CLASS[statusOf(user)]}>
              {statusOf(user) === "pending" && <span className="size-[6px] rounded-full bg-current" />}
              {statusLabel(statusOf(user), isSuperAdmin)}
            </Badge>
          </TableCell>
          <TableCell className="text-right">
            <Button variant="outline" size="sm" render={<Link to={`/residents/${user.uid}`} />}>
              <Eye />
              Voir la fiche
            </Button>
          </TableCell>
        </ClickableTableRow>
      )),
    // statusOf, residenceIdsOf... ne dépendent que de ces valeurs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sortedResidents, limit, residenceIdsByUid, scopedResidenceIds, isSuperAdmin, residenceNameById]
  )

  return (
    <div className="flex flex-col gap-6">
      {/* Titre et bascule : en-tête commun de UsersLayout. */}

      {/* Cliquer sur une carte pilote le même état que le filtre "Statut"
          ci-dessous (deux affordances pour le même filtre). Certification à
          vérifier réservée superAdmin (cf. CertificationRequestCard). */}
      <div className={cn("grid grid-cols-1 gap-4", isSuperAdmin ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3")}>
        <FilterKpiCard
          label="Total utilisateurs"
          value={kpiResidents.length}
          icon={Users}
          colorClass="bg-slate-100 text-slate-600"
          active={statusFilter === "all" && !certificationFilter}
          onClick={() => {
            setStatusFilter("all")
            setCertificationFilter(false)
          }}
        />
        <FilterKpiCard
          label="Lot validé"
          value={lotValidatedCount}
          icon={CheckCircle2}
          colorClass="bg-emerald-100 text-emerald-600"
          active={statusFilter === "validated"}
          onClick={() => setStatusFilter((prev) => (prev === "validated" ? "all" : "validated"))}
        />
        <FilterKpiCard
          label={isSuperAdmin ? "À traiter" : "En cours de validation"}
          value={pendingLotCount}
          icon={Home}
          colorClass="bg-amber-100 text-amber-600"
          active={statusFilter === "pending"}
          onClick={() => setStatusFilter((prev) => (prev === "pending" ? "all" : "pending"))}
        />
        {isSuperAdmin && (
          <FilterKpiCard
            label="Certification à vérifier"
            value={pendingCertificationCount}
            icon={ShieldQuestion}
            colorClass="bg-blue-100 text-blue-600"
            active={certificationFilter}
            onClick={() => setCertificationFilter((prev) => !prev)}
          />
        )}
      </div>

      <div className="flex flex-col gap-1">
        <h2 className="text-lg">Annuaire des utilisateurs</h2>
        {/* Approbation d'identité réservée superAdmin (cf. matrice de
            droits) - la mention n'a pas de sens pour agence/agent, qui ne
            peuvent de toute façon pas approuver. */}
        {isSuperAdmin && (
          <p className="text-sm text-muted-foreground">
            Rechercher un compte et approuver son identité (documents vérifiés côté KONODAL).
          </p>
        )}
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center gap-3">
          <div className="relative max-w-sm flex-1">
            <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Rechercher un utilisateur…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8"
            />
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger className="flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">
              Résidence :{" "}
              {residenceFilter === "all" ? "Toutes" : (residenceNameById.get(residenceFilter) ?? residenceFilter)}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-80 w-64 overflow-y-auto">
              <DropdownMenuRadioGroup value={residenceFilter} onValueChange={setResidenceFilter}>
                <DropdownMenuLabel>Résidence</DropdownMenuLabel>
                <DropdownMenuRadioItem value="all">Toutes</DropdownMenuRadioItem>
                {residenceOptions.map(([id, name]) => (
                  <DropdownMenuRadioItem key={id} value={id}>
                    {name}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger className="flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">
              Statut :{" "}
              {statusFilter === "all" ? "Tous" : statusLabel(statusFilter, isSuperAdmin)}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              <DropdownMenuRadioGroup value={statusFilter} onValueChange={(v) => setStatusFilter(v as StatusFilter)}>
                <DropdownMenuLabel>Statut</DropdownMenuLabel>
                <DropdownMenuRadioItem value="all">Tous</DropdownMenuRadioItem>
                {STATUS_ORDER.map((value) => (
                  <DropdownMenuRadioItem key={value} value={value}>
                    {statusLabel(value, isSuperAdmin)}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>

          <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <span>Du</span>
            <DateInput value={dateFrom} onChange={setDateFrom} />
            <span>au</span>
            <DateInput value={dateTo} onChange={setDateTo} />
          </div>

          <ClearFiltersButton
            active={!!search || statusFilter !== "all" || certificationFilter || residenceFilter !== "all" || !!dateFrom || !!dateTo}
            onClick={() => {
              setSearch("")
              setStatusFilter("all")
              setCertificationFilter(false)
              setResidenceFilter("all")
              setDateFrom("")
              setDateTo("")
            }}
          />
        </CardContent>
      </Card>

      <div className="flex flex-col">
        <div className="overflow-hidden rounded-[24px] border border-[oklch(93%_0.005_100)] bg-white shadow-[0_1px_2px_oklch(20%_0_0/0.03),0_14px_34px_-22px_oklch(20%_0_0/0.12)]">
          <Table>
            <TableHeader className="[&_th]:text-[12.5px] [&_th]:font-extrabold [&_th]:tracking-[0.06em] [&_th]:text-[oklch(50%_0.01_150)] [&_th]:uppercase">
              <TableRow>
                <SortableTableHead {...headProps("name")}>Nom</SortableTableHead>
                <SortableTableHead {...headProps("email")}>Email</SortableTableHead>
                <SortableTableHead {...headProps("residences")}>Résidence(s)</SortableTableHead>
                <SortableTableHead {...headProps("date")}>Date de la demande</SortableTableHead>
                <SortableTableHead {...headProps("status")}>Statut</SortableTableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="bg-white">
              {residentRows}
              {!loading && filteredResidents.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                    {residents.length === 0
                      ? "Aucun utilisateur pour l'instant."
                      : "Aucun résultat pour cette recherche."}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          {sortedResidents.length > limit && (
            <div className="flex justify-center border-t border-[oklch(95%_0.003_100)] px-7 py-4">
              <Button variant="outline" onClick={() => setPaging({ filtersKey, limit: limit + PAGE_SIZE })}>
                Afficher {Math.min(PAGE_SIZE, sortedResidents.length - limit)} de plus (
                {sortedResidents.length - limit} restants)
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
