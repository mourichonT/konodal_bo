import { createContext, useContext, useEffect, useState, type ReactNode } from "react"
import { toast } from "sonner"
import { useAuth } from "@/lib/auth-context"
import { useApporteur } from "@/hooks/useApporteur"
import {
  subscribeToApporteurApports,
  subscribeToApporteurCartes,
  subscribeToCartesFournisseur,
  subscribeToMouvements,
  type Apport,
  type Apporteur,
  type CarteCadeau,
  type CartesFournisseur,
  type Mouvement,
} from "@/lib/apporteurs"

// Données de l'espace apporteur, lues une fois pour tous ses écrans :
// fiche (crédits, contrat), apports, mouvements de crédits, cartes et
// ouverture de l'échange (« bientôt » sans fournisseur).
type Space = {
  apporteur: Apporteur | null
  contratOk: boolean
  loading: boolean
  apports: Apport[]
  mouvements: Mouvement[]
  cartes: CarteCadeau[]
  fournisseur: CartesFournisseur
  giftOn: boolean
}

const SpaceContext = createContext<Space | null>(null)

export function ApporteurSpaceProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const { apporteur, contratOk, loading } = useApporteur()
  const [apports, setApports] = useState<Apport[]>([])
  const [mouvements, setMouvements] = useState<Mouvement[]>([])
  const [cartes, setCartes] = useState<CarteCadeau[]>([])
  const [fournisseur, setFournisseur] = useState<CartesFournisseur>(null)
  const uid = user?.uid

  useEffect(() => {
    if (!uid) return
    const fail = (what: string) => (e: Error) => toast.error(`Impossible de charger ${what} : ${e.message}`)
    const stops = [
      subscribeToApporteurApports(uid, setApports, fail("vos apports")),
      subscribeToMouvements(uid, setMouvements, fail("vos crédits")),
      subscribeToApporteurCartes(uid, setCartes, fail("vos cartes cadeaux")),
      subscribeToCartesFournisseur(setFournisseur),
    ]
    return () => stops.forEach((stop) => stop())
  }, [uid])

  return (
    <SpaceContext.Provider
      value={{ apporteur, contratOk, loading, apports, mouvements, cartes, fournisseur, giftOn: fournisseur !== null }}
    >
      {children}
    </SpaceContext.Provider>
  )
}

export function useApporteurSpace(): Space {
  const space = useContext(SpaceContext)
  if (!space) throw new Error("useApporteurSpace hors de l'espace apporteur")
  return space
}
