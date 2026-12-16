/**
 * Lignes renvoyées par Firestore, sauf pour les lignes en cours de saisie
 * (clé dans `dirty`) : leurs champs `fields` gardent la valeur locale, pas
 * encore enregistrée. Sans ça, l'instantané déclenché par l'enregistrement
 * d'une ligne écrasait la saisie en cours sur une autre ligne, puis son
 * enregistrement différé réécrivait l'ancienne valeur (tableau des lots,
 * audit du 15/12/2026). L'ordre et les autres champs suivent la base.
 */
export function mergeEditedRows<T extends { key: string }, K extends keyof T>(
  local: readonly T[],
  server: readonly T[],
  dirty: ReadonlySet<string>,
  fields: readonly K[]
): T[] {
  if (dirty.size === 0) return [...server]
  const localByKey = new Map(local.map((row) => [row.key, row]))
  return server.map((row) => {
    const mine = dirty.has(row.key) ? localByKey.get(row.key) : undefined
    if (!mine) return row
    const merged = { ...row }
    for (const field of fields) merged[field] = mine[field]
    return merged
  })
}

/**
 * Garde l'objet de la ligne précédente quand aucun champ n'a changé
 * (tableaux comparés élément par élément), et le tableau précédent si rien
 * n'a bougé. Les lignes mémoïsées ne se redessinent alors que si elles ont
 * changé : chaque instantané Firestore redessinait tout le tableau.
 */
export function keepUnchangedRows<T extends { key: string }>(previous: T[], next: T[]): T[] {
  const previousByKey = new Map(previous.map((row) => [row.key, row]))
  let unchanged = previous.length === next.length
  const result = next.map((row, index) => {
    const old = previousByKey.get(row.key)
    if (old && sameFields(old, row)) {
      if (previous[index] !== old) unchanged = false
      return old
    }
    unchanged = false
    return row
  })
  return unchanged ? previous : result
}

function sameFields(a: object, b: object): boolean {
  const left = a as Record<string, unknown>
  const right = b as Record<string, unknown>
  const keys = Object.keys(left)
  if (keys.length !== Object.keys(right).length) return false
  return keys.every((key) => {
    const x = left[key]
    const y = right[key]
    if (Object.is(x, y)) return true
    return Array.isArray(x) && Array.isArray(y) && x.length === y.length && x.every((v, i) => Object.is(v, y[i]))
  })
}
