import { useEffect, useState } from "react"
import { collection, getCountFromServer } from "firebase/firestore"
import { db } from "@/firebase"

/**
 * Nombre de documents d'une sous-collection d'un post, compté par Firestore
 * (une lecture par tranche de 1 000 documents) au lieu d'une écoute qui lit
 * chaque document : vues (un document par lecteur), commentaires,
 * déclarations associées. Compté à l'ouverture de la page, sans suivi en
 * direct (audit du 15/12/2026, F3).
 */
export function useServerCount(
  residenceId: string,
  postId: string,
  subcollection: "vues" | "comments" | "signalements"
): number {
  const [count, setCount] = useState(0)

  useEffect(() => {
    if (!residenceId || !postId) return
    let active = true
    getCountFromServer(collection(db, "residences", residenceId, "posts", postId, subcollection))
      .then((snapshot) => {
        if (active) setCount(snapshot.data().count)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [residenceId, postId, subcollection])

  return count
}
