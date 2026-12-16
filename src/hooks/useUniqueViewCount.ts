import { useServerCount } from "@/hooks/useServerCount"

// Vues uniques d'un post : sous-collection residences/{id}/posts/{id}/vues,
// 1 doc par uid (posé côté app à l'ouverture, cf. CommunicationDetails +
// IPostRepository.recordPostView) - le nombre de docs est donc déjà déduplié
// par utilisateur. Compté par Firestore : la sous-collection grandit avec le
// nombre de lecteurs, la lire en entier pour un nombre coûtait une lecture
// par vue.
export function useUniqueViewCount(residenceId: string, postId: string): number {
  return useServerCount(residenceId, postId, "vues")
}
