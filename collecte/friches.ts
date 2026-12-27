/** Rien d'autre n'est lu : le fichier contient aussi des noms de propriétaires et des contacts. */
export const COLONNES_FRICHES = ['site_type', 'site_statut']
export const AUTRE = 'Autre ou inconnu'

const TYPES: Record<string, string> = {
  "friche d'habitat": 'Habitat',
  'friche industrielle': 'Industrie',
  'friche commerciale': 'Commerce',
  "friche d'équipement public": 'Équipements publics',
  'friche agro-industrielle': 'Agroalimentaire',
  'friche ferroviaire': 'Chemin de fer',
  mixte: 'Plusieurs usages',
  'friche mixte': 'Plusieurs usages',
  'mixte - autre': 'Plusieurs usages',
  'mixte - dominante habitat': 'Plusieurs usages',
}

export interface Friches {
  /** Celles que quelqu'un a vérifiées, avec ou sans projet. */
  confirmees: number
  /** Repérées dans des fichiers, à vérifier. */
  potentielles: number
  reconverties: number
  /** Type des friches confirmées. */
  types: Map<string, number>
}

export async function compterFriches(lignes: AsyncIterable<Record<string, string>>): Promise<Friches> {
  const friches: Friches = { confirmees: 0, potentielles: 0, reconverties: 0, types: new Map() }
  for await (const { site_type: type, site_statut: statut } of lignes) {
    if (statut === 'friche potentielle') friches.potentielles++
    else if (statut === 'friche reconvertie') friches.reconverties++
    else if (statut === 'friche avec projet' || statut === 'friche sans projet') {
      const nom = TYPES[type!] ?? AUTRE
      friches.confirmees++
      friches.types.set(nom, (friches.types.get(nom) ?? 0) + 1)
    } else throw new Error(`friches : statut « ${statut} » inconnu`)
  }
  return friches
}

/** Le fichier ne porte pas de date, mais son adresse, si. */
export function moisDuFichier(adresse: string): string {
  const [, annee, mois] = /\/(\d{4})(\d\d)\d\d-\d{6}\//.exec(adresse) ?? []
  if (!annee) throw new Error('friches : date du fichier introuvable')
  return `${annee}-${mois}`
}
