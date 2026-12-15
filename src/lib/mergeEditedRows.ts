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
