import { useEffect, useState } from "react"
import { useAuth } from "@/lib/auth-context"
import { CONTRAT_VERSION, subscribeToApporteur, type Apporteur } from "@/lib/apporteurs"

// Fiche de l'apporteur connecté (apporteurs/{uid}) et état du contrat.
export function useApporteur(): { apporteur: Apporteur | null; contratOk: boolean; loading: boolean } {
  const { user } = useAuth()
  const [apporteur, setApporteur] = useState<Apporteur | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user) {
      setApporteur(null)
      setLoading(false)
      return
    }
    setLoading(true)
    return subscribeToApporteur(
      user.uid,
      (data) => {
        setApporteur(data)
        setLoading(false)
      },
      () => setLoading(false)
    )
  }, [user])

  return { apporteur, contratOk: apporteur?.contrat?.version === CONTRAT_VERSION, loading }
}
