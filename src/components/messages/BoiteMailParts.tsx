import { useState } from "react"
import { toast } from "sonner"
import { ChevronDown, ChevronRight, Paperclip, Wrench } from "lucide-react"
import { Pill } from "@/components/agency/agencyUi"
import {
  lienPieceJointe,
  separerCitation,
  tailleFichier,
  texteErreur,
  type MailBoite,
  type MailContact,
  type PieceJointe,
} from "@/lib/boiteMail"

function libelle(c: MailContact): string {
  return c.nom ? `${c.nom} <${c.email}>` : c.email
}

// En-tête d'un mail de la boîte : De, À, Cc.
export function BoiteMailEntetes({ mail }: { mail: MailBoite }) {
  const lignes = [
    { label: "De", valeur: mail.de.map(libelle).join(", ") },
    { label: "À", valeur: mail.a.map(libelle).join(", ") },
    { label: "Cc", valeur: mail.cc.map(libelle).join(", ") },
  ].filter((l) => l.valeur)
  return (
    <dl className="m-0 grid grid-cols-[32px_minmax(0,1fr)] gap-x-2 gap-y-0.5 text-[12px]">
      {lignes.map((l) => (
        <div key={l.label} className="contents">
          <dt className="text-muted-foreground">{l.label}</dt>
          <dd className="m-0 truncate text-[oklch(30%_0.01_150)]" title={l.valeur}>
            {l.valeur}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function Piece({ piece }: { piece: PieceJointe }) {
  const [ouverture, setOuverture] = useState(false)
  async function ouvrir() {
    setOuverture(true)
    try {
      window.open(await lienPieceJointe(piece), "_blank", "noopener")
    } catch (err) {
      toast.error(texteErreur(err))
    } finally {
      setOuverture(false)
    }
  }
  const taille = tailleFichier(piece.taille)
  return piece.chemin ? (
    <button
      type="button"
      disabled={ouverture}
      onClick={() => void ouvrir()}
      className="flex max-w-full items-center gap-2 rounded-[10px] border border-[oklch(92%_0.004_100)] bg-white px-2.5 py-1.5 text-left text-[12.5px] hover:bg-[oklch(97.5%_0.004_100)]"
    >
      <Paperclip className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 truncate font-semibold">{piece.nom}</span>
      {taille && <span className="shrink-0 text-muted-foreground">{taille}</span>}
    </button>
  ) : (
    <span
      title="Pièce trop lourde pour être gardée : ouvrez-la dans votre messagerie."
      className="flex max-w-full items-center gap-2 rounded-[10px] border border-dashed border-[oklch(90%_0.004_100)] px-2.5 py-1.5 text-[12.5px] text-muted-foreground"
    >
      <Paperclip className="size-3.5 shrink-0" />
      <span className="min-w-0 truncate">{piece.nom}</span>
      {taille && <span className="shrink-0">{taille} · dans la messagerie</span>}
    </span>
  )
}

// Corps d'un mail de la boîte : ce qui a été écrit, la citation des messages
// précédents repliée, les pièces jointes ; mission citée et résidence
// devinée signalées.
export function BoiteMailCorps({ mail }: { mail: MailBoite }) {
  const [citationOuverte, setCitationOuverte] = useState(false)
  const { ecrit, cite } = separerCitation(mail.texte || mail.extrait)
  return (
    <div className="flex flex-col gap-3">
      {(mail.missionNumero || mail.incertain) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {mail.missionNumero && (
            <Pill tone="green" className="gap-1">
              <Wrench className="size-3" />
              Mission {mail.missionNumero}
            </Pill>
          )}
          {mail.incertain && (
            <Pill tone="amber">Résidence devinée : ce correspondant est résident de plusieurs résidences</Pill>
          )}
        </div>
      )}
      <p className="m-0 text-[14px] leading-relaxed whitespace-pre-wrap text-[oklch(22%_0.01_150)]">
        {ecrit || (cite ? "" : "(message vide)")}
      </p>
      {cite && (
        <div>
          <button
            type="button"
            onClick={() => setCitationOuverte((o) => !o)}
            className="flex items-center gap-1 text-[12px] font-semibold text-[oklch(42%_0.08_155)] hover:underline"
          >
            {citationOuverte ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
            {citationOuverte ? "Masquer le message précédent" : "Afficher le message précédent"}
          </button>
          {citationOuverte && (
            <p className="m-0 mt-2 border-l-2 border-[oklch(90%_0.01_150)] pl-3 text-[13px] leading-relaxed whitespace-pre-wrap text-muted-foreground">
              {cite}
            </p>
          )}
        </div>
      )}
      {mail.pieces.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {mail.pieces.map((p, i) => (
            <Piece key={`${i}-${p.nom}`} piece={p} />
          ))}
        </div>
      )}
    </div>
  )
}
