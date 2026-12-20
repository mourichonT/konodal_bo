import { useState } from "react"
import { toast } from "sonner"
import { ExternalLink, Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { envoyerDepuisBoite, objetSimple, texteErreur, type BoiteSyndic, type MailBoite } from "@/lib/boiteMail"
import { cn, PRIMARY_CTA_CLASS } from "@/lib/utils"

const TEXTE_MAX = 20000

// Mail auquel on répond : le dernier reçu de la conversation, sinon le
// dernier envoyé (relance).
function cibleReponse(fil: MailBoite[]): MailBoite | null {
  return [...fil].reverse().find((m) => !m.envoye) ?? fil[fil.length - 1] ?? null
}

// Destinataires de la réponse : l'expéditeur du mail reçu, ou ceux du mail
// envoyé qu'on relance.
function destinataires(cible: MailBoite, adresseBoite: string): string[] {
  const liste = cible.envoye ? cible.a : cible.de
  return [...new Set(liste.map((c) => c.email.toLowerCase()).filter((e) => e && e !== adresseBoite))]
}

// Réponse depuis le BO à un mail de la boîte reliée : elle part avec
// l'adresse de la boîte qui l'a reçu (syndic_boite_envoyer), arrive dans ses
// envoyés et s'ajoute à la conversation. Sinon, « Répondre dans votre
// messagerie » (lien mailto).
export function BoiteReply({ fil, boites }: { fil: MailBoite[]; boites: BoiteSyndic[] }) {
  const [texte, setTexte] = useState("")
  const [envoi, setEnvoi] = useState(false)
  const cible = cibleReponse(fil)
  const boite = cible ? boites.find((b) => b.id === cible.boiteId) : undefined
  if (!cible) return null
  const a = destinataires(cible, boite?.adresse.toLowerCase() ?? "")
  const objet = objetSimple(cible.objet)
  const mailto = a.length ? `mailto:${a.join(",")}?subject=${encodeURIComponent(`Re : ${objet}`)}` : null

  async function envoyer() {
    if (!cible || !boite || !texte.trim()) return
    setEnvoi(true)
    try {
      const r = await envoyerDepuisBoite(cible.geranceId, boite.id, {
        mailId: cible.id,
        texte: texte.trim(),
      })
      toast.success(`Réponse envoyée à ${r.a.join(", ")}`)
      setTexte("")
    } catch (err) {
      toast.error(texteErreur(err))
    } finally {
      setEnvoi(false)
    }
  }

  return (
    <form
      className="flex flex-col gap-2 border-t border-[oklch(95%_0.003_100)] pt-4"
      onSubmit={(e) => {
        e.preventDefault()
        void envoyer()
      }}
    >
      <div className="flex flex-wrap items-baseline gap-2">
        <label htmlFor={`boite-reply-${cible.id}`} className="text-[13px] font-bold text-[oklch(22%_0.01_150)]">
          Répondre
        </label>
        {a.length > 0 && <span className="min-w-0 truncate text-[12px] text-muted-foreground">À : {a.join(", ")}</span>}
      </div>
      {boite && !boite.bloquee ? (
        <>
          <textarea
            id={`boite-reply-${cible.id}`}
            rows={5}
            maxLength={TEXTE_MAX}
            value={texte}
            onChange={(e) => setTexte(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault()
                void envoyer()
              }
            }}
            placeholder="Votre réponse…"
            className="w-full min-w-0 rounded-[12px] border border-input bg-white px-3 py-2 text-[14px] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="m-0 min-w-0 flex-1 text-[12px] text-muted-foreground">
              Envoyée depuis {boite.adresse}, elle arrive aussi dans vos mails envoyés.
              {mailto && (
                <>
                  {" "}
                  <a
                    href={mailto}
                    className="inline-flex items-center gap-1 font-semibold text-[oklch(42%_0.08_155)] hover:underline"
                  >
                    Répondre dans votre messagerie
                    <ExternalLink className="size-3" />
                  </a>
                </>
              )}
            </p>
            <Button
              type="submit"
              disabled={envoi || !texte.trim() || a.length === 0}
              className={cn(PRIMARY_CTA_CLASS, "rounded-[11px] font-bold")}
            >
              <Send />
              {envoi ? "Envoi…" : "Envoyer"}
            </Button>
          </div>
        </>
      ) : (
        <p className="m-0 text-[12.5px] text-muted-foreground">
          {boite ? "Accès refusé par la boîte : reliez-la à nouveau pour répondre depuis Konodal." : "Boîte retirée."}{" "}
          {mailto && (
            <a href={mailto} className="font-semibold text-[oklch(42%_0.08_155)] hover:underline">
              Répondre dans votre messagerie
            </a>
          )}
        </p>
      )}
    </form>
  )
}
