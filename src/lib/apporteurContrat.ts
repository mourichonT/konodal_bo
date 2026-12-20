// Contrat d'apporteur d'affaires accepté à la première connexion
// (CONTRAT_VERSION, lib/apporteurs.ts et functions_python/apporteurs.py).
// Rédigé le 2026-11-21 à partir des règles fixées par Konodal : à faire
// relire par un juriste avant la mise en production. Tout changement de
// texte impose une nouvelle version, acceptée de nouveau par chacun.

export const CONTRAT_TITRE = "Conditions du programme apporteurs d'affaires Konodal"

export const CONTRAT_ARTICLES: { titre: string; texte: string }[] = [
  {
    titre: "1. Objet",
    texte:
      "L'apporteur présente à Konodal des syndics de copropriété et des résidences susceptibles d'utiliser ses services. Il agit en toute indépendance, sans lien de subordination, et n'a aucun pouvoir pour engager Konodal ni pour négocier en son nom.",
  },
  {
    titre: "2. Apports",
    texte:
      "L'apporteur transmet des informations exactes et s'assure que la personne présentée accepte d'être contactée par Konodal. Il ne transmet des documents (règlement de copropriété, feuille d'émargement…) que s'il a le droit de les communiquer ; ces documents contiennent des données personnelles, que Konodal utilise uniquement pour créer la résidence.",
  },
  {
    titre: "3. Validation",
    texte:
      "Chaque apport est validé par Konodal. Un syndic ou une résidence déjà client, ou déjà présenté par un autre apporteur, ne peut pas être retenu. Konodal peut refuser un apport sans avoir à se justifier.",
  },
  {
    titre: "4. Offre",
    texte:
      "L'apporteur peut proposer une période gratuite de trois mois au plus : licences Konodal pour un syndic, option conseil syndical avancé pour une résidence.",
  },
  {
    titre: "5. Commission",
    texte:
      "Pour chaque apport validé, l'apporteur reçoit 15 % du montant hors taxes de chaque paiement effectivement encaissé par Konodal auprès du client apporté, pendant douze mois à compter du premier paiement. Les remboursements et impayés sont déduits. La commission est versée en crédits, un crédit valant un euro.",
  },
  {
    titre: "6. Utilisation des crédits",
    texte:
      "Les crédits s'échangent contre des cartes cadeaux proposées dans l'espace apporteur. Ils ne sont ni remboursables ni convertibles en espèces.",
  },
  {
    titre: "7. Fiscalité",
    texte:
      "Les commissions, même versées en cartes cadeaux, sont des revenus que l'apporteur déclare lui-même selon sa situation. Konodal déclare les sommes versées lorsque la loi l'y oblige.",
  },
  {
    titre: "8. Fin du programme",
    texte:
      "Konodal peut suspendre un compte en cas de manquement ou de fraude. L'apporteur peut quitter le programme à tout moment ; les crédits déjà acquis restent utilisables.",
  },
]
