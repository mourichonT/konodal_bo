import { useEffect, useState } from "react"
import { toast } from "sonner"
import { ArrowLeft, ExternalLink, Link2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { PasswordInput } from "@/components/ui/password-input"
import { detecterBoite, lienMicrosoft, relierBoite, texteErreur, type BoiteDetectee } from "@/lib/boiteMail"
import { cn, PRIMARY_CTA_CLASS } from "@/lib/utils"

const FIELD_CLASS = "h-10 rounded-[10px] bg-white"

// « Relier une boîte » (comme dans Konodal Pro) : l'adresse d'abord ;
// Konodal reconnaît la messagerie et ne demande que ce qu'il faut : le mot
// de passe, un mot de passe d'application (Gmail, iCloud, Yahoo, avec la page
// où le créer) ou la connexion Microsoft (Outlook, Microsoft 365). Le mot de
// passe est vérifié tout de suite, puis gardé chiffré par le serveur.
export function RelierBoiteDialog({
  open,
  onOpenChange,
  geranceId,
  adresseInitiale = "",
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  geranceId: string
  adresseInitiale?: string
}) {
  const [adresse, setAdresse] = useState(adresseInitiale)
  const [detectee, setDetectee] = useState<BoiteDetectee | null>(null)
  const [motDePasse, setMotDePasse] = useState("")
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState("")

  useEffect(() => {
    if (!open) return
    setAdresse(adresseInitiale)
    setDetectee(null)
    setMotDePasse("")
    setErreur("")
  }, [open, adresseInitiale])

  async function suivant() {
    setEnCours(true)
    setErreur("")
    try {
      setDetectee(await detecterBoite(geranceId, adresse.trim()))
    } catch (err) {
      setErreur(texteErreur(err))
    } finally {
      setEnCours(false)
    }
  }

  async function relier() {
    if (!detectee) return
    setEnCours(true)
    setErreur("")
    try {
      const r = await relierBoite(geranceId, detectee.adresse, motDePasse)
      toast.success(
        r.mails > 0
          ? `Boîte reliée : ${r.mails} mail${r.mails > 1 ? "s" : ""} de vos résidences${r.suite ? ", d'autres arrivent" : ""}`
          : "Boîte reliée : les mails de vos résidences arriveront dans Messages"
      )
      onOpenChange(false)
    } catch (err) {
      setErreur(texteErreur(err))
    } finally {
      setEnCours(false)
    }
  }

  async function microsoft() {
    if (!detectee) return
    setEnCours(true)
    setErreur("")
    try {
      const { url } = await lienMicrosoft(geranceId, detectee.adresse)
      window.location.assign(url)
    } catch (err) {
      setErreur(texteErreur(err))
      setEnCours(false)
    }
  }

  const applicationPassword = detectee?.mode === "mot_de_passe_application"
  return (
    <Dialog open={open} onOpenChange={(o) => !enCours && onOpenChange(o)}>
      <DialogContent className="sm:max-w-[480px]">
        <form
          className="flex max-h-[calc(100vh-3rem)] min-w-0 flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (!detectee) void suivant()
            else if (detectee.mode !== "microsoft") void relier()
          }}
        >
          <DialogHeader className="pb-4">
            <DialogTitle>{adresseInitiale ? "Relier sa boîte mail" : "Relier une autre boîte"}</DialogTitle>
          </DialogHeader>

          <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-x-hidden overflow-y-auto pr-4 pl-[5px]">
            {!detectee ? (
              <>
                <p className="m-0 text-[13px] leading-normal text-[oklch(35%_0.01_150)]">
                  Les mails de cette boîte qui concernent vos résidences (résidents, prestataires de vos missions,
                  résidence citée) apparaîtront dans Messages, rangés par résidence. Konodal lit la boîte sans rien y
                  changer : rien n'est marqué comme lu, rien n'est supprimé.
                </p>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="boite-adresse">Adresse de la boîte</Label>
                  <Input
                    id="boite-adresse"
                    type="email"
                    autoFocus
                    autoComplete="email"
                    value={adresse}
                    onChange={(e) => setAdresse(e.target.value)}
                    placeholder="gestion@votre-cabinet.fr"
                    className={FIELD_CLASS}
                  />
                  {adresseInitiale && (
                    <p className="m-0 text-[12px] leading-normal text-muted-foreground">
                      Modifiez-la seulement si votre boîte a une autre adresse.
                    </p>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="rounded-[12px] border border-[oklch(93%_0.004_100)] bg-[oklch(98%_0.003_100)] px-3 py-2.5">
                  <div className="text-[13.5px] font-bold">{detectee.adresse}</div>
                  <div className="text-[12px] text-muted-foreground">Messagerie : {detectee.nom}</div>
                </div>
                {detectee.mode === "microsoft" ? (
                  <p className="m-0 text-[13px] leading-normal text-[oklch(35%_0.01_150)]">
                    {detectee.microsoftOuvert
                      ? "Microsoft n'accepte pas de mot de passe : connectez-vous chez Microsoft avec ce compte, puis autorisez Konodal à lire la boîte et à envoyer vos réponses depuis le BO."
                      : "La connexion des boîtes Outlook et Microsoft 365 n'est pas encore ouverte : bientôt disponible."}
                  </p>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="boite-mdp">
                      {applicationPassword ? "Mot de passe d'application" : "Mot de passe de la boîte"}
                    </Label>
                    <PasswordInput
                      id="boite-mdp"
                      autoFocus
                      autoComplete="off"
                      value={motDePasse}
                      onChange={(e) => setMotDePasse(e.target.value)}
                      className={FIELD_CLASS}
                    />
                    {applicationPassword ? (
                      <p className="m-0 text-[12px] leading-normal text-muted-foreground">
                        {detectee.nom} refuse le mot de passe habituel : créez un mot de passe d'application (16
                        lettres), puis collez-le ici.{" "}
                        {detectee.aide && (
                          <a
                            href={detectee.aide}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-[oklch(42%_0.08_155)] hover:underline"
                          >
                            Créer le mot de passe chez {detectee.nom}
                            <ExternalLink className="size-3" />
                          </a>
                        )}
                      </p>
                    ) : (
                      <p className="m-0 text-[12px] leading-normal text-muted-foreground">
                        Le mot de passe est vérifié tout de suite, puis gardé chiffré sur le serveur de Konodal : il ne
                        s'affiche nulle part et ne sert qu'à relever la boîte.
                      </p>
                    )}
                  </div>
                )}
              </>
            )}
            {erreur && (
              <p className="m-0 rounded-[12px] border border-[oklch(88%_0.06_25)] bg-[oklch(97.5%_0.015_25)] p-3 text-[12.5px] text-[oklch(42%_0.15_27)]">
                {erreur}
              </p>
            )}
          </div>

          <DialogFooter>
            {detectee ? (
              <Button type="button" variant="outline" disabled={enCours} onClick={() => setDetectee(null)}>
                <ArrowLeft />
                Changer d'adresse
              </Button>
            ) : (
              <Button type="button" variant="outline" disabled={enCours} onClick={() => onOpenChange(false)}>
                Annuler
              </Button>
            )}
            {!detectee ? (
              <Button type="submit" disabled={enCours || !adresse.trim()} className={PRIMARY_CTA_CLASS}>
                {enCours ? "Vérification…" : "Continuer"}
              </Button>
            ) : detectee.mode === "microsoft" ? (
              <Button
                type="button"
                disabled={enCours || !detectee.microsoftOuvert}
                className={PRIMARY_CTA_CLASS}
                onClick={() => void microsoft()}
              >
                {enCours ? "Ouverture…" : "Se connecter avec Microsoft"}
              </Button>
            ) : (
              <Button type="submit" disabled={enCours || !motDePasse.trim()} className={cn(PRIMARY_CTA_CLASS)}>
                <Link2 />
                {enCours ? "Connexion à la boîte…" : "Relier la boîte"}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
