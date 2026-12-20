import { useEffect, useState } from "react"
import { useParams } from "react-router-dom"
import logoWhite from "@/assets/logo-horizontal-white.png"
import { BTN_PRIMARY, CARD, Icon, KWatermark } from "@/components/apporteur/ui"
import "@/components/apporteur/apporteur.css"
import { confirmerApport, getApportInvitation, offreLabel, type ApportInvitation } from "@/lib/apporteurs"
import { cn } from "@/lib/utils"

// Page publique du contact apporté (lien du mail « Confirmer ma demande »,
// apporteurs.py) : il confirme d'un clic, sans compte. La confirmation
// passe par le bouton, jamais par l'ouverture du lien (les antivirus des
// messageries suivent les liens).
export default function ConfirmerApportPage() {
  const { token = "" } = useParams()
  const [invitation, setInvitation] = useState<ApportInvitation | null>(null)
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    getApportInvitation(token)
      .then(setInvitation)
      .catch((err: Error) => setError(err.message))
  }, [token])

  async function handleConfirm() {
    setSaving(true)
    try {
      setInvitation(await confirmerApport(token))
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setSaving(false)
    }
  }

  const what = invitation?.kind === "syndic" ? "votre cabinet" : "votre copropriété"

  return (
    <div className="ap-root flex min-h-svh flex-col">
      <header className="ap-header relative overflow-hidden">
        <KWatermark className="top-[-90px] right-[60px] w-[260px] opacity-[0.07]" />
        <div className="relative mx-auto flex h-16 w-full max-w-[720px] items-center px-5">
          <img src={logoWhite} alt="Konodal" className="block h-[22px]" />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-[720px] flex-1 flex-col gap-6 px-5 py-10">
        {!invitation && !error && <p className="text-sm text-(--ap-muted)">Chargement…</p>}
        {error && (
          <div className={cn(CARD, "p-7 text-[15px] leading-normal text-(--ap-text)")}>{error}</div>
        )}
        {invitation && !error && (
          <div className={cn(CARD, "flex flex-col gap-4 p-8")}>
            {invitation.etat === "confirme" ? (
              <>
                <span className="flex size-14 items-center justify-center rounded-full bg-(--ap-green-soft)">
                  <Icon.check size={28} width={2.6} color="var(--ap-green)" />
                </span>
                <h1 className="m-0 text-[26px] font-extrabold">C'est confirmé, merci !</h1>
                <p className="m-0 text-[15px] leading-[1.55] text-(--ap-text)">
                  Votre demande pour <strong>{invitation.name}</strong> est bien enregistrée. L'équipe Konodal revient vers
                  vous très vite pour activer votre espace
                  {invitation.offreMois > 0 ? `, avec vos ${offreLabel(invitation.offreMois)}` : ""}.
                </p>
              </>
            ) : invitation.etat === "expire" ? (
              <>
                <h1 className="m-0 text-[26px] font-extrabold">Ce lien a expiré</h1>
                <p className="m-0 text-[15px] leading-[1.55] text-(--ap-text)">
                  Demandez à {invitation.apporteurPrenom || "la personne qui vous a présenté Konodal"} de vous renvoyer
                  l'invitation pour {invitation.name}.
                </p>
              </>
            ) : (
              <>
                <h1 className="m-0 text-[26px] font-extrabold">
                  Bonjour{invitation.contactName ? ` ${invitation.contactName.split(" ")[0]}` : ""}
                </h1>
                <p className="m-0 text-[15px] leading-[1.55] text-(--ap-text)">
                  {invitation.apporteurPrenom} pense que Konodal peut simplifier la vie de {what},{" "}
                  <strong>{invitation.name}</strong>
                  {invitation.city ? ` (${invitation.city})` : ""} : messages, sinistres, documents et votes au même
                  endroit.
                </p>
                {invitation.offreMois > 0 && (
                  <div className="flex items-center gap-3 rounded-2xl bg-(--ap-amber-bg) px-4 py-3.5">
                    <Icon.gift size={20} color="var(--ap-amber)" />
                    <span className="text-sm text-(--ap-amber-title)">
                      Vos <strong>{offreLabel(invitation.offreMois)}</strong> vous seront offerts dès que vous souscrirez à
                      une offre Konodal.
                    </span>
                  </div>
                )}
                <p className="m-0 text-[13.5px] leading-normal text-(--ap-muted)">
                  En confirmant, vous acceptez que Konodal vous contacte au sujet de cette demande. Sans confirmation de
                  votre part, elle n'ira pas plus loin.
                </p>
                <button
                  type="button"
                  onClick={handleConfirm}
                  disabled={saving}
                  className={cn(BTN_PRIMARY, "h-[46px] self-start px-5 text-[14.5px]")}
                >
                  <Icon.check size={17} />
                  Confirmer ma demande
                </button>
              </>
            )}
          </div>
        )}
      </main>
    </div>
  )
}
