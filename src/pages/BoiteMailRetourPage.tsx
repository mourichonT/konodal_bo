import { useEffect, useRef, useState } from "react"
import { Navigate, useSearchParams } from "react-router-dom"
import { toast } from "sonner"
import { terminerMicrosoft, texteErreur } from "@/lib/boiteMail"

// Retour de Microsoft après « Se connecter avec Microsoft » (boîte Outlook ou
// Microsoft 365 du syndic) : le serveur renvoie ici avec ?etat=…&preuve=…,
// et la connexion se termine sous le compte connecté
// (syndic_boite_terminer), qui doit être celui qui l'a lancée. Puis retour à
// la page Messages.
export default function BoiteMailRetourPage() {
  const [params] = useSearchParams()
  const [fini, setFini] = useState(false)
  const lance = useRef(false)

  useEffect(() => {
    if (lance.current) return
    lance.current = true
    const etat = params.get("etat") ?? ""
    const preuve = params.get("preuve") ?? ""
    if (!etat || !preuve) {
      toast.error("Lien de retour incomplet : recommencez la connexion de la boîte.")
      setFini(true)
      return
    }
    terminerMicrosoft(etat, preuve)
      .then((r) =>
        r.resultat === "ok"
          ? toast.success("Boîte reliée : les mails de vos résidences arrivent dans Messages")
          : toast.info("Connexion annulée : aucune boîte reliée")
      )
      .catch((err) => toast.error(texteErreur(err)))
      .finally(() => setFini(true))
  }, [params])

  return fini ? (
    <Navigate to="/messages?boite=1" replace />
  ) : (
    <p className="p-6 text-sm text-muted-foreground">Connexion de la boîte mail…</p>
  )
}
