import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from "react"
import { Link } from "react-router-dom"
import { toast } from "sonner"
import { Building2, Pencil, Plus, Save, Search, Sparkles } from "lucide-react"
import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { AddressAutocompleteInput } from "@/components/AddressAutocompleteInput"
import { ZipCodeCityInput } from "@/components/ZipCodeCityInput"
import { ClearFiltersButton } from "@/components/ClearFiltersButton"
import { MultiSelectFilter } from "@/components/MultiSelectFilter"
import { NumberRangeFilter } from "@/components/NumberRangeFilter"
import { ClickableTableRow } from "@/components/ClickableTableRow"
import { ResidenceImportDialog } from "@/components/residence-import/ResidenceImportDialog"
import { SortableTableHead } from "@/components/SortableTableHead"
import { useTableSort } from "@/hooks/useTableSort"
import { inNumberRange } from "@/lib/filters"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  createResidence,
  subscribeToResidences,
  updateResidenceGeo,
  type ResidenceInput,
} from "@/lib/residences"
import { geocodeAddress } from "@/lib/geocode"
import { formatTantiemes, getResidenceTantiemesTotal } from "@/lib/lots"
import { PRIMARY_CTA_CLASS } from "@/lib/utils"
import { emptyAddress, type Residence } from "@/types/residence"
import { useScopedResidenceIds } from "@/hooks/useScopedResidenceIds"
import { useIsSuperAdmin } from "@/hooks/useIsSuperAdmin"
import { useAccountRole } from "@/hooks/useAccountRole"
import { useAuth } from "@/lib/auth-context"
import { residenceBadgeColors } from "@/lib/residenceColors"

// maplibre-gl pèse ~600 Ko gzippé : chargé à la demande, seulement par les
// visiteurs de cette page, plutôt que gonfler le bundle principal partagé
// par tout le backoffice.
const ResidencesMap = lazy(() =>
  import("@/components/ResidencesMap").then((m) => ({ default: m.ResidencesMap }))
)

// Axe des villes du "Top 5" : aussi large que le nom le plus long (mesuré
// dans la police de la page, une largeur fixe coupait "Castelnau-le-Lez"),
// plafonné pour laisser la place aux barres - au-delà, le nom est tronqué
// (…) et reste complet dans l'infobulle. Noms alignés à gauche : recharts
// les ancre à droite, à CITY_AXIS_GAP du bord droit de l'axe (tickSize 0 +
// tickMargin) ; textAnchor "start" et un décalage de toute la largeur utile
// les ramènent au bord gauche.
const CITY_AXIS_FONT_SIZE = 12
const CITY_AXIS_MAX_WIDTH = 120
const CITY_AXIS_GAP = 8

let measureContext: CanvasRenderingContext2D | null = null

function cityLabelWidth(text: string): number {
  measureContext ??= document.createElement("canvas").getContext("2d")
  if (!measureContext) return text.length * CITY_AXIS_FONT_SIZE * 0.6
  measureContext.font = `${CITY_AXIS_FONT_SIZE}px ${getComputedStyle(document.body).fontFamily}`
  return measureContext.measureText(text).width
}

function fitCityLabel(city: string, maxWidth: number): string {
  if (cityLabelWidth(city) <= maxWidth) return city
  let end = city.length
  while (end > 1 && cityLabelWidth(`${city.slice(0, end)}…`) > maxWidth) end--
  return `${city.slice(0, end)}…`
}

// Total des tantièmes d'une résidence dans la liste : undefined tant que la
// requête d'agrégation n'a pas répondu (ou si elle a échoué).
function ResidenceTantiemes({ total }: { total: number | undefined }) {
  if (total == null) return <span className="text-muted-foreground">…</span>
  if (total === 0) return <span className="text-muted-foreground">Non renseignés</span>
  return <>{formatTantiemes(total)}</>
}

function matchesSearch(residence: Residence, search: string): boolean {
  const haystack = [
    residence.name,
    residence.address.street,
    residence.address.zipCode,
    residence.address.city,
    residence.mail_contact,
  ]
    .join(" ")
    .toLowerCase()
  return haystack.includes(search.toLowerCase())
}

export default function ResidencesPage() {
  const [residences, setResidences] = useState<Residence[]>([])
  const [loading, setLoading] = useState(true)
  const [creating, setCreating] = useState(false)
  const [importing, setImporting] = useState(false)
  const [search, setSearch] = useState("")
  const [lotMin, setLotMin] = useState("")
  const [lotMax, setLotMax] = useState("")
  const [cityFilter, setCityFilter] = useState<string[]>([])
  const { scopedResidenceIds, loading: scopeLoading } = useScopedResidenceIds()
  const { isSuperAdmin } = useIsSuperAdmin()
  const { user } = useAuth()
  // Une Agence (pas un simple Agent) peut créer sa propre résidence, mais
  // seulement côté serviceSyndic - une gérance locative n'a jamais accès à
  // une résidence entière (isProfessionnelResidence côté firestore.rules,
  // cf. useScopedResidenceIds), seulement à des lots précis.
  const { isAgence, geranceId, serviceType } = useAccountRole()
  const canCreateResidence = isSuperAdmin || (isAgence && serviceType === "serviceSyndic")

  useEffect(() => {
    setLoading(true)
    return subscribeToResidences(
      (data) => {
        setResidences(data)
        setLoading(false)
      },
      (error) => {
        toast.error("Impossible de charger les résidences : " + error.message)
        setLoading(false)
      }
    )
  }, [])

  // Périmètre du compte (résidences de la gérance ; tout pour un Super
  // Admin, scopedResidenceIds null) - base commune des stats, de la carte et
  // du tableau, pour ne pas compter des résidences que le compte ne voit pas.
  // Vide tant que le périmètre charge : null y vaut aussi "tout".
  const scopedResidences = useMemo(
    () =>
      scopeLoading
        ? []
        : residences.filter((residence) => !scopedResidenceIds || scopedResidenceIds.has(residence.id)),
    [residences, scopedResidenceIds, scopeLoading]
  )

  // Total des tantièmes de chaque résidence du périmètre : pas de champ sur
  // le document résidence (contrairement à totalLot), une requête
  // d'agrégation par résidence (cf. getResidenceTantiemesTotal). Relancé
  // quand la liste des résidences change, pas à chaque mise à jour de l'une
  // d'elles. Absent de la map : en cours de chargement ou en échec.
  const [tantiemesByResidence, setTantiemesByResidence] = useState<Map<string, number>>(new Map())
  const scopedIdsKey = useMemo(
    () =>
      scopedResidences
        .map((r) => r.id)
        .sort()
        .join(","),
    [scopedResidences]
  )
  useEffect(() => {
    if (!scopedIdsKey) return
    let cancelled = false
    Promise.all(
      scopedIdsKey.split(",").map((id) =>
        getResidenceTantiemesTotal(id).then(
          (total): [string, number] => [id, total],
          () => null
        )
      )
    ).then((entries) => {
      if (!cancelled) setTantiemesByResidence(new Map(entries.filter((e) => e != null)))
    })
    return () => {
      cancelled = true
    }
  }, [scopedIdsKey])

  const cityOptions = useMemo(
    () =>
      [...new Set(scopedResidences.map((r) => r.address.city?.trim()).filter((c): c is string => !!c))].sort((a, b) =>
        a.localeCompare(b, "fr")
      ),
    [scopedResidences]
  )

  const filteredResidences = useMemo(
    () =>
      scopedResidences.filter(
        (residence) =>
          matchesSearch(residence, search) &&
          inNumberRange(residence.totalLot ?? 0, lotMin, lotMax) &&
          (cityFilter.length === 0 || cityFilter.includes(residence.address.city?.trim()))
      ),
    [scopedResidences, search, lotMin, lotMax, cityFilter]
  )

  const { sortedRows: sortedResidences, headProps } = useTableSort(filteredResidences, {
    name: (r) => r.name,
    street: (r) => r.address.street,
    zipCode: (r) => r.address.zipCode,
    city: (r) => r.address.city,
    lots: (r) => r.totalLot ?? 0,
    tantiemes: (r) => tantiemesByResidence.get(r.id),
  })

  // Géocodage paresseux : une résidence sans lat/lng est géocodée une seule
  // fois via l'API Adresse (gratuite, sans clé) puis les coordonnées sont
  // persistées en base - les chargements suivants n'ont donc plus jamais à
  // regéocoder cette résidence. `geocodingRef` évite de relancer une requête
  // pour une résidence déjà en cours de géocodage (l'effet se redéclenche à
  // chaque mise à jour de `residences`, y compris juste après l'écriture).
  const geocodingRef = useRef(new Set<string>())
  useEffect(() => {
    for (const residence of scopedResidences) {
      if (residence.lat != null && residence.lng != null) continue
      if (geocodingRef.current.has(residence.id)) continue
      geocodingRef.current.add(residence.id)
      geocodeAddress(residence.address)
        .then((point) => point && updateResidenceGeo(residence.id, point.lat, point.lng))
        .catch(() => {
          // Échec silencieux (adresse introuvable, réseau...) : la résidence
          // reste juste absente de la carte, un prochain chargement retentera.
        })
        .finally(() => geocodingRef.current.delete(residence.id))
    }
  }, [scopedResidences])

  const topCities = useMemo(() => {
    const counts = new Map<string, number>()
    for (const residence of scopedResidences) {
      const city = residence.address.city?.trim()
      if (!city) continue
      counts.set(city, (counts.get(city) ?? 0) + 1)
    }
    return Array.from(counts.entries())
      .map(([city, count]) => ({ city, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5)
  }, [scopedResidences])

  const cityAxisWidth = useMemo(() => {
    const widest = Math.max(0, ...topCities.map(({ city }) => cityLabelWidth(city)))
    return Math.min(CITY_AXIS_MAX_WIDTH, Math.ceil(widest) + CITY_AXIS_GAP)
  }, [topCities])

  return (
    <div className="flex flex-col gap-6">

      <div className="flex flex-col gap-4 lg:flex-row">
        <div className="flex w-full flex-col gap-4 lg:w-72 lg:shrink-0">
          <Card>
            <CardContent className="flex flex-col gap-1">
              <span className="text-sm text-muted-foreground">Total résidences</span>
              <span className="text-3xl font-semibold">{scopedResidences.length}</span>
            </CardContent>
          </Card>

          <Card className="flex-1">
            <CardHeader>
              <CardTitle className="text-base">Top 5 des villes</CardTitle>
            </CardHeader>
            <CardContent className="h-56">
              {topCities.length === 0 ? (
                <p className="text-sm text-muted-foreground">Pas encore de données.</p>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={topCities}
                    layout="vertical"
                    margin={{ top: 0, right: 24, bottom: 0, left: 0 }}
                  >
                    <XAxis type="number" hide />
                    <YAxis
                      type="category"
                      dataKey="city"
                      tickLine={false}
                      axisLine={false}
                      width={cityAxisWidth}
                      tickSize={0}
                      tickMargin={CITY_AXIS_GAP}
                      tickFormatter={(city: string) => fitCityLabel(city, cityAxisWidth - CITY_AXIS_GAP)}
                      tick={{
                        fill: "var(--muted-foreground)",
                        fontSize: CITY_AXIS_FONT_SIZE,
                        textAnchor: "start",
                        dx: -(cityAxisWidth - CITY_AXIS_GAP),
                      }}
                    />
                    <Tooltip
                      cursor={{ fill: "var(--muted)" }}
                      contentStyle={{
                        background: "var(--popover)",
                        border: "1px solid var(--border)",
                        borderRadius: "var(--radius-md)",
                        fontSize: 12,
                      }}
                    />
                    <Bar dataKey="count" fill="var(--primary)" radius={[0, 4, 4, 0]} barSize={16}>
                      <LabelList
                        dataKey="count"
                        position="right"
                        style={{ fill: "var(--foreground)", fontSize: 12 }}
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>
        </div>

        <Card className="flex-1 overflow-hidden">
          <CardHeader>
            <CardTitle className="text-lg">Carte des résidences</CardTitle>
            <CardDescription>Localisation géographique de toutes les résidences.</CardDescription>
          </CardHeader>
          <CardContent className="h-96">
            <div className="h-full w-full overflow-hidden rounded-lg ring-1 ring-foreground/10">
              <Suspense
                fallback={
                  <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                    Chargement de la carte…
                  </div>
                }
              >
                <ResidencesMap residences={scopedResidences} />
              </Suspense>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col gap-1">
        <h2 className="text-lg">Répertoire des résidences</h2>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">Rechercher, filtrer et gérer toutes les résidences.</p>
          <div className="flex flex-wrap gap-2">
            {isSuperAdmin && (
              <Button variant="outline" onClick={() => setImporting(true)}>
                <Sparkles />
                Créer avec Nodo
              </Button>
            )}
            {canCreateResidence && (
              <Button className={PRIMARY_CTA_CLASS} onClick={() => setCreating(true)}>
                <Plus />
                Ajouter une résidence
              </Button>
            )}
          </div>
        </div>
      </div>

      <Card>
        <CardContent className="flex flex-wrap items-center gap-3">
          <div className="relative max-w-sm flex-1">
            <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Rechercher une résidence…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8"
            />
          </div>
          <MultiSelectFilter
            label="Ville"
            options={cityOptions}
            selected={cityFilter}
            onChange={setCityFilter}
            placeholder="Rechercher une ville…"
          />
          <NumberRangeFilter label="Lots" min={lotMin} max={lotMax} onMinChange={setLotMin} onMaxChange={setLotMax} />
          <ClearFiltersButton
            active={!!search || !!lotMin || !!lotMax || cityFilter.length > 0}
            onClick={() => {
              setSearch("")
              setLotMin("")
              setLotMax("")
              setCityFilter([])
            }}
          />
        </CardContent>
      </Card>

      <div className="flex flex-col">
        <div className="overflow-hidden rounded-[24px] border border-[oklch(93%_0.005_100)] bg-white shadow-[0_1px_2px_oklch(20%_0_0/0.03),0_14px_34px_-22px_oklch(20%_0_0/0.12)]">
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow>
                <SortableTableHead {...headProps("name")}>Nom</SortableTableHead>
                <SortableTableHead {...headProps("street")}>Adresse</SortableTableHead>
                <SortableTableHead {...headProps("zipCode")}>Code postal</SortableTableHead>
                <SortableTableHead {...headProps("city")}>Ville</SortableTableHead>
                <SortableTableHead {...headProps("lots")}>Lots</SortableTableHead>
                <SortableTableHead {...headProps("tantiemes")}>Tantièmes</SortableTableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className="bg-white">
              {sortedResidences.map((residence) => (
                <ClickableTableRow key={residence.id} to={`/residences/${residence.id}`}>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-3">
                      {/* Même couleur que les badges résidence de la liste
                          Utilisateurs (residenceBadgeColors). */}
                      <div
                        className="flex size-8 shrink-0 items-center justify-center rounded-full"
                        style={{
                          backgroundColor: residenceBadgeColors(residence.id).background,
                          color: residenceBadgeColors(residence.id).color,
                        }}
                      >
                        <Building2 className="size-4" />
                      </div>
                      {residence.name}
                    </div>
                  </TableCell>
                  <TableCell>{residence.address.street}</TableCell>
                  <TableCell>{residence.address.zipCode}</TableCell>
                  <TableCell>{residence.address.city}</TableCell>
                  <TableCell>
                    <Badge variant="secondary">{residence.totalLot} lots</Badge>
                  </TableCell>
                  <TableCell className="tabular-nums">
                    <ResidenceTantiemes total={tantiemesByResidence.get(residence.id)} />
                  </TableCell>
                  <TableCell className="text-right">
                    <Button variant="outline" size="sm" render={<Link to={`/residences/${residence.id}`} />}>
                      <Pencil />
                      Gérer
                    </Button>
                  </TableCell>
                </ClickableTableRow>
              ))}
              {!loading && !scopeLoading && filteredResidences.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="py-8 text-center text-muted-foreground">
                    {scopedResidences.length === 0
                      ? "Aucune résidence pour l'instant."
                      : "Aucun résultat pour cette recherche."}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      {isSuperAdmin && <ResidenceImportDialog open={importing} onOpenChange={setImporting} />}

      <ResidenceFormDialog
        open={creating}
        onOpenChange={setCreating}
        onSubmit={async (input) => {
          // geranceRef requis côté règle Firestore pour qu'une Agence crée sa
          // propre résidence (cf. commentaire lib/residences.ts) - absent
          // pour un Super Admin, qui assigne la gérance séparément ensuite.
          const geranceRef =
            !isSuperAdmin && isAgence && geranceId && user
              ? { geranceId, serviceType: "serviceSyndic" as const, agentUid: user.uid }
              : undefined
          await createResidence(input, geranceRef)
          toast.success("Résidence créée")
          setCreating(false)
        }}
      />
    </div>
  )
}

function ResidenceFormDialog({
  open,
  onOpenChange,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSubmit: (input: ResidenceInput) => Promise<void>
}) {
  const [name, setName] = useState("")
  const [street, setStreet] = useState(emptyAddress.street)
  const [zipCode, setZipCode] = useState(emptyAddress.zipCode)
  const [city, setCity] = useState(emptyAddress.city)
  const [mailContact, setMailContact] = useState("")
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (open) {
      setName("")
      setStreet(emptyAddress.street)
      setZipCode(emptyAddress.zipCode)
      setCity(emptyAddress.city)
      setMailContact("")
    }
  }, [open])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    try {
      await onSubmit({
        name,
        address: { ...emptyAddress, street, zipCode, city },
        mail_contact: mailContact,
      })
    } catch (err) {
      toast.error("Échec de l'enregistrement : " + (err as Error).message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit} className="flex max-h-[calc(100vh-3rem)] min-w-0 flex-col gap-4">
          <DialogHeader className="border-b border-[oklch(95%_0.003_100)] pb-4">
            <span className="text-[11.5px] font-bold tracking-wide text-primary uppercase">Résidence</span>
            <DialogTitle>Ajouter une résidence</DialogTitle>
          </DialogHeader>

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overflow-x-hidden pr-4 pl-[5px]">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="res-name">Nom de la résidence</Label>
              <Input id="res-name" required value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="res-street">Adresse</Label>
              <AddressAutocompleteInput
                id="res-street"
                required
                value={street}
                onChange={setStreet}
                onSelect={(a) => {
                  setStreet(a.street)
                  setZipCode(a.zipCode)
                  setCity(a.city)
                }}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="res-zip">Code postal</Label>
                <ZipCodeCityInput
                  id="res-zip"
                  required
                  value={zipCode}
                  onChange={setZipCode}
                  onCityResolved={setCity}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="res-city">Ville</Label>
                <Input id="res-city" required value={city} onChange={(e) => setCity(e.target.value)} />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="res-mail">Email de contact</Label>
              <Input
                id="res-mail"
                type="email"
                value={mailContact}
                onChange={(e) => setMailContact(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Annuler
            </Button>
            <Button type="submit" disabled={submitting} className={PRIMARY_CTA_CLASS}>
              <Save />
              Enregistrer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
