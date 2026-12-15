// Version du BO périmée dans le navigateur (audit du 15/12/2026) : après une
// mise en prod, un onglet resté ouvert demande des fichiers JS qui n'existent
// plus. Firebase Hosting répond alors par index.html (réécriture « ** ») et
// le navigateur refuse ce HTML comme script : page blanche, ou plantage en
// ouvrant une page chargée à la demande (la carte). Un rechargement suffit
// pour récupérer la nouvelle version.

const RELOAD_KEY = "konodal:stale-build-reload-at"

/** Erreur de chargement d'un fichier JS ou CSS d'une version remplacée. */
export function isStaleBuildError(error: unknown): boolean {
  const message = error instanceof Error ? `${error.name} ${error.message}` : String(error)
  return /dynamically imported module|Importing a module script failed|Unable to preload CSS|ChunkLoadError|is not a valid JavaScript MIME type/i.test(
    message
  )
}

/**
 * Recharge la page pour prendre la nouvelle version, au plus une fois par
 * minute : si le fichier manque encore après rechargement, on s'arrête là
 * (l'écran d'erreur prend le relais) plutôt que de recharger en boucle.
 * Renvoie vrai si la page se recharge.
 */
export function reloadForNewVersion(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0)
    if (Date.now() - last < 60_000) return false
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()))
  } catch {
    // sessionStorage indisponible (navigation privée stricte) : un seul
    // rechargement possible de toute façon, la page repart de zéro.
  }
  window.location.reload()
  return true
}
