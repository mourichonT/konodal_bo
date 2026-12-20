import { useState } from "react"
import { toast } from "sonner"
import { AlertTriangle, Mail, Plus, RefreshCw, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { RelierBoiteDialog } from "@/components/boiteMail/RelierBoiteDialog"
import { useAuth } from "@/lib/auth-context"
import { useBoites } from "@/hooks/useBoiteMails"
import { boiteDuCompte, releverBoite, retirerBoite, texteErreur, type BoiteSyndic } from "@/lib/boiteMail"
import { cn, ICON_TILE_CLASS, ICON_TILE_OFF_CLASS, ICON_TILE_ON_CLASS, PANEL_CARD_CLASS } from "@/lib/utils"

function depuis(date: Date | null): string {
  if (!date) return "pas encore relevée"
  const minutes = Math.round((Date.now() - date.getTime()) / 60_000)
  if (minutes < 1) return "relevée à l'instant"
  if (minutes < 60) return `relevée il y a ${minutes} min`
  return `relevée le ${date.toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`
}

// Carte « Boîte mail » (fiche Agence, et page Messages pour les
// gestionnaires) : le mode de l'agence, ses boîtes reliées, « Relier une
// boîte ». Relais Konodal tant qu'aucune boîte n'est reliée ; retirer la
// dernière, c'est y revenir. L'agence et ses gestionnaires relient chacun
// leur boîte ; seuls celui qui l'a reliée et le compte agence la retirent.
// Tant que la boîte du compte connecté n'est pas reliée, son adresse est
// affichée d'avance, et reprise dans la fenêtre « Relier sa boîte mail ».
export function BoiteMailPanel({
  geranceId,
  isAgence,
  bare = false,
}: {
  geranceId: string
  isAgence: boolean
  // Sans le cadre de carte (dans une fenêtre).
  bare?: boolean
}) {
  const { user } = useAuth()
  const boites = useBoites(geranceId)
  const [relier, setRelier] = useState<{ adresse: string } | null>(null)
  const [enCours, setEnCours] = useState<string | null>(null)
  const reliee = (boites?.length ?? 0) > 0
  const adresseCompte = user?.email ?? ""
  const compteRelie = boites !== null && boiteDuCompte(boites, user) !== null

  async function actualiser(boite: BoiteSyndic) {
    setEnCours(boite.id)
    try {
      const r = await releverBoite(geranceId, boite.id)
      toast.success(
        r.mails > 0 ? `${r.mails} nouveau${r.mails > 1 ? "x" : ""} mail${r.mails > 1 ? "s" : ""}` : "Aucun nouveau mail"
      )
    } catch (err) {
      toast.error(texteErreur(err))
    } finally {
      setEnCours(null)
    }
  }

  async function retirer(boite: BoiteSyndic) {
    const dernier = boites?.length === 1
    const ok = window.confirm(
      `Retirer la boîte ${boite.adresse} ?\n\nSes mails gardés dans Konodal sont effacés (rien n'est supprimé dans la boîte elle-même).` +
        (dernier ? "\n\nVotre agence repasse en relais Konodal." : "")
    )
    if (!ok) return
    setEnCours(boite.id)
    try {
      await retirerBoite(geranceId, boite.id)
      toast.success("Boîte retirée")
    } catch (err) {
      toast.error(texteErreur(err))
    } finally {
      setEnCours(null)
    }
  }

  const rowClass = "border-t border-[oklch(94%_0.004_100)] px-[22px] py-3"
  return (
    <div className={cn(!bare && PANEL_CARD_CLASS, "overflow-hidden p-0 text-[12.5px]")}>
      <div className={cn("flex items-start gap-3 pb-3", bare ? "pt-1" : "px-[22px] pt-[18px]")}>
        <div className={cn(ICON_TILE_CLASS, reliee ? ICON_TILE_ON_CLASS : ICON_TILE_OFF_CLASS)}>
          <Mail />
        </div>
        <div className="min-w-0 flex-1">
          <span className="block text-[15px] leading-snug font-extrabold text-[oklch(22%_0.01_150)]">Boîte mail</span>
          <span className="text-[12px] text-muted-foreground">
            {boites === null ? "…" : reliee ? "Boîte reliée" : "Relais Konodal"}
          </span>
        </div>
      </div>
      <p className={cn("m-0 pb-3.5 text-[13px] leading-normal text-[oklch(35%_0.01_150)]", !bare && "px-[22px]")}>
        {reliee
          ? "Les mails de votre boîte qui concernent vos résidences s'ajoutent aux messages de l'application dans la page Messages, rangés par résidence. Les résidents vous écrivent toujours depuis l'application."
          : "Les résidents vous écrivent depuis l'application et Konodal relaie leurs messages à votre adresse, comme aujourd'hui. Reliez votre boîte pour retrouver aussi dans Messages vos autres mails sur vos résidences."}
      </p>
      {(boites ?? []).map((boite) => {
        const peutRetirer = isAgence || boite.par === user?.uid
        return (
          <div key={boite.id} className={cn(rowClass, bare && "px-0")}>
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13.5px] font-bold text-[oklch(22%_0.01_150)]">{boite.adresse}</div>
                <div className="text-[12px] text-muted-foreground">
                  {[boite.nom, boite.parNom && `reliée par ${boite.parNom}`, depuis(boite.derniereReleve)]
                    .filter(Boolean)
                    .join(" · ")}
                  {boite.mails > 0 && ` · ${boite.mails} mail${boite.mails > 1 ? "s" : ""}`}
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Actualiser"
                title="Actualiser"
                disabled={enCours === boite.id || boite.bloquee}
                onClick={() => void actualiser(boite)}
              >
                <RefreshCw className={cn(enCours === boite.id && "animate-spin")} />
              </Button>
              {peutRetirer && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Retirer la boîte"
                  title="Retirer la boîte"
                  disabled={enCours === boite.id}
                  onClick={() => void retirer(boite)}
                >
                  <Trash2 />
                </Button>
              )}
            </div>
            {boite.erreur && (
              <div className="mt-2 flex items-start gap-2 rounded-[10px] bg-[oklch(97.5%_0.03_85)] p-2.5 text-[12px] text-[oklch(40%_0.1_65)]">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                <span className="min-w-0 flex-1">
                  {boite.erreur}
                  {boite.bloquee && (
                    <button
                      type="button"
                      className="ml-1 font-bold underline"
                      onClick={() => setRelier({ adresse: boite.adresse })}
                    >
                      Relier à nouveau
                    </button>
                  )}
                </span>
              </div>
            )}
          </div>
        )
      })}
      {boites !== null && (
        <div className={cn(rowClass, "flex flex-wrap items-center gap-2", bare && "px-0")}>
          {!compteRelie && adresseCompte && (
            <div className="min-w-0 flex-1">
              <div className="truncate text-[13.5px] font-bold text-[oklch(22%_0.01_150)]">{adresseCompte}</div>
              <div className="text-[12px] text-muted-foreground">Boîte de votre compte, pas encore reliée</div>
            </div>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setRelier({ adresse: compteRelie ? "" : adresseCompte })}
          >
            <Plus />
            {compteRelie ? "Relier une autre boîte" : "Relier sa boîte mail"}
          </Button>
        </div>
      )}
      <RelierBoiteDialog
        open={relier !== null}
        onOpenChange={(open) => !open && setRelier(null)}
        geranceId={geranceId}
        adresseInitiale={relier?.adresse ?? ""}
      />
    </div>
  )
}
