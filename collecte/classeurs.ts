import * as tableur from '@e965/xlsx'

export type Tableau = unknown[][]

/** Seules les feuilles demandées sont lues : certains classeurs sont énormes. */
export function lireFeuilles(classeur: Buffer, noms: string[]): Record<string, Tableau> {
  const { Sheets } = tableur.read(classeur, { type: 'buffer', sheets: noms })
  return Object.fromEntries(noms.map((nom) => {
    const feuille = Sheets[nom]
    if (!feuille) throw new Error(`classeur : feuille « ${nom} » absente`)
    return [nom, tableur.utils.sheet_to_json<unknown[]>(feuille, { header: 1, defval: null })]
  }))
}
