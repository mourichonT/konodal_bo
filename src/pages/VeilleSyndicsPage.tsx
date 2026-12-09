import { useCallback, useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import { ArrowRight, Download, Play, Plus, RefreshCw, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { cn } from "@/lib/utils"
import {
  adminSyndicWatch,
  EVENT_LABELS,
  fetchSyndicWatch,
  frIsoDate,
  lotsLabel,
  prettyName,
  syndicLabel,
  type SyndicEcheance,
  type SyndicRanking,
  type SyndicWatchData,
  type SyndicWatchEvent,
  type SyndicWatchEventType,
} from "@/lib/veilleSyndics"

// Veille des changements de syndic (veille_syndics.py) : départements
// suivis, changements repérés dans le registre national, syndics qui gagnent
// et perdent des copropriétés, mandats proches de leur échéance. Réservée au
// superAdmin ; les apporteurs en voient une partie dans leur tableau de bord.
const PERIODS = [30, 90, 180, 365]
const TYPE_ORDER: SyndicWatchEventType[] = ["changement", "passage_pro", "passage_benevole", "sans_syndic", "nouvelle"]
const TYPE_BADGE: Record<SyndicWatchEventType, string> = {
  changement: "border-[oklch(85%_0.06_250)] bg-[oklch(96%_0.03_250)] text-[oklch(40%_0.1_255)]",
  passage_pro: "border-[oklch(85%_0.06_150)] bg-[oklch(95%_0.04_150)] text-[oklch(38%_0.09_155)]",
  passage_benevole: "border-[oklch(85%_0.1_75)] bg-[oklch(96%_0.04_75)] text-[oklch(40%_0.1_60)]",
  sans_syndic: "border-[oklch(88%_0.04_25)] bg-[oklch(96%_0.02_25)] text-[oklch(45%_0.12_25)]",
  nouvelle: "border-[oklch(88%_0.03_300)] bg-[oklch(96%_0.02_300)] text-[oklch(42%_0.08_300)]",
}

function msDate(ms: number | null | undefined): string {
  return ms ? new Date(ms).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—"
}

function downloadCsv(filename: string, header: string[], rows: (string | number | null | undefined)[][]) {
  const cell = (v: string | number | null | undefined) => `"${String(v ?? "").replace(/"/g, '""')}"`
  const csv = [header, ...rows].map((r) => r.map(cell).join(";")).join("\r\n")
  const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }))
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export default function VeilleSyndicsPage() {
  const [departement, setDepartement] = useState<string | null>(null)
  const [jours, setJours] = useState(90)
  const [data, setData] = useState<SyndicWatchData | null>(null)
  const [loading, setLoading] = useState(true)
  const [typeFilter, setTypeFilter] = useState<SyndicWatchEventType | null>(null)
  const [hideBlocs, setHideBlocs] = useState(true)
  const [search, setSearch] = useState("")

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await fetchSyndicWatch(departement, jours)
      setData(result)
      if (!departement && result.departement) setDepartement(result.departement)
    } catch (err) {
      toast.error("Impossible de charger la veille : " + (err as Error).message)
    } finally {
      setLoading(false)
    }
  }, [departement, jours])

  useEffect(() => {
    load()
  }, [load])

  const events = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (data?.evenements ?? []).filter(
      (e) =>
        (!typeFilter || e.type === typeFilter) &&
        (!hideBlocs || !e.bloc) &&
        (!q ||
          [e.nom, e.commune, e.adresse, e.ancien?.nom, e.nouveau.nom, e.numero].some((v) => (v ?? "").toLowerCase().includes(q)))
    )
  }, [data, typeFilter, hideBlocs, search])

  const current = data?.departements.find((d) => d.code === data.departement)

  return (
    <div className="-mt-[20px] flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-extrabold tracking-tight text-[oklch(22%_0.01_150)]">Veille syndics</h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Changements de syndic repérés dans le registre national d'immatriculation des copropriétés (Anah, open data
          quotidien). Le registre est déclaratif : un changement y apparaît souvent quelques semaines après l'AG qui l'a
          décidé. L'identité d'un syndic bénévole n'est jamais publiée.
        </p>
      </div>

      <DepartementsCard data={data} onChanged={load} />

      {data && data.departements.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {data.departements.map((d) => (
            <Button
              key={d.code}
              size="sm"
              variant={d.code === data.departement ? "default" : "outline"}
              onClick={() => setDepartement(d.code)}
            >
              {d.code}
            </Button>
          ))}
          <span className="mx-2 h-5 w-px bg-border" />
          {PERIODS.map((p) => (
            <Button key={p} size="sm" variant={p === jours ? "default" : "outline"} onClick={() => setJours(p)}>
              {p === 365 ? "12 mois" : `${p} jours`}
            </Button>
          ))}
          <Button size="sm" variant="ghost" onClick={load} disabled={loading} className="ml-auto">
            <RefreshCw className={cn(loading && "animate-spin")} />
            Actualiser
          </Button>
        </div>
      )}

      {data?.departement && current && !current.pret && (
        <Card>
          <CardHeader>
            <CardTitle>Copie de départ en cours</CardTitle>
            <CardDescription>
              {current.copros} copropriété(s) du {current.code} déjà lues. Les changements seront suivis dès la fin de
              la copie (elle avance toutes les heures, ou avec « Relancer »).
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {data?.departement && current?.pret && data.parType && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
            {TYPE_ORDER.map((t) => (
              <KpiButton
                key={t}
                label={EVENT_LABELS[t]}
                value={(data.evenements ?? []).filter((e) => e.type === t && (!hideBlocs || !e.bloc)).length}
                active={typeFilter === t}
                onClick={() => setTypeFilter(typeFilter === t ? null : t)}
              />
            ))}
            <Kpi label={`Mandats à échéance (${data.echeanceJours} j)`} value={data.echeances?.length ?? 0} plus={data.echeancesTronque} />
            <Kpi label="Sans syndic en mandat" value={data.sansSyndic ?? "—"} sub={`sur ${current.copros.toLocaleString("fr-FR")}`} />
          </div>

          <div className="flex flex-col items-start gap-6 xl:flex-row">
            <Card className="w-full min-w-0 flex-1">
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle>Changements repérés</CardTitle>
                    <CardDescription>
                      Depuis le {frIsoDate(data.depuis)} · registre à jour au {frIsoDate(current.derniereMaj)}
                      {data.tronque && " · liste limitée aux 500 plus récents"}
                    </CardDescription>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      downloadCsv(
                        `veille-syndics-${data.departement}.csv`,
                        ["Date registre", "Type", "Bloc", "N° immatriculation", "Copropriété", "Adresse", "Commune", "Lots",
                          "Logements", "Ancien syndic", "SIRET ancien", "Nouveau syndic", "SIRET nouveau", "Fin de mandat"],
                        events.map((e) => [e.dateMaj, EVENT_LABELS[e.type], e.bloc ? "oui" : "", e.numero, e.nom, e.adresse,
                          e.commune, e.nbLots, e.nbLotsHabitation, syndicLabel(e.ancien), e.ancien?.siret, syndicLabel(e.nouveau),
                          e.nouveau.siret, e.nouveau.finMandat])
                      )
                    }
                  >
                    <Download />
                    Exporter
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  <Input
                    placeholder="Copropriété, commune, syndic, n° d'immatriculation…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="max-w-sm"
                  />
                  <label className="flex items-center gap-2 text-sm text-muted-foreground">
                    <input type="checkbox" checked={hideBlocs} onChange={(e) => setHideBlocs(e.target.checked)} />
                    Masquer les cessions en bloc ({data.blocs ?? 0})
                  </label>
                  {typeFilter && (
                    <Button variant="ghost" size="sm" onClick={() => setTypeFilter(null)}>
                      <X />
                      {EVENT_LABELS[typeFilter]}
                    </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                <EventsTable events={events} />
              </CardContent>
            </Card>

            <div className="flex w-full shrink-0 flex-col gap-6 xl:w-[360px]">
              <RankingCard title="Syndics qui gagnent" rows={data.gagnants ?? []} positive />
              <RankingCard title="Syndics qui perdent" rows={data.perdants ?? []} />
              <Card>
                <CardHeader>
                  <CardTitle>Communes les plus actives</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-1.5 text-sm">
                  {(data.communes ?? []).length === 0 && <p className="text-muted-foreground">Aucun changement sur la période.</p>}
                  {(data.communes ?? []).map((c) => (
                    <div key={c.commune} className="flex justify-between gap-3">
                      <span>{c.commune}</span>
                      <span className="font-semibold">{c.evenements}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          </div>

          <EcheancesCard rows={data.echeances ?? []} jours={data.echeanceJours ?? 120} tronque={!!data.echeancesTronque} departement={data.departement} />
        </>
      )}
    </div>
  )
}

function Kpi({ label, value, sub, plus }: { label: string; value: number | string; sub?: string; plus?: boolean }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-[20px] border border-[oklch(93%_0.005_100)] bg-white p-4">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-2xl font-semibold">
        {typeof value === "number" ? value.toLocaleString("fr-FR") : value}
        {plus && "+"}
      </span>
      {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
    </div>
  )
}

function KpiButton({ label, value, active, onClick }: { label: string; value: number; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex flex-col gap-0.5 rounded-[20px] border border-[oklch(93%_0.005_100)] bg-white p-4 text-left transition-shadow",
        active ? "ring-2 ring-primary" : "hover:shadow-md"
      )}
    >
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-2xl font-semibold">{value}</span>
    </button>
  )
}

function EventsTable({ events }: { events: SyndicWatchEvent[] }) {
  if (events.length === 0) return <p className="text-sm text-muted-foreground">Aucun changement pour ces critères.</p>
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Registre</TableHead>
          <TableHead>Copropriété</TableHead>
          <TableHead>Lots</TableHead>
          <TableHead>Syndic</TableHead>
          <TableHead>Type</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {events.map((e) => (
          <TableRow key={e.id}>
            <TableCell className="whitespace-nowrap text-muted-foreground">{frIsoDate(e.dateMaj)}</TableCell>
            <TableCell className="max-w-[280px]">
              <div className="truncate font-medium">{prettyName(e.nom) || e.numero}</div>
              <div className="truncate text-xs text-muted-foreground">
                {e.adresse || e.commune} · {e.numero}
              </div>
            </TableCell>
            <TableCell className="whitespace-nowrap text-muted-foreground">{lotsLabel(e.nbLots, e.nbLotsHabitation)}</TableCell>
            <TableCell className="max-w-[300px]">
              {e.type === "nouvelle" ? (
                <span>{syndicLabel(e.nouveau)}</span>
              ) : (
                <span className="flex flex-wrap items-center gap-1.5">
                  <span className="text-muted-foreground">{syndicLabel(e.ancien)}</span>
                  <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="font-medium">{e.type === "sans_syndic" ? "Aucun" : syndicLabel(e.nouveau)}</span>
                </span>
              )}
            </TableCell>
            <TableCell>
              <div className="flex flex-wrap gap-1">
                <Badge variant="outline" className={TYPE_BADGE[e.type]}>
                  {EVENT_LABELS[e.type]}
                </Badge>
                {e.bloc && <Badge variant="outline">Cession en bloc</Badge>}
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

function RankingCard({ title, rows, positive }: { title: string; rows: SyndicRanking[]; positive?: boolean }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>Solde de copropriétés sur la période, hors cessions en bloc.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-1.5 text-sm">
        {rows.length === 0 && <p className="text-muted-foreground">Rien sur la période.</p>}
        {rows.map((r) => (
          <div key={r.nom} className="flex items-center justify-between gap-3">
            <span className="min-w-0 truncate">{r.nom}</span>
            <span className={cn("shrink-0 font-semibold", positive ? "text-[oklch(45%_0.12_155)]" : "text-destructive")}>
              {r.solde > 0 ? `+${r.solde}` : r.solde}
              <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                (+{r.gains} / −{r.pertes})
              </span>
            </span>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

function EcheancesCard({ rows, jours, tronque, departement }: { rows: SyndicEcheance[]; jours: number; tronque: boolean; departement: string }) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Mandats de syndic professionnel à échéance</CardTitle>
            <CardDescription>
              Dans les {jours} prochains jours, d'après la date de fin déclarée au registre (le renouvellement se décide
              en AG){tronque && ` · ${rows.length} premiers`}.
            </CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() =>
              downloadCsv(
                `echeances-syndics-${departement}.csv`,
                ["Fin de mandat", "N° immatriculation", "Copropriété", "Adresse", "Commune", "Lots", "Logements", "Syndic", "SIRET"],
                rows.map((r) => [r.finMandat, r.numero, r.nom, r.adresse, r.commune, r.nbLots, r.nbLotsHabitation, r.syndicNom, r.syndicSiret])
              )
            }
          >
            <Download />
            Exporter
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun mandat à échéance sur la période.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fin de mandat</TableHead>
                <TableHead>Copropriété</TableHead>
                <TableHead>Lots</TableHead>
                <TableHead>Syndic</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.numero}>
                  <TableCell className="whitespace-nowrap">{frIsoDate(r.finMandat)}</TableCell>
                  <TableCell className="max-w-[320px]">
                    <div className="truncate font-medium">{prettyName(r.nom) || r.numero}</div>
                    <div className="truncate text-xs text-muted-foreground">{r.adresse || r.commune}</div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{lotsLabel(r.nbLots, r.nbLotsHabitation)}</TableCell>
                  <TableCell>{r.syndicNom || "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}

// Départements suivis : état de la copie de départ et du suivi, ajout,
// relance, retrait.
function DepartementsCard({ data, onChanged }: { data: SyndicWatchData | null; onChanged: () => void }) {
  const [code, setCode] = useState("")
  const [busy, setBusy] = useState<string | null>(null)

  async function run(action: "ajouter" | "retirer" | "lancer", departement: string) {
    setBusy(`${action}:${departement}`)
    try {
      const info = await adminSyndicWatch(action, departement)
      toast.success(
        action === "retirer"
          ? `Le ${departement} n'est plus suivi (données gardées)`
          : info.pret
            ? `Le ${departement} est à jour (${info.copros.toLocaleString("fr-FR")} copropriétés)`
            : `Copie de départ du ${departement} : ${info.copros.toLocaleString("fr-FR")} copropriétés lues, elle se poursuit`
      )
      if (action === "ajouter") setCode("")
      onChanged()
    } catch (err) {
      toast.error((err as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const departements = data?.departements ?? []
  return (
    <Card>
      <CardHeader>
        <CardTitle>Départements suivis</CardTitle>
        <CardDescription>
          Un département ajouté est d'abord copié en entier (environ une minute pour 20 000 copropriétés), puis suivi
          chaque jour.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {departements.length > 0 && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Département</TableHead>
                <TableHead>Copropriétés</TableHead>
                <TableHead>Registre à jour au</TableHead>
                <TableHead>Dernier passage</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {departements.map((d) => (
                <TableRow key={d.code}>
                  <TableCell className="font-medium">
                    {d.code}
                    {!d.pret && (
                      <Badge variant="outline" className="ml-2">
                        Copie en cours
                      </Badge>
                    )}
                    {d.erreur && (
                      <div className="mt-1 max-w-[280px] text-xs text-destructive" title={d.erreur}>
                        Erreur le {msDate(d.erreurLe)} : {d.erreur}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>{d.copros.toLocaleString("fr-FR")}</TableCell>
                  <TableCell>{frIsoDate(d.derniereMaj)}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {msDate(d.derniereExecution)}
                    {d.dernierBilan?.lus != null && (
                      <div className="text-xs">
                        {d.dernierBilan.lus} relues, {d.dernierBilan.evenements} changement(s)
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex justify-end gap-2">
                      <Button size="sm" variant="outline" disabled={!!busy} onClick={() => run("lancer", d.code)}>
                        <Play />
                        {busy === `lancer:${d.code}` ? "En cours…" : "Relancer"}
                      </Button>
                      <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => run("retirer", d.code)}>
                        <X />
                        Retirer
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (code.trim()) run("ajouter", code.trim().toUpperCase())
          }}
        >
          <Input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="N° de département (ex : 34)"
            className="w-56"
            maxLength={3}
          />
          <Button type="submit" variant="outline" disabled={!!busy || !code.trim()}>
            <Plus />
            {busy?.startsWith("ajouter") ? "Copie en cours…" : "Suivre ce département"}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
